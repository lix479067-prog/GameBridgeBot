import { createWorkflow, createStep } from "../inngest";
import { z } from "zod";
import { gameBotAgent } from "../agents/gameBot";

const responseSchema = z.object({
  text: z.string().describe("响应文本"),
  keyboard: z.array(
    z.array(
      z.object({
        text: z.string().describe("按钮文本"),
        callback_data: z.string().nullable().default(null).describe("回调数据，如果是URL按钮则为null"),
        url: z.string().nullable().default(null).describe("URL链接，如果是回调按钮则为null"),
      })
    )
  ).optional().describe("Telegram inline keyboard（可选）"),
});

const processMessageStep = createStep({
  id: "process-message",
  description: "使用Agent处理用户消息",
  inputSchema: z.object({
    message: z.string().describe("用户消息（包含上下文信息）"),
    threadId: z.string().describe("对话线程ID"),
    chatId: z.string().describe("Telegram聊天ID"),
  }),
  outputSchema: z.object({
    response: z.string().describe("Agent的响应文本"),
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
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    const { message, threadId, chatId } = inputData;

    logger?.info("🤖 [ProcessMessage] Calling agent", {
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
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
})
  .then(processMessageStep)
  .then(sendReplyStep)
  .commit();
