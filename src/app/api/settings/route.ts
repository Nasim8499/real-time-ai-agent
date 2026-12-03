import { NextResponse } from "next/server";
import { getSettingWithSource, setSetting, SETTING_KEYS, type SettingKey } from "@/lib/settings";

export const dynamic = "force-dynamic";

const SECRET: SettingKey[] = ["EXA_API_KEY", "LLM_API_KEY"];

export async function GET() {
  const out: Record<string, { set: boolean; source: string | null; value?: string; hint?: string }> = {};
  for (const key of SETTING_KEYS) {
    const { value, source } = await getSettingWithSource(key);
    if (SECRET.includes(key)) {
      out[key] = { set: !!value, source, hint: value ? `••••${value.slice(-4)}` : undefined };
    } else {
      out[key] = { set: !!value, source, value };
    }
  }
  return NextResponse.json({ settings: out });
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, string>;
  for (const key of SETTING_KEYS) {
    if (typeof body[key] === "string") await setSetting(key, body[key]);
  }
  return NextResponse.json({ ok: true });
}
