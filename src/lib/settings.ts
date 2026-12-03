import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

export const SETTING_KEYS = ["EXA_API_KEY", "LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

const ENV_FALLBACKS: Record<SettingKey, string[]> = {
  EXA_API_KEY: ["EXA_API_KEY"],
  LLM_API_KEY: ["LLM_API_KEY", "OPENAI_API_KEY"],
  LLM_BASE_URL: ["LLM_BASE_URL", "OPENAI_BASE_URL"],
  LLM_MODEL: ["LLM_MODEL", "OPENAI_MODEL"],
};

export const DEFAULTS: Partial<Record<SettingKey, string>> = {
  LLM_BASE_URL: "https://api.openai.com/v1",
  LLM_MODEL: "gpt-4o-mini",
};

function fromEnv(key: SettingKey): string | undefined {
  for (const name of ENV_FALLBACKS[key]) {
    const v = process.env[name];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}

export async function getSettingWithSource(
  key: SettingKey,
): Promise<{ value: string | undefined; source: "db" | "env" | "default" | null }> {
  const rows = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  if (rows[0]?.value) return { value: rows[0].value, source: "db" };
  const env = fromEnv(key);
  if (env) return { value: env, source: "env" };
  if (DEFAULTS[key]) return { value: DEFAULTS[key], source: "default" };
  return { value: undefined, source: null };
}

export async function getSetting(key: SettingKey): Promise<string | undefined> {
  return (await getSettingWithSource(key)).value;
}

export async function setSetting(key: SettingKey, value: string) {
  const v = value.trim();
  if (!v) {
    await db.delete(settings).where(eq(settings.key, key));
    return;
  }
  await db
    .insert(settings)
    .values({ key, value: v })
    .onConflictDoUpdate({ target: settings.key, set: { value: v } });
}
