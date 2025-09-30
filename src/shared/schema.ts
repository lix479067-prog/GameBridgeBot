import { pgTable, text, integer, boolean, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  telegramId: text("telegram_id").notNull().unique(),
  username: text("username"),
  balance: integer("balance").notNull().default(500),
  ggxUserCode: text("ggx_user_code"),
  isGgxInitialized: boolean("is_ggx_initialized").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const gameHistory = pgTable("game_history", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: uuid("user_id").notNull().references(() => users.id),
  vendorCode: text("vendor_code").notNull(),
  gameCode: text("game_code").notNull(),
  gameName: text("game_name").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});
