import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { getUserGameHistory, getOrCreateUser } from "../../shared/db";

export const getGameHistoryTool = createTool({
  id: "get-game-history",
  description: `查询用户最近玩过的游戏记录。显示用户最近玩过的10个游戏。`,
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram用户ID"),
    telegramUsername: z.string().optional().describe("Telegram用户名（可选）"),
  }),
  outputSchema: z.object({
    history: z.array(
      z.object({
        gameName: z.string(),
        playedAt: z.string(),
      })
    ),
    count: z.number(),
    message: z.string(),
  }),
  execute: async ({ context: { telegramId, telegramUsername }, mastra }) => {
    const logger = mastra?.getLogger();

    logger?.info("🔧 [GetGameHistory] 查询游戏历史", { telegramId });

    try {
      await getOrCreateUser(telegramId, telegramUsername);

      const history = await getUserGameHistory(telegramId);

      const formattedHistory = history.map((record) => ({
        gameName: record.gameName,
        playedAt: record.createdAt.toISOString(),
      }));

      logger?.info("✅ [GetGameHistory] 游戏历史查询成功", {
        count: formattedHistory.length,
      });

      if (formattedHistory.length === 0) {
        return {
          history: [],
          count: 0,
          message: "您还没有玩过任何游戏。开始探索游戏吧！",
        };
      }

      return {
        history: formattedHistory,
        count: formattedHistory.length,
        message: `找到 ${formattedHistory.length} 条游戏记录。`,
      };
    } catch (error) {
      logger?.error("❌ [GetGameHistory] 查询游戏历史失败", { error });
      throw error;
    }
  },
});
