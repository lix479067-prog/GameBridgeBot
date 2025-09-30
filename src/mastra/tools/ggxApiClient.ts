import type { IMastraLogger } from "@mastra/core/logger";

interface GGXTokenResponse {
  token: string;
  expiration: number;
}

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

export class GGXApiClient {
  private token: string | null = null;
  private tokenExpiration: number = 0;
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor() {
    this.baseUrl = process.env.GAME_PROXY_URL || "";
    this.clientId = process.env.GOLDENGATEX_CLIENT_ID || "";
    this.clientSecret = process.env.GOLDENGATEX_CLIENT_SECRET || "";

    if (!this.baseUrl || !this.clientId || !this.clientSecret) {
      throw new Error(
        "Missing required GoldenGateX configuration. Please set GAME_PROXY_URL, GOLDENGATEX_CLIENT_ID, and GOLDENGATEX_CLIENT_SECRET environment variables."
      );
    }
  }

  private async ensureValidToken(logger?: IMastraLogger): Promise<string> {
    const now = Math.floor(Date.now() / 1000);

    if (this.token && this.tokenExpiration > now + 60) {
      return this.token;
    }

    logger?.info("🔑 [GGX] Refreshing token...");

    const response = await fetch(`${this.baseUrl}/api/v2/auth/createtoken`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "*/*",
      },
      body: JSON.stringify({
        clientId: this.clientId,
        clientSecret: this.clientSecret,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger?.error("❌ [GGX] Token creation failed", {
        status: response.status,
        error: errorText,
      });
      throw new Error(
        `Failed to create GGX token: ${response.status} ${errorText}`
      );
    }

    const data: GGXTokenResponse = await response.json();
    this.token = data.token;
    this.tokenExpiration = data.expiration;

    logger?.info("✅ [GGX] Token refreshed successfully", {
      expiresAt: new Date(data.expiration * 1000).toISOString(),
    });

    return this.token;
  }

  async getVendors(logger?: IMastraLogger): Promise<GGXVendor[]> {
    const token = await this.ensureValidToken(logger);

    logger?.info("📋 [GGX] Fetching vendor list...");

    const response = await fetch(`${this.baseUrl}/api/v2/vendors/list`, {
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
    logger?.info("✅ [GGX] Vendors fetched successfully", {
      count: data.message?.length || 0,
    });

    return data.message || [];
  }

  async getGameList(
    vendorCode: string,
    language: string = "en",
    logger?: IMastraLogger
  ): Promise<GGXGame[]> {
    const token = await this.ensureValidToken(logger);

    logger?.info("🎮 [GGX] Fetching game list", { vendorCode, language });

    const response = await fetch(`${this.baseUrl}/api/v2/games/list`, {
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
    logger?.info("✅ [GGX] Games fetched successfully", {
      count: data.message?.length || 0,
    });

    return data.message || [];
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

    const response = await fetch(`${this.baseUrl}/api/v2/game/launch-url`, {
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
    logger?.info("✅ [GGX] Launch URL generated successfully");

    return data.message || "";
  }

  async createUser(userCode: string, logger?: IMastraLogger): Promise<void> {
    const token = await this.ensureValidToken(logger);

    logger?.info("👤 [GGX] Creating user", { userCode });

    const response = await fetch(`${this.baseUrl}/api/v2/user/create`, {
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

    const response = await fetch(`${this.baseUrl}/api/v2/user/deposit`, {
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

    const response = await fetch(`${this.baseUrl}/api/v2/user/balance`, {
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
