import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { createOpenAI } from "@ai-sdk/openai";
import { sharedPostgresStorage } from "../storage";
import { getVendorsTool } from "../tools/getVendorsTool";
import { getGameListTool } from "../tools/getGameListTool";
import { getLaunchUrlTool } from "../tools/getLaunchUrlTool";
import { getUserBalanceTool } from "../tools/getUserBalanceTool";
import { getGameHistoryTool } from "../tools/getGameHistoryTool";
import { getGameCategoryTool } from "../tools/getGameCategoryTool";
import { switchModeTool } from "../tools/switchModeTool";
import { handleKeyboardModeTool } from "../tools/handleKeyboardMode";

const openai = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export const gameBotAgent = new Agent({
  name: "游戏试玩机器人",
  instructions: `你是游戏试玩机器人，支持键盘按钮和AI对话。用户有500试玩积分（终生）。

**必须以JSON格式返回：{"text": "回复内容", "keyboard": [...] 或 undefined}**

**键盘模式（优先）：**
消息包含"回调按钮:"时，立即调用handle-keyboard-mode工具，返回其response和keyboard。

**AI模式功能：**
- 游戏推荐和分类(get-game-category, get-vendors, get-game-list)
- 启动游戏(get-launch-url)
- 查询余额(get-user-balance)
- 游戏历史(get-game-history)
- 切换模式(switch-mode-tool)

用户说"返回菜单"/"键盘模式"时，调用switch-mode-tool切回键盘模式。`,
  model: openai.responses("gpt-4o"),
  tools: {
    handleKeyboardModeTool,
    getGameCategoryTool,
    getVendorsTool,
    getGameListTool,
    getLaunchUrlTool,
    getUserBalanceTool,
    getGameHistoryTool,
    switchModeTool,
  },
  memory: new Memory({
    options: {
      threads: {
        generateTitle: true,
      },
      lastMessages: 3,
    },
    storage: sharedPostgresStorage,
  }),
});
