import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { messages, searchLog, watchlist } from "@/db/schema";
import { liveSessions } from "@/lib/browser";

export const dynamic = "force-dynamic";

export async function GET() {
  const [msg, searches, watched, verified] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(messages),
    db.select({ n: sql<number>`count(*)::int` }).from(searchLog),
    db.select({ n: sql<number>`count(*)::int` }).from(watchlist),
    db.select({ n: sql<number>`count(*)::int` }).from(watchlist).where(sql`status = 'verified'`),
  ]);
  return NextResponse.json({
    messages: msg[0]?.n ?? 0,
    searches: searches[0]?.n ?? 0,
    watched: watched[0]?.n ?? 0,
    verified: verified[0]?.n ?? 0,
    browsers: liveSessions(),
    at: new Date().toISOString(),
  });
}
