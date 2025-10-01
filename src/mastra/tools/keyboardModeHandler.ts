import type { IMastraLogger } from "@mastra/core/logger";
import { ggxClient } from "./ggxApiClient";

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
    
    logger?.info("✅ [KeyboardHandler] Game list fetched", {
      gameCount: gameList.length,
      hasLobby: !!lobbyGame,
      selectedGame: gameToLaunch?.gameCode,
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
    let baseUrl = process.env.GAME_PROXY_URL || 'http://localhost:5000';
    // 确保使用 HTTPS 协议（Telegram要求）
    if (baseUrl.startsWith('http://') && !baseUrl.includes('localhost')) {
      baseUrl = baseUrl.replace('http://', 'https://');
    }
    const gameListUrl = `${baseUrl}/api/games/list?userId=${telegramId}`;
    
    logger?.info("🎮 [KeyboardHandler] 返回电子游戏列表URL", { gameListUrl });
    
    return {
      message: "🎮 电子游戏大厅已准备就绪！\n\n点击下方按钮进入游戏列表，选择您喜欢的游戏开始体验：",
      keyboard: [
        [{ text: "🎯 进入游戏大厅", url: gameListUrl }],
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

      // 1. 尝试创建用户（如果已存在会返回现有用户）
      await ggxClient.createUser(userCode, logger);

      // 2. 充值500积分（如果已充值，API会处理）
      await ggxClient.deposit(userCode, 500, logger);

      // 3. 获取游戏URL
      const gameUrl = await ggxClient.getLaunchUrl(
        vendorCode,
        gameSlug,
        userCode,
        "zh-cn",
        logger
      );

      logger?.info("✅ [KeyboardHandler] Game URL obtained", { gameUrl });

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
