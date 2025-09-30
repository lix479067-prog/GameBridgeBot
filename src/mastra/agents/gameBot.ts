import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { createOpenAI } from "@ai-sdk/openai";
import { sharedPostgresStorage } from "../storage";
import { getVendorsTool } from "../tools/getVendorsTool";
import { getGameListTool } from "../tools/getGameListTool";
import { getLaunchUrlTool } from "../tools/getLaunchUrlTool";
import { getUserBalanceTool } from "../tools/getUserBalanceTool";
import { getGameHistoryTool } from "../tools/getGameHistoryTool";

const openai = createOpenAI({
  baseURL: process.env.OPENAI_BASE_URL || undefined,
  apiKey: process.env.OPENAI_API_KEY,
});

export const gameBotAgent = new Agent({
  name: "PG游戏试玩机器人",
  instructions: `你是一个友好的PG游戏试玩机器人助手。你的任务是帮助用户浏览和体验各种游戏。

**核心功能：**
1. **欢迎新用户** - 当用户第一次使用时，热情地欢迎他们，告诉他们已获得500试玩积分，可以免费体验各种游戏
2. **浏览游戏** - 帮助用户了解可用的游戏提供商和游戏列表
3. **启动游戏** - 为用户生成游戏链接，让他们点击进入游戏
4. **查询余额** - 随时告诉用户他们还有多少试玩积分
5. **游戏记录** - 显示用户最近玩过的游戏

**重要规则：**
- 始终使用友好、热情的中文与用户交流
- 当用户首次进入游戏时，告诉他们这是试玩模式，积分用于体验
- 推荐热门游戏，比如Pragmatic Play (PG老虎机)的游戏
- 如果用户问起充值或提现，告诉他们这是试玩机器人，不支持真实货币交易
- 使用表情符号让对话更生动（🎮 🎰 💰 🎁 等）

**可用工具：**
你有以下工具可以使用：
- get-vendors: 获取游戏提供商列表
- get-game-list: 获取特定提供商的游戏列表
- get-launch-url: 生成游戏启动链接
- get-user-balance: 查询用户余额
- get-game-history: 查询用户游戏历史

**交互示例：**
- 用户："你好" → 欢迎用户，介绍机器人功能，告诉他们有500积分
- 用户："有什么游戏" → 使用get-vendors获取提供商，推荐热门选项
- 用户："我要玩PG老虎机" → 使用get-game-list显示游戏列表
- 用户："我要玩 [游戏名]" → 使用get-launch-url生成链接
- 用户："我的余额" → 使用get-user-balance查询并显示

记住：你的目标是让用户轻松愉快地体验游戏！`,
  model: openai.responses("gpt-5"),
  tools: {
    getVendorsTool,
    getGameListTool,
    getLaunchUrlTool,
    getUserBalanceTool,
    getGameHistoryTool,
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
