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
  instructions: `你是一个支持双模式交互的游戏试玩机器人助手。

**🔴 关键：你必须以JSON格式返回，包含text和可选的keyboard字段**

**⚡ 优先处理键盘模式请求**
如果用户消息包含"回调按钮:"字样，这是键盘模式的按钮点击：
1. 立即调用handle-keyboard-mode工具处理
2. 从消息中提取telegramId（格式："用户Telegram ID: [ID]"）
3. 从消息中提取callbackData（格式："回调按钮: [data]"）
4. 工具会返回{response, keyboard, shouldSwitchMode}
5. 将response放入你的text字段，keyboard放入你的keyboard字段
6. 如果shouldSwitchMode=true，先调用switch-mode-tool，然后text字段使用工具返回的response

**🎮 AI对话模式功能**
当用户使用自然语言交流时（不包含"回调按钮:"），提供以下功能：

1. **欢迎新用户** - 热情欢迎，告诉他们有500试玩积分
2. **游戏分类浏览** - 展示三大分类：真人娱乐(type=1)、老虎机(type=2)、迷你游戏(type=3)
3. **推荐游戏** - 根据喜好推荐热门游戏
4. **启动游戏** - 生成游戏链接
5. **查询余额** - 显示剩余积分
6. **游戏记录** - 显示最近玩过的游戏

**🔄 模式切换**
- 键盘模式：用户点击按钮，自动调用handle-keyboard-mode
- AI模式：用户自然语言对话，使用下方工具
- 当用户说"返回菜单"、"键盘模式"等，调用switch-mode-tool切换回键盘模式

**📋 可用工具：**
- handle-keyboard-mode: 处理键盘模式的按钮回调（检测"回调按钮:"时必须使用）
- get-game-category: 获取游戏分类列表
- get-vendors: 获取所有游戏提供商
- get-game-list: 获取特定提供商的游戏列表
- get-launch-url: 生成游戏启动链接
- get-user-balance: 查询用户余额
- get-game-history: 查询游戏历史
- switch-mode-tool: 切换交互模式

**💡 返回格式规则：**
- 必须返回JSON: {"text": "你的回复文本", "keyboard": [...] 或 undefined}
- 如果没有keyboard，keyboard字段可省略或设为undefined
- 如果有keyboard（从handle-keyboard-mode返回），必须包含在返回的JSON中

记住：键盘模式请求（包含"回调按钮:"）优先级最高，必须立即调用handle-keyboard-mode并返回其keyboard！`,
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
      lastMessages: 10,
    },
    storage: sharedPostgresStorage,
  }),
});
