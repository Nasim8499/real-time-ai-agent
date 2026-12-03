import { NextResponse } from "next/server";
import { sendInput, type InputEvent } from "@/lib/browser";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const ev = (await req.json().catch(() => null)) as InputEvent | null;
  if (!ev || typeof ev.type !== "string") return NextResponse.json({ error: "Bad event" }, { status: 400 });
  try {
    await sendInput(id, ev);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
