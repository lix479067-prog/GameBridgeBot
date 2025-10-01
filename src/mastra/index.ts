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
      // 静态文件：游戏列表页面
      {
        path: "/games",
        method: "GET",
        createHandler: async () => {
          return async (c) => {
            const fs = await import("fs/promises");
            const path = await import("path");
            
            try {
              const htmlPath = path.join(process.cwd(), "src", "public", "games.html");
              const html = await fs.readFile(htmlPath, "utf-8");
              return c.html(html);
            } catch (error) {
              return c.text("游戏列表页面未找到", 404);
            }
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
