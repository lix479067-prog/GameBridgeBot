import { drizzle } from "drizzle-orm/node-postgres";
import { eq, and } from "drizzle-orm";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool, { schema });

export async function getOrCreateUser(telegramId: string, username?: string) {
  const existingUser = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.telegramId, telegramId))
    .limit(1);

  if (existingUser.length > 0) {
    return existingUser[0];
  }

  const newUser = await db
    .insert(schema.users)
    .values({
      telegramId,
      username,
      balance: 500,
      isGgxInitialized: false,
    })
    .returning();

  return newUser[0];
}

export async function updateUserBalance(
  telegramId: string,
  newBalance: number
) {
  const updated = await db
    .update(schema.users)
    .set({
      balance: newBalance,
      updatedAt: new Date(),
    })
    .where(eq(schema.users.telegramId, telegramId))
    .returning();

  return updated[0];
}

export async function markUserGgxInitialized(
  telegramId: string,
  ggxUserCode: string
) {
  const updated = await db
    .update(schema.users)
    .set({
      isGgxInitialized: true,
      ggxUserCode,
      balance: 0,
      updatedAt: new Date(),
    })
    .where(eq(schema.users.telegramId, telegramId))
    .returning();

  return updated[0];
}

/**
 * 原子性地尝试初始化GGX账户（防止竞态条件）
 * 只更新isGgxInitialized=false的记录
 * @returns true if successfully initialized (this call won the race), false if already initialized
 */
export async function tryInitializeGgxAccount(
  telegramId: string,
  ggxUserCode: string
): Promise<boolean> {
  const updated = await db
    .update(schema.users)
    .set({
      isGgxInitialized: true,
      ggxUserCode,
      balance: 0,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.users.telegramId, telegramId),
        eq(schema.users.isGgxInitialized, false)
      )
    )
    .returning();

  return updated.length > 0;
}

export async function addGameHistory(
  userId: string,
  vendorCode: string,
  gameCode: string,
  gameName: string
) {
  const history = await db
    .insert(schema.gameHistory)
    .values({
      userId,
      vendorCode,
      gameCode,
      gameName,
    })
    .returning();

  return history[0];
}

export async function getUserGameHistory(telegramId: string) {
  const user = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.telegramId, telegramId))
    .limit(1);

  if (!user[0]) {
    return [];
  }

  const history = await db
    .select()
    .from(schema.gameHistory)
    .where(eq(schema.gameHistory.userId, user[0].id))
    .orderBy(schema.gameHistory.createdAt)
    .limit(10);

  return history;
}
