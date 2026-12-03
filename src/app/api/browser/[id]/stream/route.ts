import { peekSession } from "@/lib/browser";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const session = peekSession(id);
  if (!session) {
    return new Response("event: closed\ndata: 1\n\n", { headers: HEADERS });
  }
  const enc = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let pending: string | null = session.lastFrame;
      let closed = false;
      const send = (s: string) => {
        if (!closed) controller.enqueue(enc.encode(s));
      };
      const sub = (f: string) => {
        pending = f;
      };
      session.subs.add(sub);

      const tick = setInterval(() => {
        if (session.closed) {
          send("event: closed\ndata: 1\n\n");
          cleanup();
          return;
        }
        if (pending) {
          send(`data: ${pending}\n\n`);
          pending = null;
        }
      }, 90);
      const beat = setInterval(() => send(": ping\n\n"), 15000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(tick);
        clearInterval(beat);
        session.subs.delete(sub);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, { headers: HEADERS });
}
