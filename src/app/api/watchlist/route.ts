import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { watchlist } from "@/db/schema";
import { findPortal } from "@/lib/portals";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db.select().from(watchlist).orderBy(desc(watchlist.createdAt));
  return NextResponse.json({ applicants: rows });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    applicant?: string;
    email?: string;
    countryCode?: string;
    mode?: string;
    portalUrl?: string;
  };
  const applicant = (body.applicant ?? "").trim();
  if (!applicant) return NextResponse.json({ error: "Applicant name is required" }, { status: 400 });
  const portal = findPortal(body.countryCode ?? "");
  if (!portal) return NextResponse.json({ error: "Unknown country" }, { status: 400 });
  const [row] = await db
    .insert(watchlist)
    .values({
      applicant: applicant.slice(0, 80),
      email: (body.email ?? "").trim().slice(0, 120),
      country: portal.country,
      countryCode: portal.code,
      portalUrl: (body.portalUrl ?? "").trim() || portal.url,
      mode: body.mode === "exa" ? "exa" : "browser_use",
    })
    .returning();
  return NextResponse.json({ applicant: row });
}
