import type { IMastraLogger } from "@mastra/core/logger";
import { ggxClient } from "./ggxApiClient";
import { getOrCreateUser, tryInitializeGgxAccount } from "../../shared/db";

export interface KeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export async function getMainMenuKeyboard(): Promise<KeyboardButton[][]> {
  return [
    [{ text: "👤 真人视讯", callback_data: "game_type_1" }],
    [{ text: "🎮 电子游戏", callback_data: "electronic_games" }],
    [{ text: "💰 查看余额", callback_data: "check_balance" }],
    [{ text: "💸 提现", callback_data: "withdraw" }],
    [{ text: "🤖 切换AI对话模式", callback_data: "switch_to_ai" }],
  ];
}

export async function getGameTypeKeyboard(
  gameType: number,
  logger?: IMastraLogger
): Promise<{ keyboard: KeyboardButton[][]; message: string }> {
  logger?.info("🎮 [KeyboardHandler] Getting game type keyboard", { gameType });

  try {
    const vendors = await ggxClient.getVendors(logger);
    const filteredVendors = vendors.filter(
      (v) => Number(v.type) === gameType
    );

    if (filteredVendors.length === 0) {
      logger?.warn("⚠️ [KeyboardHandler] No vendors found for type", {
        gameType,
      });
      return {
        keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
        message: "暂无该类型游戏",
      };
    }

    const gameTypeName =
      gameType === 1
        ? "真人娱乐"
        : gameType === 2
        ? "老虎机"
        : gameType === 3
        ? "迷你游戏"
        : "其他";

    const firstVendor = filteredVendors[0];
    const gameList = await ggxClient.getGameList(
      firstVendor.vendorCode,
      "zh-cn",
      logger
    );

    if (gameList.length === 0) {
      logger?.warn("⚠️ [KeyboardHandler] No games found");
      return {
        keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
        message: "该供应商暂无游戏",
      };
    }

    // 查找lobby游戏（游戏大厅入口）
    const lobbyGame = gameList.find(game => game.gameCode === "lobby");
    const gameToLaunch = lobbyGame || gameList[0]; // 如果没有lobby就用第一个游戏
    
    logger?.debug("✅ [KeyboardHandler] Game list loaded", {
      count: gameList.length,
      hasLobby: !!lobbyGame,
    });

    if (!gameToLaunch) {
      logger?.warn("⚠️ [KeyboardHandler] No games found for vendor");
      return {
        keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
        message: "该供应商暂无游戏",
      };
    }

    const keyboard: KeyboardButton[][] = [
      [
        {
          text: `🎮 进入${gameTypeName}大厅`,
          callback_data: `launch_game_${firstVendor.vendorCode}_${gameToLaunch.gameCode}`,
        },
      ],
      [{ text: "🔙 返回主菜单", callback_data: "main_menu" }],
    ];

    const message = lobbyGame 
      ? `🎰 ${gameTypeName}游戏大厅已准备好！\n\n点击按钮进入大厅，里面有 ${gameList.length} 款游戏可供选择`
      : `🎰 ${gameTypeName}游戏已准备好！\n共有 ${gameList.length} 款游戏可供体验`;

    return { keyboard, message };
  } catch (error) {
    logger?.error("❌ [KeyboardHandler] Error getting game type keyboard", {
      error,
    });
    return {
      keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
      message: "获取游戏列表失败，请稍后再试",
    };
  }
}

