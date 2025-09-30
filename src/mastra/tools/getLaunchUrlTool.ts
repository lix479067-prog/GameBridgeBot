import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { ggxClient } from "./ggxApiClient";
import { getOrCreateUser, markUserGgxInitialized, addGameHistory } from "../../shared/db";

export const getLaunchUrlTool = createTool({
  id: "get-launch-url",
  description: `生成游戏启动链接供用户点击进入游戏。当用户想要玩特定游戏时使用此工具。如果用户是首次进入游戏，系统会自动在GoldenGateX创建用户并充值500积分。`,
  inputSchema: z.object({
    vendorCode: z.string().describe("游戏提供商代码，例如: 'slot-pragmatic'"),
    gameCode: z.string().describe("游戏代码，从游戏列表中获取"),
    gameName: z.string().describe("游戏名称，用于记录历史"),
    telegramId: z.string().describe("Telegram用户ID"),
    telegramUsername: z.string().optional().describe("Telegram用户名（可选）"),
  }),
  outputSchema: z.object({
    launchUrl: z.string(),
    message: z.string(),
    isFirstTime: z.boolean(),
  }),
  execute: async ({
    context: { vendorCode, gameCode, gameName, telegramId, telegramUsername },
    mastra,
  }) => {
    const logger = mastra?.getLogger();

    logger?.info("🔧 [GetLaunchUrl] 开始生成游戏启动链接", {
      vendorCode,
      gameCode,
      telegramId,
    });

    try {
      const user = await getOrCreateUser(telegramId, telegramUsername);

      logger?.info("📝 [GetLaunchUrl] 用户信息", {
        userId: user.id,
        balance: user.balance,
        isGgxInitialized: user.isGgxInitialized,
      });

      let userCode = user.ggxUserCode || `tg_${telegramId}`;
      let isFirstTime = false;

      if (!user.isGgxInitialized) {
        logger?.info(
          "🎁 [GetLaunchUrl] 首次进入游戏，在GoldenGateX初始化用户并充值500积分",
          {
            userCode,
            currentBalance: user.balance,
          }
        );

        await ggxClient.createUser(userCode, logger);
        logger?.info("👤 [GetLaunchUrl] GoldenGateX用户创建成功");

        const depositedBalance = await ggxClient.deposit(
          userCode,
          user.balance,
          logger
        );
        logger?.info("💰 [GetLaunchUrl] 积分已转入游戏账户", {
          amount: user.balance,
          ggxBalance: depositedBalance,
        });

        await markUserGgxInitialized(telegramId, userCode);
        isFirstTime = true;

        logger?.info("✅ [GetLaunchUrl] 用户已在GoldenGateX初始化，数据库余额已清零");
      }

      const launchUrl = await ggxClient.getLaunchUrl(
        vendorCode,
        gameCode,
        userCode,
        "zh",
        logger
      );

      await addGameHistory(user.id, vendorCode, gameCode, gameName);

      logger?.info("✅ [GetLaunchUrl] 游戏启动链接生成成功", {
        launchUrl: launchUrl.substring(0, 50) + "...",
        isFirstTime,
      });

      return {
        launchUrl,
        message: isFirstTime
          ? "这是您的首次游戏！您的账户已获得500试玩积分。点击链接开始游戏！"
          : "游戏链接已准备好！点击开始游戏。",
        isFirstTime,
      };
    } catch (error) {
      logger?.error("❌ [GetLaunchUrl] 生成游戏链接失败", { error });
      throw error;
    }
  },
});
