import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, profile } from "@/db/schema";
import { getSetting } from "@/lib/settings";

export type ProfileRow = typeof profile.$inferSelect;
export type TokenRow = typeof apiTokens.$inferSelect;

export const PLUGIN_CATALOG = [
  { id: "visa_watchlist", name: "Visa Watchlist", detail: "Re-check applicants against official portals and store the result." },
  { id: "live_browser", name: "Live browser", detail: "Real Chromium session per applicant, streamed into the workbench." },
  { id: "form_fill", name: "Form fill-up gate", detail: "Fill the portal form, then wait for your explicit approval before submit." },
  { id: "exa_research", name: "Exa research", detail: "Sourced web research alongside the browser run." },
  { id: "teach_task", name: "Teach a task", detail: "Record a browser task once, replay the steps with frames." },
  { id: "mcp_agent", name: "MCP agent access", detail: "Let an outside AI agent (Gemini, Claude, Cursor) drive the workbench." },
  { id: "github_sync", name: "GitHub real-time sync", detail: "Pull the latest commit of the repo and report it here." },
  { id: "notifications", name: "Status notifications", detail: "Ping you when an applicant changes stage." },
] as const;

export type PluginId = (typeof PLUGIN_CATALOG)[number]["id"];

export const DEFAULT_PLUGINS: Record<string, boolean> = {
  visa_watchlist: true,
  live_browser: true,
  form_fill: true,
  exa_research: true,
  teach_task: true,
  mcp_agent: true,
  github_sync: true,
  notifications: false,
};

let ensured = false;

/** Create the profile tables on first use, so a fresh database never blocks the app. */
export async function ensureProfileTables() {
  if (ensured) return;
  await db.execute(sql`
    create table if not exists profile (
      id text primary key default 'me',
      name text not null default 'Nasim',
      email text not null default '',
      handle text not null default 'nasim8499',
      timezone text not null default 'Asia/Dhaka',
      github_repo text not null default 'Nasim8499/real-time-ai-agent',
      github_branch text not null default 'main',
      github_token text not null default '',
      auto_sync boolean not null default true,
      plugins jsonb not null default '{}'::jsonb,
      connectors jsonb not null default '{}'::jsonb,
      last_sync_at timestamptz,
      last_sync_sha text not null default '',
      last_sync_message text not null default '',
      updated_at timestamptz not null default now()
    )`);
  await db.execute(sql`
    create table if not exists api_tokens (
      id uuid primary key default gen_random_uuid(),
      label text not null default 'AI agent',
      prefix text not null default '',
      hash text not null default '',
      created_at timestamptz not null default now(),
      last_used_at timestamptz,
      revoked_at timestamptz
    )`);
  ensured = true;
}

export async function getProfile(): Promise<ProfileRow> {
  await ensureProfileTables();
  const rows = await db.select().from(profile).where(eq(profile.id, "me")).limit(1);
  if (rows[0]) return rows[0];
  const [row] = await db
    .insert(profile)
    .values({
      id: "me",
      name: "Nasim",
      email: process.env.OWNER_EMAIL ?? "",
      handle: "nasim8499",
      githubRepo: "Nasim8499/real-time-ai-agent",
      githubBranch: "main",
      plugins: DEFAULT_PLUGINS,
    })
    .onConflictDoNothing()
    .returning();
  return row ?? (await db.select().from(profile).where(eq(profile.id, "me")).limit(1))[0];
}

export async function updateProfile(patch: Record<string, unknown>): Promise<ProfileRow> {
  await getProfile();
  const allowed = [
    "name",
    "email",
    "handle",
    "timezone",
    "githubRepo",
    "githubBranch",
    "githubToken",
    "autoSync",
    "plugins",
    "connectors",
  ] as const;
  const set: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of allowed) {
    if (patch[key] !== undefined) set[key] = patch[key];
  }
  const [row] = await db.update(profile).set(set).where(eq(profile.id, "me")).returning();
  return row;
}

/* ---------- personal access tokens ---------- */

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function listTokens(): Promise<TokenRow[]> {
  await ensureProfileTables();
  return db.select().from(apiTokens).where(isNull(apiTokens.revokedAt)).orderBy(desc(apiTokens.createdAt));
}