export async function handleKeyboardCallback(
  callbackData: string,
  telegramId: string,
  logger?: IMastraLogger
): Promise<{
  message: string;
  keyboard?: KeyboardButton[][];
  shouldSwitchToAI?: boolean;
}> {
  logger?.info("🎯 [KeyboardHandler] Handling callback", { callbackData });

  if (callbackData === "main_menu") {
    const keyboard = await getMainMenuKeyboard();
    return {
      message: "🎮 主菜单\n\n请选择您想要的操作：",
      keyboard,
    };
  }

  if (callbackData.startsWith("game_type_")) {
    const gameType = parseInt(callbackData.replace("game_type_", ""));
    const result = await getGameTypeKeyboard(gameType, logger);
    return {
      message: result.message,
      keyboard: result.keyboard,
    };
  }

  if (callbackData === "electronic_games") {
    logger?.info("🎮 [KeyboardHandler] 电子游戏提示 - 建议使用AI模式");
    
    return {
      message: "🎮 电子游戏有超多选择！\n\n由于没有做外部访问前端界面，电子游戏有1900+款游戏可玩！\n\n💡 建议切换到AI对话模式，告诉我你想玩什么类型的游戏，我会帮你找到最合适的！\n\n比如你可以说：\n• 我想玩老虎机\n• 有什么推荐的电子游戏\n• 来个刺激的游戏",
      keyboard: [
        [{ text: "🤖 切换AI对话模式", callback_data: "switch_to_ai" }],
        [{ text: "🔙 返回主菜单", callback_data: "main_menu" }],
      ],
    };
  }

  if (callbackData === "switch_to_ai") {
    return {
      message:
        '🤖 已切换到AI对话模式\n\n现在您可以用自然语言和我交流，比如：\n- 我想玩老虎机\n- 有什么好玩的游戏\n- 查看我的余额\n\n发送"返回菜单"或"键盘模式"可以切回按键模式',
      shouldSwitchToAI: true,
    };
  }

  if (callbackData === "check_balance") {
    try {
      const userCode = `telegram_${telegramId}`;
      logger?.info("💰 [KeyboardHandler] Checking balance", { userCode });

      const balance = await ggxClient.getBalance(userCode, logger);

      return {
        message: `💰 当前余额\n\n账户余额：${balance} 积分\n\n您可以继续选择游戏进行体验`,
        keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
      };
    } catch (error) {
      logger?.error("❌ [KeyboardHandler] Failed to get balance", { error });
      return {
        message: "查询余额失败，您可能还没有创建游戏账户。\n\n请先选择一个游戏开始体验！",
        keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
      };
    }
  }

  if (callbackData === "withdraw") {
    logger?.info("💸 [KeyboardHandler] Withdraw request (humorous rejection)");
    
    return {
      message: "💸 提现？\n\n哈哈哈哈哈...想屁吃呢？还想提现？\n\n这是试玩账户，我们送的500积分已经够意思了！\n\n💡 好好玩游戏吧，别想着薅羊毛～ 😏",
      keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
    };
  }

  if (callbackData === "game_history") {
    return {
      message: "📜 游戏历史功能开发中，敬请期待！",
      keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
    };
  }

  if (callbackData.startsWith("launch_game_")) {
    try {
      const parts = callbackData.replace("launch_game_", "").split("_");
      const vendorCode = parts[0];
      const gameSlug = parts.slice(1).join("_");
      
      logger?.info("🚀 [KeyboardHandler] Launching game", { vendorCode, gameSlug });

      const userCode = `telegram_${telegramId}`;
      
      // 获取或创建数据库用户记录
      const dbUser = await getOrCreateUser(telegramId);

      // 只在第一次充值（终生500积分）- 使用原子性操作避免竞态条件
      if (!dbUser.isGgxInitialized) {
        logger?.info("💰 [KeyboardHandler] Initializing GGX account");
        
        try {
          // 1. 创建GGX用户（幂等：如果已存在则忽略）
          await ggxClient.createUser(userCode, logger);
        } catch (error: any) {
          // 如果用户已存在，继续（可能是DB重置但GGX端存在）
          if (!error?.message?.includes("already exists")) {
            throw error;
          }
          logger?.debug("🔄 [KeyboardHandler] GGX user already exists, continuing");
        }

        // 2. 原子性地标记初始化（防止双重充值）
        const wasInitialized = await tryInitializeGgxAccount(telegramId, userCode);
        
        if (wasInitialized) {
          // 只有当我们"赢得竞争"时才充值
          await ggxClient.deposit(userCode, 500, logger);
          logger?.info("✅ [KeyboardHandler] GGX account initialized with 500 credits");
        } else {
          // 另一个并发请求已经初始化了
          logger?.debug("🔄 [KeyboardHandler] Account already initialized by concurrent request");
        }
      } else {
        logger?.debug("🔄 [KeyboardHandler] User already initialized, skipping deposit");
      }

      // 获取游戏URL
      const gameUrl = await ggxClient.getLaunchUrl(
        vendorCode,
        gameSlug,
        userCode,
        "zh-cn",
        logger
      );

      logger?.info("✅ [KeyboardHandler] Game ready");

      return {
        message: "🎮 游戏已准备就绪！\n\n点击下方按钮开始游戏：",
        keyboard: [
          [{ text: "🎯 开始游戏", url: gameUrl }],
          [{ text: "🔙 返回主菜单", callback_data: "main_menu" }],
        ],
      };
    } catch (error) {
      logger?.error("❌ [KeyboardHandler] Failed to launch game", { error });
      return {
        message: "获取游戏链接失败，请稍后再试",
        keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
      };
    }
  }

  return {
    message: "未知操作",
    keyboard: [[{ text: "🔙 返回主菜单", callback_data: "main_menu" }]],
  };
}
