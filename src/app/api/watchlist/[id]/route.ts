import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { watchlist } from "@/db/schema";
import { closeSession } from "@/lib/browser";
import { sessionKey as wlKey } from "@/lib/visaCheck";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as {
    fields?: Record<string, string>;
    approved?: boolean;
    mode?: string;
    portalUrl?: string;
  };
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (body.fields) patch.fields = body.fields;
  if (typeof body.approved === "boolean") patch.approved = body.approved;
  if (body.mode === "exa" || body.mode === "browser_use") patch.mode = body.mode;
  if (typeof body.portalUrl === "string" && body.portalUrl.trim()) patch.portalUrl = body.portalUrl.trim();
  const [row] = await db.update(watchlist).set(patch).where(eq(watchlist.id, id)).returning();
  if (!row) return NextResponse.json({ error: "Applicant not found" }, { status: 404 });
  return NextResponse.json({ applicant: row });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  await closeSession(wlKey(id));
  await db.delete(watchlist).where(eq(watchlist.id, id));
  return NextResponse.json({ ok: true });
}
