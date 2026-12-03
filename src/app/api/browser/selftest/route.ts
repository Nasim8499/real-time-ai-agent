import { NextResponse } from "next/server";
import { selftest } from "@/lib/browser";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const res = await selftest();
  return NextResponse.json(res, { status: res.ok ? 200 : 500 });
}
