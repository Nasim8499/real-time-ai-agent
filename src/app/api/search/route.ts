import { NextResponse } from "next/server";
import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { agents, messages, searchLog, watchlist } from "@/db/schema";
import { PORTALS } from "@/lib/portals";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase();
  if (!q) return NextResponse.json({ agents: [], portals: [], applicants: [] });

  const [agentRows, applicantRows] = await Promise.all([
    db
      .select({
        id: agents.id,
        name: agents.name,
        role: agents.role,
        color: agents.color,
        lastMessage: sql<string | null>`(select content from ${messages} where ${messages.agentId} = ${agents.id} and ${messages.role} in ('user','assistant') order by ${messages.createdAt} desc limit 1)`,
      })
      .from(agents)
      .orderBy(desc(agents.updatedAt))
      .limit(50),
    db.select().from(watchlist).orderBy(desc(watchlist.createdAt)).limit(100),
  ]);

  const agentHits = agentRows
    .filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q) ||
        (a.lastMessage ?? "").toLowerCase().includes(q),
    )
    .slice(0, 6);

  const portalHits = PORTALS.filter(
    (p) =>
      p.country.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.authority.toLowerCase().includes(q) ||
      p.url.toLowerCase().includes(q),
  ).slice(0, 6);

  const applicantHits = applicantRows
    .filter(
      (a) =>
        a.applicant.toLowerCase().includes(q) ||
        a.country.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q),
    )
    .slice(0, 6);

  await db
    .insert(searchLog)
    .values({ query: q.slice(0, 120), hits: agentHits.length + portalHits.length + applicantHits.length })
    .catch(() => {});

  return NextResponse.json({ agents: agentHits, portals: portalHits, applicants: applicantHits });
}
