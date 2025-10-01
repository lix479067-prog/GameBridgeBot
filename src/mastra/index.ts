import { Mastra } from "@mastra/core";
import { MastraError } from "@mastra/core/error";
import { PinoLogger } from "@mastra/loggers";
import { LogLevel, MastraLogger } from "@mastra/core/logger";
import pino from "pino";
import { MCPServer } from "@mastra/mcp";
import { NonRetriableError } from "inngest";
import { z } from "zod";

import { sharedPostgresStorage } from "./storage";
import { inngest, inngestServe } from "./inngest";
import { gameBotAgent } from "./agents/gameBot";
import { gameBotWorkflow } from "./workflows/gameBotWorkflow";
import { registerTelegramTrigger } from "../triggers/telegramTriggers";
import type { TriggerInfoTelegramOnNewMessage } from "../triggers/telegramTriggers";

class ProductionPinoLogger extends MastraLogger {
  protected logger: pino.Logger;

  constructor(
    options: {
      name?: string;
      level?: LogLevel;
    } = {},
  ) {
    super(options);

    this.logger = pino({
      name: options.name || "app",
      level: options.level || LogLevel.INFO,
      base: {},
      formatters: {
        level: (label: string, _number: number) => ({
          level: label,
        }),
      },
      timestamp: () => `,"time":"${new Date(Date.now()).toISOString()}"`,
    });
  }

  debug(message: string, args: Record<string, any> = {}): void {
    this.logger.debug(args, message);
  }

  info(message: string, args: Record<string, any> = {}): void {
    this.logger.info(args, message);
  }

  warn(message: string, args: Record<string, any> = {}): void {
    this.logger.warn(args, message);
  }

  error(message: string, args: Record<string, any> = {}): void {
    this.logger.error(args, message);
  }
}

