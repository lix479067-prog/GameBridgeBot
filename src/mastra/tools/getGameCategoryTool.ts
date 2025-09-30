import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { ggxClient } from "./ggxApiClient";

export const getGameCategoryTool = createTool({
  id: "get-game-category",
  description: `获取游戏分类列表。帮助用户了解有哪些游戏类型可以玩。
  
  游戏分类：
  - 真人娱乐（type=1）：真人荷官游戏，如百家乐、轮盘等
  - 老虎机（type=2）：各种主题的老虎机游戏
  - 迷你游戏（type=3）：快速小游戏
  
  用户可以先选择分类，再查看该分类下的具体游戏。`,
  inputSchema: z.object({
    categoryType: z
      .number()
      .optional()
      .describe(
        "可选：筛选特定类型的分类。1=真人娱乐，2=老虎机，3=迷你游戏。不提供则返回所有分类"
      ),
  }),
  outputSchema: z.object({
    categories: z.array(
      z.object({
        type: z.number(),
        typeName: z.string(),
        vendors: z.array(
          z.object({
            vendorCode: z.string(),
            name: z.string(),
          })
        ),
      })
    ),
    totalVendors: z.number(),
    message: z.string(),
  }),
  execute: async ({ context: { categoryType }, mastra }) => {
    const logger = mastra?.getLogger();

    logger?.info("🎯 [GetGameCategory] 获取游戏分类", { categoryType });

    try {
      const vendors = await ggxClient.getVendors(logger);

      // 定义分类名称映射
      const typeNames: Record<number, string> = {
        1: "真人娱乐",
        2: "老虎机",
        3: "迷你游戏",
      };

      // 按类型分组（将字符串type转换为数字）
      const categoriesMap = new Map<
        number,
        { vendorCode: string; name: string }[]
      >();

      vendors.forEach((vendor) => {
        const type = Number(vendor.type);
        if (!categoriesMap.has(type)) {
          categoriesMap.set(type, []);
        }
        categoriesMap.get(type)?.push({
          vendorCode: vendor.vendorCode,
          name: vendor.name,
        });
      });

      // 转换为数组格式
      let categories = Array.from(categoriesMap.entries())
        .map(([type, vendors]) => ({
          type,
          typeName: typeNames[type] || `类型${type}`,
          vendors: vendors.sort((a, b) => a.name.localeCompare(b.name)),
        }))
        .sort((a, b) => a.type - b.type);

      // 如果指定了分类类型，则过滤
      if (categoryType !== undefined) {
        categories = categories.filter((cat) => cat.type === categoryType);
      }

      const totalVendors = categories.reduce(
        (sum, cat) => sum + cat.vendors.length,
        0
      );

      logger?.info("✅ [GetGameCategory] 分类获取成功", {
        categoriesCount: categories.length,
        totalVendors,
      });

      // 构建友好的消息
      let message = "🎮 可用游戏分类：\n\n";
      categories.forEach((cat) => {
        const emoji = cat.type === 1 ? "👤" : cat.type === 2 ? "🎰" : "🎮";
        message += `${emoji} ${cat.typeName} (${cat.vendors.length}个供应商)\n`;
        cat.vendors.forEach((vendor) => {
          message += `  • ${vendor.name}\n`;
        });
        message += "\n";
      });

      return {
        categories,
        totalVendors,
        message: message.trim(),
      };
    } catch (error) {
      logger?.error("❌ [GetGameCategory] 分类获取失败", { error });
      throw error;
    }
  },
});
