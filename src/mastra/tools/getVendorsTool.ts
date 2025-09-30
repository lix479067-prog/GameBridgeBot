import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { ggxClient } from "./ggxApiClient";

export const getVendorsTool = createTool({
  id: "get-vendors",
  description: `获取所有可用的游戏提供商列表。帮助用户了解有哪些游戏类型可以选择，例如老虎机、真人娱乐场、迷你游戏等。`,
  inputSchema: z.object({}),
  outputSchema: z.object({
    vendors: z.array(
      z.object({
        vendorCode: z.string(),
        name: z.string(),
        type: z.number(),
      })
    ),
    count: z.number(),
  }),
  execute: async ({ mastra }) => {
    const logger = mastra?.getLogger();

    logger?.info("🔧 [GetVendors] 开始获取游戏提供商列表");

    try {
      const vendors = await ggxClient.getVendors(logger);

      const simplifiedVendors = vendors.map((vendor) => ({
        vendorCode: vendor.vendorCode,
        name: vendor.name,
        type: vendor.type,
      }));

      logger?.info("✅ [GetVendors] 提供商列表获取成功", {
        count: simplifiedVendors.length,
      });

      return {
        vendors: simplifiedVendors,
        count: simplifiedVendors.length,
      };
    } catch (error) {
      logger?.error("❌ [GetVendors] 获取提供商列表失败", { error });
      throw error;
    }
  },
});
