import { NextResponse } from "next/server";
import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { agents, messages } from "@/db/schema";
import { AGENT_COLORS, isRunning, seedIfEmpty } from "@/lib/agent";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
  await seedIfEmpty();
  const rows = await db
    .select({
      id: agents.id,
      name: agents.name,
      role: agents.role,
      color: agents.color,
      updatedAt: agents.updatedAt,
      lastMessage: sql<string | null>`(select content from ${messages} where ${messages.agentId} = ${agents.id} and ${messages.role} in ('user','assistant') order by ${messages.createdAt} desc limit 1)`,
      lastAt: sql<string | null>`(select created_at from ${messages} where ${messages.agentId} = ${agents.id} and ${messages.role} in ('user','assistant') order by ${messages.createdAt} desc limit 1)`,
    })
    .from(agents)
    .orderBy(desc(agents.updatedAt));
  return NextResponse.json({ agents: rows.map((r) => ({ ...r, running: isRunning(r.id) })) });
  } catch (e) {
    const err = e as Error;
    return NextResponse.json({ error: err?.message ?? "unknown", stack: err?.stack?.split("\n").slice(0, 6) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { name?: string; role?: string };
  const count = (await db.select({ id: agents.id }).from(agents)).length;
  const [row] = await db
    .insert(agents)
    .values({
      name: body.name?.trim().slice(0, 60) || "New agent",
      role: body.role?.trim().slice(0, 500) || "You are a capable general-purpose agent. Research, browse and get things done for the user.",
      color: AGENT_COLORS[count % AGENT_COLORS.length],
    })
    .returning();
  return NextResponse.json({ agent: { ...row, lastMessage: null, lastAt: null, running: false } });
}

