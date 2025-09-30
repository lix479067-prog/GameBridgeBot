import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { getOrCreateUser } from "../../shared/db";
import { ggxClient } from "./ggxApiClient";

export const getUserBalanceTool = createTool({
  id: "get-user-balance",
  description: `查询用户的当前余额。用户可以随时查看他们还有多少试玩积分。`,
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram用户ID"),
    telegramUsername: z.string().optional().describe("Telegram用户名（可选）"),
  }),
  outputSchema: z.object({
    balance: z.number(),
    isGgxInitialized: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context: { telegramId, telegramUsername }, mastra }) => {
    const logger = mastra?.getLogger();

    logger?.info("🔧 [GetUserBalance] 查询用户余额", { telegramId });

    try {
      const user = await getOrCreateUser(telegramId, telegramUsername);

      let balance = user.balance;

      if (user.isGgxInitialized && user.ggxUserCode) {
        logger?.info("💵 [GetUserBalance] 用户已初始化，查询GoldenGateX余额", {
          userCode: user.ggxUserCode,
        });

        balance = await ggxClient.getBalance(user.ggxUserCode, logger);

        logger?.info("✅ [GetUserBalance] GoldenGateX余额查询成功", {
          balance,
        });
      } else {
        logger?.info("💰 [GetUserBalance] 用户未初始化，返回数据库余额", {
          balance,
        });
      }

      return {
        balance,
        isGgxInitialized: user.isGgxInitialized,
        message: user.isGgxInitialized
          ? `您当前的游戏余额是 ${balance} 积分`
          : `您当前有 ${balance} 试玩积分。进入任意游戏后即可开始使用！`,
      };
    } catch (error) {
      logger?.error("❌ [GetUserBalance] 余额查询失败", { error });
      throw error;
    }
  },
});
