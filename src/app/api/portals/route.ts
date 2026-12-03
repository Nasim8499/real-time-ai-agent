import { NextResponse } from "next/server";
import { PORTALS } from "@/lib/portals";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ portals: PORTALS });
}
