import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { ggxClient } from "./ggxApiClient";

export const getGameListTool = createTool({
  id: "get-game-list",
  description: `获取指定游戏提供商的游戏列表（默认返回前10款热门游戏）。用户可以浏览各种老虎机、真人娱乐场和迷你游戏。使用此工具向用户展示可用的游戏。`,
  inputSchema: z.object({
    vendorCode: z
      .string()
      .describe(
        "游戏提供商代码，例如: 'slot-pragmatic' (PG老虎机), 'casino-evolution' (Evolution真人娱乐场), 'mini-crash' (崩溃游戏)"
      ),
    language: z
      .string()
      .default("en")
      .describe("语言代码，默认为英语 (en)，也可以是中文 (zh)"),
    limit: z
      .number()
      .default(10)
      .describe("返回游戏数量限制，默认10款，最多20款"),
  }),
  outputSchema: z.object({
    games: z.array(
      z.object({
        gameCode: z.string(),
        gameName: z.string(),
        thumbnail: z.string(),
        provider: z.string(),
      })
    ),
    count: z.number(),
  }),
  execute: async ({ context: { vendorCode, language }, mastra }) => {
    const logger = mastra?.getLogger();
    
    logger?.info("🔧 [GetGameList] 开始获取游戏列表", {
      vendorCode,
      language,
    });

    try {
      const games = await ggxClient.getGameList(vendorCode, language, logger);

      const simplifiedGames = games
        .filter((game) => !game.underMaintenance)
        .map((game) => ({
          gameCode: game.gameCode,
          gameName: game.gameName,
          thumbnail: game.thumbnail,
          provider: game.provider,
        }));

      logger?.info("✅ [GetGameList] 游戏列表获取成功", {
        count: simplifiedGames.length,
      });

      return {
        games: simplifiedGames,
        count: simplifiedGames.length,
      };
    } catch (error) {
      logger?.error("❌ [GetGameList] 获取游戏列表失败", { error });
      throw error;
    }
  },
});
