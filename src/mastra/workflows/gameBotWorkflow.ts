import { createWorkflow, createStep } from "../inngest";
import { z } from "zod";
import { gameBotAgent } from "../agents/gameBot";

const useAgentStep = createStep({
  id: "use-agent",
  description: "调用游戏机器人Agent处理用户消息",
  inputSchema: z.object({
    message: z.string(),
    threadId: z.string(),
    chatId: z.string(),
  }),
  outputSchema: z.object({
    response: z.string(),
    chatId: z.string(),
  }),
  execute: async ({ inputData }) => {
    const { message, threadId, chatId } = inputData;

    const { text } = await gameBotAgent.generate(
      [{ role: "user", content: message }],
      {
        resourceId: "bot",
        threadId,
        maxSteps: 5,
      }
    );

    return {
      response: text,
      chatId,
    };
  },
});

const sendReplyStep = createStep({
  id: "send-reply",
  description: "发送回复到Telegram",
  inputSchema: z.object({
    response: z.string(),
    chatId: z.string(),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
  execute: async ({ inputData }) => {
    const { response, chatId } = inputData;

    const botToken = process.env.TELEGRAM_BOT_TOKEN;

    if (!botToken) {
      throw new Error("TELEGRAM_BOT_TOKEN is not set");
    }

    const telegramResponse = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          chat_id: chatId,
          text: response,
          parse_mode: "Markdown",
        }),
      }
    );

    if (!telegramResponse.ok) {
      const errorData = await telegramResponse.json();
      throw new Error(
        `Failed to send Telegram message: ${JSON.stringify(errorData)}`
      );
    }

    return { sent: true };
  },
});

export const gameBotWorkflow = createWorkflow({
  id: "game-bot-workflow",
  description: "游戏试玩机器人工作流",
  inputSchema: z.object({
    message: z.string(),
    threadId: z.string(),
    chatId: z.string(),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
})
  .then(useAgentStep)
  .then(sendReplyStep)
  .commit();