export async function createToken(label: string): Promise<{ token: string; row: TokenRow }> {
  await ensureProfileTables();
  const raw = `nsk_${randomBytes(20).toString("hex")}`;
  const [row] = await db
    .insert(apiTokens)
    .values({ label: label.slice(0, 60) || "AI agent", prefix: raw.slice(0, 12), hash: hashToken(raw) })
    .returning();
  return { token: raw, row };
}

export async function revokeToken(id: string) {
  const [row] = await db.update(apiTokens).set({ revokedAt: new Date() }).where(eq(apiTokens.id, id)).returning();
  return row ?? null;
}

export async function verifyToken(token: string): Promise<TokenRow | null> {
  if (!token) return null;
  await ensureProfileTables();
  const hash = hashToken(token);
  const rows = await db
    .select()
    .from(apiTokens)
    .where(and(eq(apiTokens.hash, hash), isNull(apiTokens.revokedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id));
  return row;
}

/* ---------- connectors ---------- */

export type ConnectorStatus = {
  id: string;
  name: string;
  detail: string;
  kind: "builtin" | "token" | "oauth" | "mcp";
  connected: boolean;
  note: string;
};

export async function connectorStatus(p: ProfileRow, origin: string): Promise<ConnectorStatus[]> {
  const [exa, llm] = await Promise.all([getSetting("EXA_API_KEY"), getSetting("LLM_API_KEY")]);
  const tokens = await listTokens();
  const gh = (p.githubToken || process.env.GITHUB_TOKEN || "").trim();
  return [
    {
      id: "github",
      name: "GitHub",
      detail: p.githubRepo || "Nasim8499/real-time-ai-agent",
      kind: "token",
      connected: Boolean(gh),
      note: gh ? `syncing ${p.githubBranch}` : "add a personal access token",
    },
    {
      id: "neon",
      name: "Neon Postgres",
      detail: "agent_workbench",
      kind: "token",
      connected: Boolean(process.env.DATABASE_URL),
      note: process.env.DATABASE_URL ? "live" : "missing DATABASE_URL",
    },
    {
      id: "vercel",
      name: "Vercel",
      detail: "real-time-ai-agent",
      kind: "token",
      connected: Boolean(process.env.VERCEL_TOKEN_2 || process.env.VERCEL_TOKEN),
      note: "deploy on push to main",
    },
    {
      id: "exa",
      name: "Exa",
      detail: "research + Exa mode",
      kind: "token",
      connected: Boolean(exa),
      note: exa ? "key saved" : "add EXA_API_KEY in Settings",
    },
    {
      id: "llm",
      name: "LLM",
      detail: "chat replies",
      kind: "token",
      connected: Boolean(llm),
      note: llm ? "key saved" : "add LLM_API_KEY in Settings",
    },
    {
      id: "browser",
      name: "Chromium",
      detail: "@sparticuz/chromium",
      kind: "builtin",
      connected: true,
      note: "serverless browser ready",
    },
    {
      id: "mcp",
      name: "MCP",
      detail: `${origin}/api/mcp`,
      kind: "mcp",
      connected: tokens.length > 0,
      note: tokens.length ? `${tokens.length} token${tokens.length > 1 ? "s" : ""} active` : "create a token",
    },
    {
      id: "gemini",
      name: "Gemini / external agent",
      detail: "onboard over MCP",
      kind: "mcp",
      connected: tokens.length > 0,
      note: tokens.length ? "ready to onboard" : "create a token",
    },
  ];
}

/* ---------- GitHub real-time sync ---------- */

export async function syncGitHub(p: ProfileRow): Promise<ProfileRow> {
  const token = (p.githubToken || process.env.GITHUB_TOKEN || "").trim();
  const repo = p.githubRepo.trim();
  const branch = p.githubBranch.trim() || "main";
  if (!repo) throw new Error("Set a GitHub repo first, like owner/name.");
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "nspace-workbench" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`https://api.github.com/repos/${repo}/commits/${branch}`, { headers, cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(`GitHub sync failed (${res.status}): ${body.message ?? "check repo and token"}`);
  }
  const data = (await res.json()) as { sha?: string; commit?: { message?: string } };
  const [row] = await db
    .update(profile)
    .set({
      lastSyncAt: new Date(),
      lastSyncSha: (data.sha ?? "").slice(0, 7),
      lastSyncMessage: (data.commit?.message ?? "").split("\n")[0].slice(0, 200),
      updatedAt: new Date(),
    })
    .where(eq(profile.id, "me"))
    .returning();
  return row;
}
