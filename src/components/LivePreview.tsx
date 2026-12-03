"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const SCENIC =
  "bg-[linear-gradient(165deg,#4a86b8_0%,#7aa3c4_30%,#e29a7e_58%,#f0a43a_74%,#43703c_100%)]";

export default function LivePreview({ agentId, interactive }: { agentId: string; interactive: boolean }) {
  const imgRef = useRef<HTMLImageElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"connecting" | "live" | "closed">("connecting");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const post = useCallback(
    (ev: object) => {
      queue.current = queue.current.then(() =>
        fetch(`/api/browser/${agentId}/input`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(ev),
        }).catch(() => {}),
      );
    },
    [agentId],
  );

  // live frames
  useEffect(() => {
    const es = new EventSource(`/api/browser/${agentId}/stream`);
    es.onmessage = (e) => {
      if (imgRef.current) imgRef.current.src = "data:image/jpeg;base64," + e.data;
      setState("live");
    };
    es.addEventListener("closed", () => {
      es.close();
      setState("closed");
    });
    return () => es.close();
  }, [agentId]);

  // wheel scrolling while in control
  useEffect(() => {
    const el = boxRef.current;
    if (!interactive || !el) return;
    let acc = 0;
    let t: number | undefined;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      acc += e.deltaY;
      if (t === undefined) {
        t = window.setTimeout(() => {
          post({ type: "scroll", dy: acc });
          acc = 0;
          t = undefined;
        }, 60);
      }
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, [interactive, post]);

  const coords = (clientX: number, clientY: number) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height };
  };

  return (
    <div>
      <div
        ref={boxRef}
        tabIndex={interactive ? 0 : -1}
        onClick={(e) => {
          if (!interactive) return;
          boxRef.current?.focus();
          post({ type: "click", ...coords(e.clientX, e.clientY) });
        }}
        onKeyDown={(e) => {
          if (!interactive) return;
          if ((e.target as HTMLElement).tagName === "INPUT") return;
          e.preventDefault();
          if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) post({ type: "type", text: e.key });
          else post({ type: "key", key: e.key });
        }}
        onPaste={(e) => {
          if (!interactive) return;
          const t = e.clipboardData.getData("text");
          if (t) post({ type: "type", text: t });
        }}
        className={`relative aspect-[8/5] w-full overflow-hidden rounded-2xl outline-none ${SCENIC} ${
          interactive ? "cursor-pointer ring-2 ring-black/80 focus:ring-4" : ""
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          alt="Live browser"
          draggable={false}
          className="absolute inset-0 h-full w-full select-none object-fill"
          style={{ display: state === "live" ? "block" : "none" }}
        />
        {state !== "live" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="rounded-2xl bg-white/95 px-5 py-4 text-center text-sm text-neutral-600 shadow-lg">
              {state === "connecting" ? "Connecting to live browser…" : "Browser session ended"}
            </div>
          </div>
        )}
        {state === "live" && (
          <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> LIVE
          </span>
        )}
      </div>

      {interactive && state !== "closed" && (
        <div className="mt-3 space-y-2">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!url.trim()) return;
              post({ type: "navigate", url });
              setUrl("");
            }}
          >
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Go to URL…"
              inputMode="url"
              className="min-w-0 flex-1 rounded-full border border-black/10 bg-white px-4 py-2 text-sm outline-none focus:border-black/40"
            />
            <button className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">
              Go
            </button>
          </form>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text) return;
              post({ type: "type", text });
              setText("");
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type into the focused field…"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-full border border-black/10 bg-white px-4 py-2 text-sm outline-none focus:border-black/40"
            />
            <button className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">
              Type
            </button>
            <button
              type="button"
              onClick={() => post({ type: "key", key: "Tab" })}
              className="hidden rounded-full border border-black/10 bg-white px-3 py-2 text-sm hover:bg-neutral-50 sm:block"
            >
              Tab
            </button>
            <button
              type="button"
              onClick={() => post({ type: "key", key: "Enter" })}
              className="rounded-full border border-black/10 bg-white px-3 py-2 text-sm hover:bg-neutral-50"
            >
              Enter
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
