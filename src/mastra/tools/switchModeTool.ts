import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { switchUserMode } from "./userModeManager";

export const switchModeTool = createTool({
  id: "switch-mode-tool",
  description: `Switch between keyboard mode and AI mode. Use this when user wants to change interaction mode.`,
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    mode: z.enum(["keyboard", "ai"]).describe("Target mode: 'keyboard' for button menus, 'ai' for natural language conversation"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    const { telegramId, mode } = context;

    logger?.info("🔧 [SwitchModeTool] Starting execution", { telegramId, mode });

    try {
      await switchUserMode(telegramId, mode, logger);

      const modeLabel = mode === "keyboard" ? "按键菜单" : "AI对话";
      logger?.info("✅ [SwitchModeTool] Mode switched successfully");

      return {
        success: true,
        message: `已切换到${modeLabel}模式`,
      };
    } catch (error) {
      logger?.error("❌ [SwitchModeTool] Failed to switch mode", { error });
      return {
        success: false,
        message: "切换模式失败，请稍后再试",
      };
    }
  },
});
