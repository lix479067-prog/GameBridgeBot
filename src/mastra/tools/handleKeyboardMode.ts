import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { getOrCreateUser } from "../../shared/db";
import { checkAndResetIfTimeout, getUserMode } from "./userModeManager";
import { getMainMenuKeyboard, handleKeyboardCallback } from "./keyboardModeHandler";

export const handleKeyboardModeTool = createTool({
  id: "handle-keyboard-mode",
  description: `处理键盘模式的用户交互。当用户消息包含"回调按钮:"标记时使用此工具。
  此工具会：
  1. 初始化用户并检查30分钟超时
  2. 如果超时，自动重置到键盘模式并返回主菜单
  3. 处理键盘按钮回调并返回相应的响应和新键盘
  
  重要：此工具仅用于键盘模式（默认模式）的交互。`,
  
  inputSchema: z.object({
    telegramId: z.string().describe("用户的Telegram ID"),
    callbackData: z.string().describe("按钮回调数据，从消息中提取"),
  }),
  
  outputSchema: z.object({
    response: z.string().describe("要发送给用户的文本响应"),
    keyboard: z.array(
      z.array(
        z.object({
          text: z.string(),
          callback_data: z.string().optional(),
          url: z.string().optional(),
        })
      )
    ).optional().describe("Telegram inline keyboard（可选）"),
    shouldSwitchMode: z.boolean().describe("是否需要切换到AI模式"),
  }),
  
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    const { telegramId, callbackData } = context;
    
    logger?.info("⌨️ [HandleKeyboardMode] Starting", { telegramId, callbackData });
    
    await getOrCreateUser(telegramId);
    
    const { shouldReset, currentMode } = await checkAndResetIfTimeout(
      telegramId,
      logger
    );
    
    if (shouldReset) {
      logger?.info("⏰ [HandleKeyboardMode] User timeout, reset to keyboard mode");
      const keyboard = await getMainMenuKeyboard();
      return {
        response: "由于30分钟未活动，已自动切换回按键菜单模式。\n\n请使用下方按钮继续操作：",
        keyboard,
        shouldSwitchMode: false,
      };
    }
    
    if (currentMode !== "keyboard") {
      logger?.warn("⚠️ [HandleKeyboardMode] User not in keyboard mode");
      return {
        response: "您当前在AI对话模式，请先切换到按键模式。",
        shouldSwitchMode: false,
      };
    }
    
    logger?.info("⌨️ [HandleKeyboardMode] Processing callback", { callbackData });
    const result = await handleKeyboardCallback(callbackData, logger);
    
    logger?.info("✅ [HandleKeyboardMode] Completed", {
      responseLength: result.message.length,
      hasKeyboard: !!result.keyboard,
      shouldSwitchToAI: result.shouldSwitchToAI,
    });
    
    return {
      response: result.message,
      keyboard: result.keyboard,
      shouldSwitchMode: result.shouldSwitchToAI || false,
    };
  },
});