export const mastra = new Mastra({
  storage: sharedPostgresStorage,
  agents: { gameBotAgent },
  workflows: { gameBotWorkflow },
  mcpServers: {
    allTools: new MCPServer({
      name: "allTools",
      version: "1.0.0",
      tools: {},
    }),
  },
  bundler: {
    // A few dependencies are not properly picked up by
    // the bundler if they are not added directly to the
    // entrypoint.
    externals: [
      "@slack/web-api",
      "inngest",
      "inngest/hono",
      "hono",
      "hono/streaming",
    ],
    // sourcemaps are good for debugging.
    sourcemap: true,
  },
  server: {
    host: "0.0.0.0",
    port: 5000,
    middleware: [
      async (c, next) => {
        const mastra = c.get("mastra");
        const logger = mastra?.getLogger();
        logger?.debug("[Request]", { method: c.req.method, url: c.req.url });
        try {
          await next();
        } catch (error) {
          logger?.error("[Response]", {
            method: c.req.method,
            url: c.req.url,
            error,
          });
          if (error instanceof MastraError) {
            if (error.id === "AGENT_MEMORY_MISSING_RESOURCE_ID") {
              // This is typically a non-retirable error. It means that the request was not
              // setup correctly to pass in the necessary parameters.
              throw new NonRetriableError(error.message, { cause: error });
            }
          } else if (error instanceof z.ZodError) {
            // Validation errors are never retriable.
            throw new NonRetriableError(error.message, { cause: error });
          }

          throw error;
        }
      },
    ],
    apiRoutes: [
      // This API route is used to register the Mastra workflow (inngest function) on the inngest server
      {
        path: "/api/inngest",
        method: "ALL",
        createHandler: async ({ mastra }) => inngestServe({ mastra, inngest }),
        // The inngestServe function integrates Mastra workflows with Inngest by:
        // 1. Creating Inngest functions for each workflow with unique IDs (workflow.${workflowId})
        // 2. Setting up event handlers that:
        //    - Generate unique run IDs for each workflow execution
        //    - Create an InngestExecutionEngine to manage step execution
        //    - Handle workflow state persistence and real-time updates
        // 3. Establishing a publish-subscribe system for real-time monitoring
        //    through the workflow:${workflowId}:${runId} channel
      },
      // 游戏列表网页
      {
        path: "/api/games/list",
        method: "GET",
        createHandler: async () => {
          return async (c) => {
            const htmlContent = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>电子游戏大厅 - GoldenGateX</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); min-height: 100vh; padding: 20px; }
        .header { text-align: center; color: white; margin-bottom: 30px; }
        .header h1 { font-size: 28px; margin-bottom: 10px; }
        .header p { opacity: 0.9; font-size: 14px; }
        .tabs { display: flex; gap: 10px; margin-bottom: 20px; overflow-x: auto; padding-bottom: 10px; }
        .tab { background: rgba(255, 255, 255, 0.2); border: none; color: white; padding: 10px 20px; border-radius: 20px; cursor: pointer; white-space: nowrap; transition: all 0.3s; }
        .tab.active { background: white; color: #667eea; }
        .games-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 15px; max-width: 1200px; margin: 0 auto; }
        .game-card { background: white; border-radius: 12px; overflow: hidden; cursor: pointer; transition: transform 0.2s, box-shadow 0.2s; }
        .game-card:hover { transform: translateY(-4px); box-shadow: 0 8px 16px rgba(0, 0, 0, 0.2); }
        .game-card img { width: 100%; height: 120px; object-fit: cover; background: #f0f0f0; }
        .game-card .info { padding: 10px; }
        .game-card .name { font-size: 14px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .game-card .vendor { font-size: 12px; color: #666; margin-top: 4px; }
        .loading { text-align: center; color: white; padding: 40px; font-size: 18px; }
        .error { text-align: center; color: white; padding: 40px; background: rgba(255, 0, 0, 0.2); border-radius: 12px; margin: 20px; }
        .loader { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.8); display: none; align-items: center; justify-content: center; z-index: 1000; }
        .loader.active { display: flex; }
        .spinner { border: 4px solid rgba(255, 255, 255, 0.3); border-top: 4px solid white; border-radius: 50%; width: 50px; height: 50px; animation: spin 1s linear infinite; }
        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    </style>
</head>
<body>
    <div class="header">
        <h1>🎮 电子游戏大厅</h1>
        <p>选择您喜欢的游戏，立即开始体验！</p>
    </div>
    <div class="tabs" id="tabs">
        <button class="tab active" data-type="all">全部游戏</button>
        <button class="tab" data-type="2">🎰 老虎机</button>
        <button class="tab" data-type="3">🎮 迷你游戏</button>
        <button class="tab" data-type="4">🎯 其他游戏</button>
    </div>
    <div class="games-grid" id="gamesGrid"></div>
    <div class="loading" id="loading">加载游戏中...</div>
    <div class="loader" id="loader"><div class="spinner"></div></div>
    <script>
        const API_BASE = window.location.origin;
        const urlParams = new URLSearchParams(window.location.search);
        const telegramId = urlParams.get('userId') || 'guest';
        let allGames = [];
        let currentType = 'all';
        async function fetchGames() {
            try {
                const response = await fetch(\`\${API_BASE}/api/games/electronic\`);
                const data = await response.json();
                if (data.success) {
                    allGames = data.games;
                    renderGames();
                } else {
                    showError('加载游戏失败，请稍后重试');
                }
            } catch (error) {
                showError('网络错误，请检查连接');
            }
        }
        function renderGames() {
            const loading = document.getElementById('loading');
            const grid = document.getElementById('gamesGrid');
            loading.style.display = 'none';
            const filtered = currentType === 'all' ? allGames : allGames.filter(g => g.type === parseInt(currentType));
            if (filtered.length === 0) {
                grid.innerHTML = '<div class="error">暂无游戏</div>';
                return;
            }
            grid.innerHTML = filtered.map(game => \`
                <div class="game-card" onclick="launchGame('\${game.vendorCode}', '\${game.gameCode}', '\${game.gameName}')">
                    <img src="\${game.thumbnail}" alt="\${game.gameName}" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22150%22 height=%22120%22%3E%3Crect fill=%22%23ddd%22 width=%22150%22 height=%22120%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 fill=%22%23999%22%3E\${game.gameName}%3C/text%3E%3C/svg%3E'" />
                    <div class="info">
                        <div class="name">\${game.gameName}</div>
                        <div class="vendor">\${game.provider}</div>
                    </div>
                </div>
            \`).join('');
        }
        async function launchGame(vendorCode, gameCode, gameName) {
            const loader = document.getElementById('loader');
            loader.classList.add('active');
            try {
                const response = await fetch(\`\${API_BASE}/api/games/launch\`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ telegramId, vendorCode, gameCode })
                });
                const data = await response.json();
                if (data.success && data.url) {
                    window.location.href = data.url;
                } else {
                    alert('启动游戏失败: ' + (data.error || '未知错误'));
                }
            } catch (error) {
                alert('网络错误，请重试');
            } finally {
                loader.classList.remove('active');
            }
        }
        function showError(message) {
            document.getElementById('loading').style.display = 'none';
            document.getElementById('gamesGrid').innerHTML = \`<div class="error">\${message}</div>\`;
        }
        document.getElementById('tabs').addEventListener('click', (e) => {
            if (e.target.classList.contains('tab')) {
                document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
                e.target.classList.add('active');
                currentType = e.target.dataset.type;
                renderGames();
            }
        });
        fetchGames();
    </script>
</body>
</html>`;
            return c.html(htmlContent);
          };
        }
      },
      // API: 获取电子游戏列表（老虎机+迷你+其他）
      {
        path: "/api/games/electronic",
        method: "GET",
        createHandler: async ({ mastra }) => {
          return async (c) => {
            const logger = mastra.getLogger();
            logger?.info("📋 [API] 获取电子游戏列表");

            try {
              const { ggxClient } = await import("./tools/ggxApiClient");
              
              const vendors = await ggxClient.getVendors(logger);
              const electronicVendors = vendors.filter(v => 
                v.type === 2 || v.type === 3 || v.type === 4
              );
              
              const gamesPromises = electronicVendors.map(async (vendor) => {
                try {
                  const games = await ggxClient.getGameList(
                    vendor.vendorCode,
                    "zh-cn",
                    logger
                  );
                  
                  return games.map(game => ({
                    ...game,
                    type: vendor.type
                  }));
                } catch (error) {
                  logger?.warn(`[API] 获取 ${vendor.vendorCode} 游戏列表失败`, { error });
                  return [];
                }
              });
              
              const gamesArrays = await Promise.all(gamesPromises);
              const allGames = gamesArrays.flat();
              
              logger?.info("✅ [API] 电子游戏列表获取成功", { count: allGames.length });
              
              return c.json({
                success: true,
                games: allGames
              });
            } catch (error) {
              logger?.error("❌ [API] 获取电子游戏列表失败", { error });
              return c.json({
                success: false,
                error: "获取游戏列表失败"
              }, 500);
            }
          };
        }
      },
      // API: 启动游戏
      {
        path: "/api/games/launch",
        method: "POST",
        createHandler: async ({ mastra }) => {
          return async (c) => {
            const logger = mastra.getLogger();
            const body = await c.req.json();
            const { telegramId, vendorCode, gameCode } = body;
            
            logger?.info("🚀 [API] 启动游戏", { telegramId, vendorCode, gameCode });
            
            try {
              const { ggxClient } = await import("./tools/ggxApiClient");
              const userCode = `telegram_${telegramId}`;
              
              // 创建用户（如果不存在）
              await ggxClient.createUser(userCode, logger);
              
              // 充值500积分
              await ggxClient.deposit(userCode, 500, logger);
              
              // 获取游戏URL
              const gameUrl = await ggxClient.getLaunchUrl(
                vendorCode,
                gameCode,
                userCode,
                "zh-cn",
                logger
              );
              
              logger?.info("✅ [API] 游戏URL获取成功");
              
              return c.json({
                success: true,
                url: gameUrl
              });
            } catch (error) {
              logger?.error("❌ [API] 启动游戏失败", { error });
              return c.json({
                success: false,
                error: "启动游戏失败"
              }, 500);
            }
          };
        }
      },
      ...registerTelegramTrigger({
        triggerType: "telegram/message",
        handler: async (mastra: Mastra, triggerInfo: TriggerInfoTelegramOnNewMessage) => {
          const logger = mastra.getLogger();
          logger?.info("📝 [Telegram Trigger] 收到消息", { triggerInfo });

          const isCallbackQuery = !!triggerInfo.payload?.callback_query;
          
          const telegramId = isCallbackQuery
            ? triggerInfo.payload?.callback_query?.from?.id?.toString() || ""
            : triggerInfo.payload?.message?.from?.id?.toString() || "";
            
          const telegramUsername = isCallbackQuery
            ? triggerInfo.payload?.callback_query?.from?.username || ""
            : triggerInfo.payload?.message?.from?.username || "";
            
          const chatId = isCallbackQuery
            ? triggerInfo.payload?.callback_query?.message?.chat?.id?.toString() || ""
            : triggerInfo.payload?.message?.chat?.id?.toString() || "";
            
          const userText = isCallbackQuery
            ? ""
            : triggerInfo.payload?.message?.text || "";
            
          const callbackData = isCallbackQuery
            ? triggerInfo.payload?.callback_query?.data || ""
            : undefined;
            
          const threadId = `telegram/${telegramId}`;

          if (!telegramId || !chatId) {
            logger?.error("❌ [Telegram Trigger] 缺少必要的用户信息");
            return;
          }

          const promptWithContext = isCallbackQuery
            ? `用户Telegram ID: ${telegramId}${telegramUsername ? `，用户名: @${telegramUsername}` : ""}

回调按钮: ${callbackData}`
            : `用户Telegram ID: ${telegramId}${telegramUsername ? `，用户名: @${telegramUsername}` : ""}

用户消息: ${userText}`;

          const rawMessage = isCallbackQuery
            ? callbackData || ""
            : userText;

          const run = await mastra.getWorkflow("gameBotWorkflow").createRunAsync();
          await run.start({
            inputData: {
              message: promptWithContext,
              threadId,
              chatId,
              telegramId,
              rawMessage,
            },
          });
        },
      }),
    ],
  },
  logger:
    process.env.NODE_ENV === "production"
      ? new ProductionPinoLogger({
          name: "Mastra",
          level: "info",
        })
      : new PinoLogger({
          name: "Mastra",
          level: "info",
        }),
});

/*  Sanity check 1: Throw an error if there are more than 1 workflows.  */
// !!!!!! Do not remove this check. !!!!!!
if (Object.keys(mastra.getWorkflows()).length > 1) {
  throw new Error(
    "More than 1 workflows found. Currently, more than 1 workflows are not supported in the UI, since doing so will cause app state to be inconsistent.",
  );
}

/*  Sanity check 2: Throw an error if there are more than 1 agents.  */
// !!!!!! Do not remove this check. !!!!!!
if (Object.keys(mastra.getAgents()).length > 1) {
  throw new Error(
    "More than 1 agents found. Currently, more than 1 agents are not supported in the UI, since doing so will cause app state to be inconsistent.",
  );
}
