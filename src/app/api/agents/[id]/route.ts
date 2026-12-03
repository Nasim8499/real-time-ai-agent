import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { stopRun } from "@/lib/agent";
import { closeSession } from "@/lib/browser";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { name?: string; role?: string };
  const patch: Partial<typeof agents.$inferInsert> = {};
  if (body.name?.trim()) patch.name = body.name.trim().slice(0, 60);
  if (typeof body.role === "string") patch.role = body.role.slice(0, 1000);
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  await db.update(agents).set(patch).where(eq(agents.id, id));
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  stopRun(id);
  await closeSession(id);
  await db.delete(agents).where(eq(agents.id, id));
  return NextResponse.json({ ok: true });
}
