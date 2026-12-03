import { NextResponse } from "next/server";
import { resumeRun, stopRun } from "@/lib/agent";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action === "resume") return NextResponse.json({ ok: resumeRun(id) });
  if (body.action === "stop") {
    stopRun(id);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
