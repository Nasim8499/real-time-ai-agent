import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { agents, messages } from "@/db/schema";
import { getRunState, startRun } from "@/lib/agent";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const rows = await db.select().from(messages).where(eq(messages.agentId, id)).orderBy(asc(messages.createdAt));
  return NextResponse.json({ messages: rows, ...getRunState(id) });
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { content?: string };
  const content = body.content?.trim();
  if (!content) return NextResponse.json({ error: "Empty message" }, { status: 400 });
  const [agent] = await db.select().from(agents).where(eq(agents.id, id)).limit(1);
  if (!agent) return NextResponse.json({ error: "Agent not found" }, { status: 404 });
  if (getRunState(id).running) return NextResponse.json({ error: "Agent is busy. Stop it first." }, { status: 409 });

  const [row] = await db.insert(messages).values({ agentId: id, role: "user", content: content.slice(0, 8000) }).returning();
  await db.update(agents).set({ updatedAt: new Date() }).where(eq(agents.id, id));
  startRun(id);
  return NextResponse.json({ message: row });
}
