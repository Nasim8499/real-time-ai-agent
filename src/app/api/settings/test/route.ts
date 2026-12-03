import { NextResponse } from "next/server";
import { exaSearch, llm } from "@/lib/agent";
import { getSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { service } = (await req.json().catch(() => ({}))) as { service?: string };
  try {
    if (service === "exa") {
      if (!(await getSetting("EXA_API_KEY"))) return NextResponse.json({ ok: false, message: "No Exa key set" });
      const r = await exaSearch("latest AI news", 1);
      if (/^Exa error/.test(r)) return NextResponse.json({ ok: false, message: r });
      return NextResponse.json({ ok: true, message: "Exa works — got live results." });
    }
    if (service === "llm") {
      const out = await llm([{ role: "user", content: "Reply with the single word: ok" }]);
      return NextResponse.json({ ok: true, message: `LLM works — replied “${(out.content || "").slice(0, 30)}”.` });
    }
    return NextResponse.json({ ok: false, message: "Unknown service" }, { status: 400 });
  } catch (e) {
    const m = (e as Error).message;
    return NextResponse.json({ ok: false, message: m === "NO_LLM_KEY" ? "No LLM key set" : m });
  }
}
