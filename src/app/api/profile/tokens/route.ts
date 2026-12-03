import { NextResponse } from "next/server";
import { createToken, listTokens, revokeToken } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function GET() {
  const tokens = await listTokens();
  return NextResponse.json({
    tokens: tokens.map((t) => ({ id: t.id, label: t.label, prefix: t.prefix, createdAt: t.createdAt, lastUsedAt: t.lastUsedAt })),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { label?: string };
  const { token, row } = await createToken(body.label ?? "AI agent");
  // the raw token is returned exactly once
  return NextResponse.json({ token, id: row.id, prefix: row.prefix, label: row.label });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  const row = await revokeToken(id);
  if (!row) return NextResponse.json({ error: "Token not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
