import { db } from "../../shared/db";
import { users } from "../../shared/schema";
import { eq } from "drizzle-orm";
import type { IMastraLogger } from "@mastra/core/logger";

export type InteractionMode = "keyboard" | "ai";

const ACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

export async function switchUserMode(
  telegramId: string,
  newMode: InteractionMode,
  logger?: IMastraLogger
): Promise<void> {
  logger?.info("🔄 [ModeManager] Switching user mode", {
    telegramId,
    newMode,
  });

  await db
    .update(users)
    .set({
      interactionMode: newMode,
      lastActivityAt: new Date(),
    })
    .where(eq(users.telegramId, telegramId));

  logger?.info("✅ [ModeManager] Mode switched successfully");
}

export async function updateUserActivity(
  telegramId: string,
  logger?: IMastraLogger
): Promise<void> {
  logger?.info("⏰ [ModeManager] Updating user activity", { telegramId });

  await db
    .update(users)
    .set({
      lastActivityAt: new Date(),
    })
    .where(eq(users.telegramId, telegramId));
}

export async function checkAndResetIfTimeout(
  telegramId: string,
  logger?: IMastraLogger
): Promise<{ shouldReset: boolean; currentMode: InteractionMode }> {
  logger?.info("🔍 [ModeManager] Checking activity timeout", { telegramId });

  const user = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, telegramId))
    .limit(1);

  if (!user || user.length === 0) {
    logger?.warn("⚠️ [ModeManager] User not found", { telegramId });
    return { shouldReset: false, currentMode: "keyboard" };
  }

  const userData = user[0];
  const now = new Date();
  const timeSinceActivity = now.getTime() - userData.lastActivityAt.getTime();
  const currentMode = (userData.interactionMode as InteractionMode) || "keyboard";

  logger?.info("📊 [ModeManager] Activity check", {
    timeSinceActivity: Math.floor(timeSinceActivity / 1000) + "s",
    currentMode,
  });

  if (timeSinceActivity > ACTIVITY_TIMEOUT_MS && currentMode === "ai") {
    logger?.info("⏰ [ModeManager] Timeout detected, resetting to keyboard mode");

    await db
      .update(users)
      .set({
        interactionMode: "keyboard",
        lastActivityAt: now,
      })
      .where(eq(users.telegramId, telegramId));

    return { shouldReset: true, currentMode: "keyboard" };
  }

  await updateUserActivity(telegramId, logger);

  return { shouldReset: false, currentMode };
}

export async function getUserMode(
  telegramId: string,
  logger?: IMastraLogger
): Promise<InteractionMode> {
  const user = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, telegramId))
    .limit(1);

  if (!user || user.length === 0) {
    return "keyboard";
  }

  return (user[0].interactionMode as InteractionMode) || "keyboard";
}
