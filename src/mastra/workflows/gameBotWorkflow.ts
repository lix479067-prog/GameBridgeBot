import { createWorkflow, createStep } from "../inngest";
import { z } from "zod";
import { gameBotAgent } from "../agents/gameBot";
import { getOrCreateUser } from "../../shared/db";
import { checkAndResetIfTimeout, getUserMode, switchUserMode } from "../tools/userModeManager";
import { getMainMenuKeyboard, handleKeyboardCallback } from "../tools/keyboardModeHandler";

const processMessageStep = createStep({
  id: "process-message",
  description: "处理用户消息（支持键盘模式和AI模式）",
  inputSchema: z.object({
    message: z.string().describe("用户消息（包含上下文信息）"),
    threadId: z.string().describe("对话线程ID"),
    chatId: z.string().describe("Telegram聊天ID"),
    telegramId: z.string().describe("用户Telegram ID"),
    rawMessage: z.string().describe("原始消息内容"),
  }),
  outputSchema: z.object({
    response: z.string().describe("响应文本"),
    keyboard: z.array(
      z.array(
        z.object({
          text: z.string(),
          callback_data: z.string().optional(),
          url: z.string().optional(),
        })
      )
    ).optional().describe("Telegram inline keyboard（可选）"),
    chatId: z.string().describe("Telegram聊天ID"),
  }),
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    const { message, threadId, chatId, telegramId, rawMessage } = inputData;

    logger?.info("📨 [ProcessMessage] Received message", {
      messageLength: message.length,
      threadId,
      rawMessage,
    });

    // 初始化用户并检查超时
    await getOrCreateUser(telegramId);
    const { shouldReset, currentMode } = await checkAndResetIfTimeout(telegramId, logger);

    // 处理 /start 命令
    if (rawMessage === "/start" || rawMessage.startsWith("/start")) {
      logger?.info("🚀 [ProcessMessage] Handling /start command");
      const keyboard = await getMainMenuKeyboard();
      return {
        response: "🎮 欢迎来到GoldenGateX试玩机器人！\n\n您有500免费积分可以体验所有游戏类型。\n\n请选择您想要的操作：",
        keyboard,
        chatId,
      };
    }

    // 处理按钮回调
    if (message.includes("回调按钮:")) {
      const callbackData = message.split("回调按钮:")[1]?.trim();
      logger?.info("⌨️ [ProcessMessage] Handling keyboard callback", { callbackData });
      
      if (callbackData) {
        const result = await handleKeyboardCallback(callbackData, telegramId, logger);
        
        // 如果需要切换到AI模式，更新用户模式
        if (result.shouldSwitchToAI) {
          await switchUserMode(telegramId, "ai", logger);
          logger?.info("✅ [ProcessMessage] Switched to AI mode");
        }
        
        return {
          response: result.message,
          keyboard: result.keyboard,
          chatId,
        };
      }
    }

    // 超时重置到键盘模式
    if (shouldReset) {
      logger?.info("⏰ [ProcessMessage] User timeout, reset to keyboard mode");
      const keyboard = await getMainMenuKeyboard();
      return {
        response: "由于30分钟未活动，已自动切换回按键菜单模式。\n\n请使用下方按钮继续操作：",
        keyboard,
        chatId,
      };
    }

    // 获取当前模式
    const mode = currentMode || "keyboard";
    logger?.info("📋 [ProcessMessage] Current mode", { mode });

    // 键盘模式：返回提示
    if (mode === "keyboard") {
      logger?.info("⌨️ [ProcessMessage] User in keyboard mode, showing menu");
      const keyboard = await getMainMenuKeyboard();
      return {
        response: "您当前在按键菜单模式，请使用下方按钮操作。\n\n如需使用AI对话，请点击「切换AI对话模式」按钮。",
        keyboard,
        chatId,
      };
    }

    // AI模式：调用Agent
    logger?.info("🤖 [ProcessMessage] User in AI mode, calling agent", {
      messageLength: message.length,
      threadId,
    });

    const { text } = await gameBotAgent.generate(
      [{ role: "user", content: message }],
      {
        resourceId: "bot",
        threadId,
        maxSteps: 5,
      }
    );

    logger?.info("✅ [ProcessMessage] Agent response received", {
      textLength: text?.length || 0,
    });

    // 尝试解析JSON响应
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        logger?.info("📦 [ProcessMessage] Parsed JSON response", {
          hasText: !!parsed.text,
          hasKeyboard: !!parsed.keyboard,
        });
        return {
          response: parsed.text || text,
          keyboard: parsed.keyboard,
          chatId,
        };
      }
    } catch (error) {
      logger?.warn("⚠️ [ProcessMessage] Failed to parse JSON, using raw text");
    }

    // 如果解析失败，返回原始文本
    return {
      response: text || "抱歉，处理失败",
      chatId,
    };
  },
});

const sendReplyStep = createStep({
  id: "send-reply",
  description: "发送回复到Telegram",
  inputSchema: z.object({
    response: z.string().describe("要发送的响应文本"),
    keyboard: z.array(
      z.array(
        z.object({
          text: z.string(),
          callback_data: z.string().nullable().default(null),
          url: z.string().nullable().default(null),
        })
      )
    ).optional().describe("Telegram inline keyboard（可选）"),
    chatId: z.string().describe("Telegram聊天ID"),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    const { response, keyboard, chatId } = inputData;

    logger?.info("📨 [SendReply] Sending message", {
      chatId,
      responseLength: response.length,
      hasKeyboard: !!keyboard,
    });

    const botToken = process.env.TELEGRAM_BOT_TOKEN;

    if (!botToken) {
      logger?.error("❌ [SendReply] TELEGRAM_BOT_TOKEN not set");
      throw new Error("TELEGRAM_BOT_TOKEN is not set");
    }

    const payload: any = {
      chat_id: chatId,
      text: response,
    };

    if (keyboard && keyboard.length > 0) {
      payload.reply_markup = {
        inline_keyboard: keyboard,
      };
      logger?.info("📨 [SendReply] Including keyboard", {
        buttons: keyboard.length,
      });
    }

    try {
      const telegramResponse = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const result = await telegramResponse.json();

      if (!result.ok) {
        logger?.error("❌ [SendReply] Telegram API error", { result });
        throw new Error(`Telegram API error: ${result.description || 'Unknown error'}`);
      }

      logger?.info("✅ [SendReply] Message sent successfully");
      return { sent: true };
    } catch (error) {
      logger?.error("❌ [SendReply] Failed to send message", { error });
      throw error;
    }
  },
});

export const gameBotWorkflow = createWorkflow({
  id: "gameBotWorkflow",
  description: "游戏机器人工作流（双模式支持）",
  inputSchema: z.object({
    message: z.string(),
    threadId: z.string(),
    chatId: z.string(),
    telegramId: z.string(),
    rawMessage: z.string(),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
})
  .then(processMessageStep)
  .then(sendReplyStep)
  .commit();
