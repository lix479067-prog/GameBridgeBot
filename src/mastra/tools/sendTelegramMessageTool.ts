import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const sendTelegramMessageTool = createTool({
  id: "send-telegram-message",
  description: `发送消息到Telegram。支持纯文本消息和带按钮菜单的消息。`,
  inputSchema: z.object({
    chatId: z.string().describe("Telegram聊天ID"),
    message: z.string().describe("要发送的消息文本"),
    inlineKeyboard: z
      .array(
        z.array(
          z.object({
            text: z.string().describe("按钮显示的文字"),
            callback_data: z.string().optional().describe("按钮回调数据（用于普通按钮）"),
            url: z.string().optional().describe("按钮跳转URL（用于URL按钮）"),
          })
        )
      )
      .optional()
      .describe("可选的内联键盘按钮，每个内层数组代表一行按钮。每个按钮必须有callback_data或url其中之一"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context: { chatId, message, inlineKeyboard }, mastra }) => {
    const logger = mastra?.getLogger();

    logger?.info("📨 [SendTelegramMessage] 发送消息", {
      chatId,
      hasKeyboard: !!inlineKeyboard,
    });

    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (!botToken) {
        logger?.warn("⚠️ [SendTelegramMessage] 未配置TELEGRAM_BOT_TOKEN");
        return {
          success: false,
          message: "Telegram Bot Token未配置，消息无法发送",
        };
      }

      const payload: any = {
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
      };

      if (inlineKeyboard && inlineKeyboard.length > 0) {
        payload.reply_markup = {
          inline_keyboard: inlineKeyboard,
        };
      }

      const response = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        logger?.error("❌ [SendTelegramMessage] 发送失败", {
          status: response.status,
          error: errorText,
        });
        throw new Error(`发送消息失败: ${response.status} ${errorText}`);
      }

      logger?.info("✅ [SendTelegramMessage] 消息发送成功");

      return {
        success: true,
        message: "消息已发送",
      };
    } catch (error) {
      logger?.error("❌ [SendTelegramMessage] 发送消息失败", { error });
      throw error;
    }
  },
});
