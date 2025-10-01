import { db } from "../../shared/db";
import { apiTokens } from "../../shared/schema";
import { gte, gt, lt, desc } from "drizzle-orm";
import type { IMastraLogger } from "@mastra/core/logger";

const PROXY_URL = process.env.GAME_PROXY_URL;
const CLIENT_ID = process.env.GOLDENGATEX_CLIENT_ID;
const CLIENT_SECRET = process.env.GOLDENGATEX_CLIENT_SECRET;

let tokenCreationLock: Promise<string> | null = null;

async function createNewTokenInternal(logger?: IMastraLogger): Promise<string> {
  logger?.info("🔑 [TokenManager] Creating new GGX token (internal)");

  if (!PROXY_URL || !CLIENT_ID || !CLIENT_SECRET) {
    const missing = [];
    if (!PROXY_URL) missing.push("GAME_PROXY_URL");
    if (!CLIENT_ID) missing.push("GOLDENGATEX_CLIENT_ID");
    if (!CLIENT_SECRET) missing.push("GOLDENGATEX_CLIENT_SECRET");
    logger?.error("❌ [TokenManager] Missing configuration", { missing });
    throw new Error(`Missing required configuration: ${missing.join(", ")}`);
  }

  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

  const recentTokens = await db
    .select()
    .from(apiTokens)
    .where(gte(apiTokens.createdAt, oneHourAgo))
    .orderBy(desc(apiTokens.createdAt));

  if (recentTokens.length >= 2) {
    logger?.warn("⚠️ [TokenManager] Double-check: Token limit already reached");
    const mostRecent = recentTokens[0];
    if (mostRecent.expiresAt > now) {
      return mostRecent.token;
    }
    throw new Error("GGX token limit reached (2 per hour). Please try again later.");
  }

  const response = await fetch(`${PROXY_URL}/auth/createtoken`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    logger?.error("❌ [TokenManager] Failed to create token", { error });
    throw new Error(`Failed to create GGX token: ${error}`);
  }

  const data = await response.json();
  
  const expiresAt = data.expiration 
    ? new Date(data.expiration * 1000)
    : new Date(Date.now() + 55 * 60 * 1000);
  
  await db.insert(apiTokens).values({
    token: data.token,
    expiresAt: expiresAt,
  });

  logger?.info("✅ [TokenManager] New token created", {
    expiresAt: expiresAt.toISOString(),
  });

  return data.token;
}

async function createNewToken(logger?: IMastraLogger): Promise<string> {
  if (tokenCreationLock) {
    logger?.info("🔒 [TokenManager] Another token creation in progress, waiting...");
    try {
      return await tokenCreationLock;
    } catch (error) {
      logger?.warn("⚠️ [TokenManager] Previous token creation failed, will retry");
    }
  }

  logger?.info("🔑 [TokenManager] Acquiring lock for token creation");
  tokenCreationLock = createNewTokenInternal(logger);
  
  try {
    const token = await tokenCreationLock;
    return token;
  } finally {
    tokenCreationLock = null;
    logger?.info("🔓 [TokenManager] Released token creation lock");
  }
}

export async function getOrRefreshToken(logger?: IMastraLogger): Promise<string> {
  logger?.info("🔍 [TokenManager] Getting or refreshing token");

  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

  await db
    .delete(apiTokens)
    .where(lt(apiTokens.createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)));

  const cachedToken = await db
    .select()
    .from(apiTokens)
    .where(gt(apiTokens.expiresAt, now))
    .orderBy(desc(apiTokens.createdAt))
    .limit(1);

  if (cachedToken.length > 0) {
    const token = cachedToken[0];
    const timeUntilExpiry = token.expiresAt.getTime() - now.getTime();
    const minutesUntilExpiry = Math.floor(timeUntilExpiry / (60 * 1000));

    logger?.info("📦 [TokenManager] Found cached token", {
      minutesUntilExpiry,
    });

    if (timeUntilExpiry < 5 * 60 * 1000) {
      logger?.info("⏰ [TokenManager] Token expiring soon, checking quota before refresh...");
      
      const recentTokens = await db
        .select()
        .from(apiTokens)
        .where(gte(apiTokens.createdAt, oneHourAgo))
        .orderBy(desc(apiTokens.createdAt));

      if (recentTokens.length >= 2) {
        logger?.warn("⚠️ [TokenManager] Token limit reached (2 per hour), cannot refresh yet, using expiring token");
        return token.token;
      }
      
      logger?.info("🔄 [TokenManager] Quota available, refreshing token");
      return await createNewToken(logger);
    }

    logger?.info("✅ [TokenManager] Using cached token");
    return token.token;
  }

  const recentTokens = await db
    .select()
    .from(apiTokens)
    .where(gte(apiTokens.createdAt, oneHourAgo))
    .orderBy(desc(apiTokens.createdAt));

  if (recentTokens.length >= 2) {
    const mostRecent = recentTokens[0];
    
    if (mostRecent.expiresAt > now) {
      logger?.warn("⚠️ [TokenManager] Token limit reached (2 per hour), using most recent valid token");
      return mostRecent.token;
    }
    
    logger?.error("❌ [TokenManager] Token limit reached and all tokens expired, waiting...");
    throw new Error("GGX token limit reached (2 per hour). Please try again later.");
  }

  logger?.info("🆕 [TokenManager] No valid cached token, creating new one");
  return await createNewToken(logger);
}
