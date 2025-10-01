import type { IMastraLogger } from "@mastra/core/logger";
import { getOrRefreshToken } from "./tokenManager";

interface GGXGame {
  provider: string;
  vendorCode: string;
  gameId: string;
  gameCode: string;
  gameName: string;
  slug: string;
  thumbnail: string;
  isNew: boolean;
  underMaintenance: boolean;
}

interface GGXVendor {
  vendorCode: string;
  type: number;
  name: string;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

export class GGXApiClient {
  private readonly baseUrl: string;
  private vendorsCache: CacheEntry<GGXVendor[]> | null = null;
  private gamesCache: Map<string, CacheEntry<GGXGame[]>> = new Map();
  
  private readonly VENDORS_CACHE_TTL = 10 * 60 * 1000; // 10分钟
  private readonly GAMES_CACHE_TTL = 7 * 60 * 1000; // 7分钟

  constructor() {
    this.baseUrl = process.env.GAME_PROXY_URL || "";

    if (!this.baseUrl) {
      throw new Error(
        "Missing required GoldenGateX configuration. Please set GAME_PROXY_URL environment variable."
      );
    }
  }

  private async ensureValidToken(logger?: IMastraLogger): Promise<string> {
    return await getOrRefreshToken(logger);
  }

  async getVendors(logger?: IMastraLogger): Promise<GGXVendor[]> {
    const now = Date.now();
    
    // 检查缓存是否有效
    if (this.vendorsCache && this.vendorsCache.expiresAt > now) {
      logger?.debug("📋 [GGX] Using cached vendors");
      return this.vendorsCache.data;
    }

    const token = await this.ensureValidToken(logger);

    logger?.info("📋 [GGX] Fetching vendor list from API");

    const response = await fetch(`${this.baseUrl}/vendors/list`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger?.error("❌ [GGX] Failed to fetch vendors", {
        status: response.status,
        error: errorText,
      });
      throw new Error(
        `Failed to fetch vendors: ${response.status} ${errorText}`
      );
    }

    const data = await response.json();
    const vendors = data.message || [];
    
    // 缓存结果
    this.vendorsCache = {
      data: vendors,
      expiresAt: now + this.VENDORS_CACHE_TTL,
    };
    
    logger?.info("✅ [GGX] Vendors fetched and cached", {
      count: vendors.length,
    });

    return vendors;
  }

  async getGameList(
    vendorCode: string,
    language: string = "en",
    logger?: IMastraLogger
  ): Promise<GGXGame[]> {
    const now = Date.now();
    const cacheKey = `${vendorCode}-${language}`;
    
    // 检查缓存是否有效
    const cached = this.gamesCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      logger?.debug("🎮 [GGX] Using cached game list", { vendorCode });
      return cached.data;
    }

    const token = await this.ensureValidToken(logger);

    logger?.info("🎮 [GGX] Fetching game list from API", { vendorCode });

    const response = await fetch(`${this.baseUrl}/games/list`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        vendorCode,
        language,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger?.error("❌ [GGX] Failed to fetch games", {
        status: response.status,
        error: errorText,
      });
      throw new Error(`Failed to fetch games: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    const games = data.message || [];
    
    // 缓存结果
    this.gamesCache.set(cacheKey, {
      data: games,
      expiresAt: now + this.GAMES_CACHE_TTL,
    });
    
    logger?.info("✅ [GGX] Games fetched and cached", {
      vendorCode,
      count: games.length,
    });

    return games;
  }

  async getLaunchUrl(
    vendorCode: string,
    gameCode: string,
    userCode: string,
    language: string = "en",
    logger?: IMastraLogger
  ): Promise<string> {
    const token = await this.ensureValidToken(logger);

    logger?.info("🚀 [GGX] Generating launch URL", {
      vendorCode,
      gameCode,
      userCode,
    });

    const response = await fetch(`${this.baseUrl}/game/launch-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        vendorCode,
        gameCode,
        userCode,
        language,
        lobbyUrl: "",
        theme: 1,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger?.error("❌ [GGX] Failed to generate launch URL", {
        status: response.status,
        error: errorText,
      });
      throw new Error(
        `Failed to generate launch URL: ${response.status} ${errorText}`
      );
    }

    const data = await response.json();
    logger?.info("✅ [GGX] Launch URL generated");

    return data.message || "";
  }

  async createUser(userCode: string, logger?: IMastraLogger): Promise<void> {
    const token = await this.ensureValidToken(logger);

    logger?.info("👤 [GGX] Creating user", { userCode });

    const response = await fetch(`${this.baseUrl}/user/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ userCode }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger?.error("❌ [GGX] Failed to create user", {
        status: response.status,
        error: errorText,
      });
      throw new Error(
        `Failed to create user: ${response.status} ${errorText}`
      );
    }

    logger?.info("✅ [GGX] User created successfully");
  }

  async deposit(
    userCode: string,
    amount: number,
    logger?: IMastraLogger
  ): Promise<number> {
    const token = await this.ensureValidToken(logger);

    logger?.info("💰 [GGX] Depositing", { userCode, amount });

    const response = await fetch(`${this.baseUrl}/user/deposit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        userCode,
        balance: amount,
        orderNo: `deposit_${Date.now()}`,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger?.error("❌ [GGX] Failed to deposit", {
        status: response.status,
        error: errorText,
      });
      throw new Error(`Failed to deposit: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    logger?.info("✅ [GGX] Deposit successful", {
      newBalance: data.message,
    });

    return data.message || 0;
  }

  async getBalance(userCode: string, logger?: IMastraLogger): Promise<number> {
    const token = await this.ensureValidToken(logger);

    logger?.info("💵 [GGX] Fetching balance", { userCode });

    const response = await fetch(`${this.baseUrl}/user/balance`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ userCode }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger?.error("❌ [GGX] Failed to fetch balance", {
        status: response.status,
        error: errorText,
      });
      throw new Error(
        `Failed to fetch balance: ${response.status} ${errorText}`
      );
    }

    const data = await response.json();
    logger?.info("✅ [GGX] Balance fetched successfully", {
      balance: data.message,
    });

    return data.message || 0;
  }
}

export const ggxClient = new GGXApiClient();
