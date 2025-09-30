import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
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
