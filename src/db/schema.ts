import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const agents = pgTable("agents", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  color: text("color").notNull().default("#5bbfa8"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  // user | assistant | system | tool | computer
  role: text("role").notNull(),
  content: text("content").notNull().default(""),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Visa Watchlist: applicants we re-check against official portals. */
export const watchlist = pgTable("watchlist", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicant: text("applicant").notNull(),
  email: text("email").notNull().default(""),
  country: text("country").notNull(),
  countryCode: text("country_code").notNull(),
  portalUrl: text("portal_url").notNull().default(""),
  // browser_use | exa
  mode: text("mode").notNull().default("browser_use"),
  // pending | checking | verified | action | error
  status: text("status").notNull().default("pending"),
  approved: boolean("approved").notNull().default(false),
  fields: jsonb("fields").$type<Record<string, string>>().notNull().default({}),
  result: jsonb("result").$type<Record<string, unknown>>().notNull().default({}),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Every quick-jump search, so the dashboard can show live search volume. */
export const searchLog = pgTable("search_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  query: text("query").notNull(),
  hits: integer("hits").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Single-row personal profile: identity, GitHub sync, plugins and connectors. */
export const profile = pgTable("profile", {
  id: text("id").primaryKey().default("me"),
  name: text("name").notNull().default("Nasim"),
  email: text("email").notNull().default(""),
  handle: text("handle").notNull().default("nasim8499"),
  timezone: text("timezone").notNull().default("Asia/Dhaka"),
  githubRepo: text("github_repo").notNull().default("Nasim8499/real-time-ai-agent"),
  githubBranch: text("github_branch").notNull().default("main"),
  githubToken: text("github_token").notNull().default(""),
  autoSync: boolean("auto_sync").notNull().default(true),
  plugins: jsonb("plugins").$type<Record<string, boolean>>().notNull().default({}),
  connectors: jsonb("connectors").$type<Record<string, string>>().notNull().default({}),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastSyncSha: text("last_sync_sha").notNull().default(""),
  lastSyncMessage: text("last_sync_message").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Personal access tokens that let an outside AI agent (Gemini, Claude, Cursor) drive this workbench over MCP. */
export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  label: text("label").notNull().default("AI agent"),
  prefix: text("prefix").notNull().default(""),
  hash: text("hash").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});
