import { NextResponse } from "next/server";
import { getSession, goto } from "@/lib/browser";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

/** Open a live browser session for an arbitrary id (e.g. a watchlist row). */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { url?: string };
  try {
    await getSession(id);
    const snap = body.url ? await goto(id, body.url) : null;
    return NextResponse.json({ ok: true, snapshot: snap });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
