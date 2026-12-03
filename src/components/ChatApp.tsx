"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import LivePreview, { SCENIC } from "./LivePreview";
import Profile from "./Profile";
import SettingsModal from "./SettingsModal";
import Workbench from "./Workbench";

type Agent = {
  id: string;
  name: string;
  role: string;
  color: string;
  lastMessage: string | null;
  lastAt: string | null;
  updatedAt: string;
  running: boolean;
};
type Msg = {
  id: string;
  role: "user" | "assistant" | "system" | "tool" | "computer";
  content: string;
  meta: Record<string, unknown>;
  createdAt: string;
};

/* ---------- small bits ---------- */

const ICONS: Record<string, string> = {
  search: "M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z",
  plus: "M12 5v14M5 12h14",
  mic: "M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3zM19 11a7 7 0 01-14 0M12 18v3",
  send: "M12 19V5M5 12l7-7 7 7",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  menu: "M4 6h16M4 12h16M4 18h16",
  compose: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z",
};

function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={ICONS[name]} />
    </svg>
  );
}

function Avatar({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="shrink-0">
      <circle cx="24" cy="24" r="23" fill={color} />
      <ellipse cx="22" cy="17" rx="2.4" ry="5" fill="#fff" opacity=".92" transform="rotate(-18 22 17)" />
      <ellipse cx="31" cy="19" rx="2.2" ry="4.2" fill="#fff" opacity=".92" transform="rotate(-18 31 19)" />
    </svg>
  );
}

function fmt(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date(now.getTime() - 864e5).toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function Rich({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+|\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (/^https?:\/\//.test(p))
          return (
            <a key={i} href={p} target="_blank" rel="noreferrer" className="break-all underline underline-offset-2">
              {p}
            </a>
          );
        if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>;
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity=".25" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/* ---------- computer card ---------- */

function ComputerCard({
  msg,
  agentId,
  takeOver,
  setTakeOver,
  onDone,
}: {
  msg: Msg;
  agentId: string;
  takeOver: boolean;
  setTakeOver: (v: boolean) => void;
  onDone: () => void;
}) {
  const status = (msg.meta.status as string) || "working";
  const shot = msg.meta.shot as string | undefined;
  const badge =
    status === "action_needed" ? (
      <span className="flex items-center gap-1.5 rounded-full bg-[#f3e2c6] px-3 py-1 text-sm font-medium text-[#b0701a]">
        <Spinner className="h-3.5 w-3.5" /> Action needed
      </span>
    ) : status === "working" ? (
      <span className="flex items-center gap-1.5 rounded-full bg-[#dfece5] px-3 py-1 text-sm font-medium text-[#2d7a56]">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#2d7a56]" /> Working
      </span>
    ) : (
      <span className="rounded-full bg-black/5 px-3 py-1 text-sm font-medium text-neutral-500">Done</span>
    );

  return (
    <div className="w-full max-w-[860px] rounded-[28px] bg-[#f4f4f2] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Computer</h3>
        {badge}
      </div>
      <p className="mb-4 mt-1 text-[17px] leading-snug sm:text-lg">{msg.content}</p>

      {status === "done" ? (
        <div className={`relative aspect-[8/5] w-full overflow-hidden rounded-2xl ${SCENIC}`}>
          {shot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`data:image/jpeg;base64,${shot}`} alt="Final browser view" className="h-full w-full object-fill" />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-white/90">Session finished</div>
          )}
        </div>
      ) : (
        <LivePreview agentId={agentId} interactive={takeOver && status === "action_needed"} />
      )}

      {status === "action_needed" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => setTakeOver(!takeOver)}
            className="rounded-full bg-black px-5 py-2.5 text-[15px] font-medium text-white hover:bg-neutral-800"
          >
            {takeOver ? "Release control" : "Take over"}
          </button>
          <button
            onClick={onDone}
            className="rounded-full border border-black/10 bg-white px-5 py-2.5 text-[15px] font-medium hover:bg-neutral-50"
          >
            I’m done
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- main ---------- */

const SUGGESTIONS = [
  "Find 5 fast-growing AI startups hiring SDRs and summarize each",
  "Open news.ycombinator.com and tell me the top 5 stories",
  "Sign in to my Salesforce so you can see the accounts I own",
];

type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
};

export default function ChatApp() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [running, setRunning] = useState(false);
  const [search, setSearch] = useState("");
  const [input, setInput] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [settings, setSettings] = useState(false);
  const [takeOver, setTakeOver] = useState<string | null>(null);
  const [plus, setPlus] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const activeRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<SpeechRec | null>(null);

  const active = agents.find((a) => a.id === activeId) ?? null;

  const [view, setView] = useState<"agents" | "workbench" | "profile">("agents");
  const [drag, setDrag] = useState<number | null>(null);
  const [ownerName, setOwnerName] = useState("");
  const touch = useRef<{ x: number; y: number; active: boolean; mode: "open" | "close" | null }>({ x: 0, y: 0, active: false, mode: null });
  const [jump, setJump] = useState<{
    agents: { id: string; name: string; color: string }[];
    portals: { code: string; country: string; authority: string; url: string }[];
    applicants: { id: string; applicant: string; country: string; status: string }[];
  }>({ agents: [], portals: [], applicants: [] });

  // real-time quick jump: agents, official portals, watchlist applicants
  useEffect(() => {
    const q = search.trim();
    if (!q) {
      setJump({ agents: [], portals: [], applicants: [] });
      return;
    }
    let dead = false;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`).then((x) => x.json());
        if (!dead) setJump({ agents: r.agents ?? [], portals: r.portals ?? [], applicants: r.applicants ?? [] });
      } catch {
        /* ignore */
      }
    }, 160);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [search]);

  const loadAgents = useCallback(async () => {
    const r = await fetch("/api/agents").then((r) => r.json());
    setAgents(r.agents);
    setLoaded(true);
    setActiveId((cur) => cur ?? r.agents[0]?.id ?? null);
  }, []);

  const loadMsgs = useCallback(async (id: string) => {
    const r = await fetch(`/api/agents/${id}/messages`).then((r) => r.json());
    if (activeRef.current !== id) return;
    setMsgs(r.messages);
    setRunning(r.running);
  }, []);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => r.json())
      .then((r) => setOwnerName(r?.profile?.name || ""))
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadAgents();
    const t = setInterval(loadAgents, 4000);
    return () => clearInterval(t);
  }, [loadAgents]);

  useEffect(() => {
    activeRef.current = activeId;
    setMsgs([]);
    setRunning(false);
    setTakeOver(null);
    setError(null);
    if (activeId) void loadMsgs(activeId);
  }, [activeId, loadMsgs]);

  useEffect(() => {
    if (!activeId || !running) return;
    const t = setInterval(() => loadMsgs(activeId), 900);
    return () => clearInterval(t);
  }, [activeId, running, loadMsgs]);

  // keep scrolled to bottom when sticky
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTo({ top: el.scrollHeight });
  }, [msgs, running]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  }, [input]);

  const waiting = msgs.some((m) => m.role === "computer" && m.meta.status === "action_needed");

  async function send(text = input) {
    const content = text.trim();
    if (!content || !activeId || running) return;
    setInput("");
    setPlus(false);
    setError(null);
    stickRef.current = true;
    setMsgs((m) => [
      ...m,
      { id: "tmp" + Date.now(), role: "user", content, meta: {}, createdAt: new Date().toISOString() },
    ]);
    setRunning(true);
    const res = await fetch(`/api/agents/${activeId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error || "Failed to send");
    await loadMsgs(activeId);
    void loadAgents();
  }

  async function control(action: "resume" | "stop") {
    if (!activeId) return;
    if (action === "resume") setTakeOver(null);
    await fetch(`/api/agents/${activeId}/control`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await loadMsgs(activeId);
  }

  async function newAgent() {
    const r = await fetch("/api/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => r.json());
    await loadAgents();
    setActiveId(r.agent.id);
    setDrawer(false);
  }

  async function removeAgent() {
    if (!active || !confirm(`Delete “${active.name}” and its chat?`)) return;
    await fetch(`/api/agents/${active.id}`, { method: "DELETE" });
    setActiveId(null);
    const r = await fetch("/api/agents").then((r) => r.json());
    setAgents(r.agents);
    setActiveId(r.agents[0]?.id ?? null);
  }

  async function rename(name: string) {
    setRenaming(null);
    if (!active || !name.trim() || name.trim() === active.name) return;
    await fetch(`/api/agents/${active.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    await loadAgents();
  }

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setError("Voice input isn’t supported in this browser.");
      return;
    }
    const rec = new SR();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = navigator.language || "en-US";
    rec.onresult = (e) => {
      const t = Array.from(e.results).map((r) => r[0].transcript).join(" ");
      setInput((v) => (v ? v + " " : "") + t);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter((a) => a.name.toLowerCase().includes(q) || (a.lastMessage ?? "").toLowerCase().includes(q));
  }, [agents, search]);

  /* finger-gesture drawer: swipe from the left edge to open, swipe left to close */
  const SIDEBAR_W = 340;

  function onTouchStart(e: React.TouchEvent) {
    if (typeof window === "undefined" || window.innerWidth >= 768) return;
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, active: true, mode: drawer ? "close" : t.clientX < 44 ? "open" : null };
  }

  function onTouchMove(e: React.TouchEvent) {
    const st = touch.current;
    if (!st.active || !st.mode) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (Math.abs(dy) > Math.abs(dx) + 14) {
      st.active = false;
      setDrag(null);
      return;
    }
    if (st.mode === "open") setDrag(Math.max(0, Math.min(dx, SIDEBAR_W)));
    else setDrag(Math.max(0, Math.min(SIDEBAR_W + dx, SIDEBAR_W)));
  }

  function onTouchEnd() {
    const st = touch.current;
    if (st.active && st.mode) {
      if (st.mode === "open") setDrawer((drag ?? 0) > SIDEBAR_W / 3);
      else setDrawer((drag ?? SIDEBAR_W) > SIDEBAR_W / 2);
    }
    setDrag(null);
    st.active = false;
    st.mode = null;
  }

  return (
    <div className="h-dvh bg-[#f0f0ee] md:p-3" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      <div className="relative flex h-full overflow-hidden bg-[#fcfcfb] md:rounded-[28px] md:border md:border-black/10 md:shadow-sm">
        {drawer || (drag !== null && drag > 0) ? (
          <div
            className="fixed inset-0 z-30 bg-black/30 transition-opacity md:hidden"
            style={{ opacity: drag !== null ? Math.min(drag / SIDEBAR_W, 1) : 1 }}
            onClick={() => setDrawer(false)}
          />
        ) : null}

        {/* sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-[86%] max-w-[360px] shrink-0 flex-col bg-[#fcfcfb] shadow-xl md:static md:z-auto md:w-[300px] md:translate-x-0 md:shadow-none lg:w-[340px] ${
            drag !== null ? "" : "transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)]"
          } ${drawer ? "translate-x-0" : "-translate-x-full"}`}
          style={drag !== null ? { transform: `translateX(${drag}px)` } : undefined}
        >
          <div className="flex items-center gap-2.5 px-4 pt-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#111]">
              <span className="ns-dot h-2 w-2 rounded-full bg-[#7fe3bd]" />
            </span>
            <span className="ns-wordmark text-[19px] font-semibold tracking-tight">
              nspace<span className="ns-ai">ai</span>
            </span>
          </div>

          <div className="flex items-center gap-2 p-4 pb-2">
            <label className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-black/15 bg-[#f6f6f4] px-3.5 py-2.5 text-neutral-500">
              <Icon name="search" className="h-5 w-5 shrink-0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
                className="min-w-0 flex-1 bg-transparent text-[17px] text-neutral-900 outline-none placeholder:text-neutral-400"
              />
            </label>
            <button
              onClick={newAgent}
              title="New agent"
              className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border border-black/15 bg-[#f6f6f4] hover:bg-neutral-200/60"
            >
              <Icon name="compose" />
            </button>
          </div>

          <div className="mx-3 mb-2 flex gap-1 rounded-2xl bg-black/5 p-1">
            {([
              ["agents", "Agents"],
              ["workbench", "Workbench"],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => {
                  setView(k);
                  setDrawer(false);
                }}
                className={`flex-1 rounded-xl px-3 py-2 text-sm font-medium transition ${
                  view === k ? "bg-white shadow-sm" : "text-neutral-600"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {search.trim() && (jump.agents.length || jump.portals.length || jump.applicants.length) > 0 && (
            <div className="mx-3 mb-2 max-h-[45vh] space-y-3 overflow-y-auto rounded-2xl border border-black/10 bg-white p-3 text-left">
              {jump.agents.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-400">Agents</p>
                  {jump.agents.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => {
                        setView("agents");
                        setActiveId(a.id);
                        setSearch("");
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-neutral-100"
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.color }} />
                      <span className="truncate">{a.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {jump.portals.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-400">Official portals</p>
                  {jump.portals.map((p) => (
                    <a
                      key={p.code}
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-xl px-2 py-1.5 text-sm hover:bg-neutral-100"
                    >
                      <span className="block truncate font-medium">{p.country}</span>
                      <span className="block truncate text-xs text-neutral-500">{p.authority}</span>
                    </a>
                  ))}
                </div>
              )}
              {jump.applicants.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-400">Watchlist</p>
                  {jump.applicants.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => {
                        setView("workbench");
                        setSearch("");
                      }}
                      className="block w-full rounded-xl px-2 py-1.5 text-left text-sm hover:bg-neutral-100"
                    >
                      <span className="block truncate font-medium">{a.applicant}</span>
                      <span className="block truncate text-xs text-neutral-500">
                        {a.country} · {a.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <nav className="flex-1 space-y-1 overflow-y-auto p-3">
            {!loaded && <p className="p-4 text-sm text-neutral-400">Loading…</p>}
            {filtered.map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  setActiveId(a.id);
                  setDrawer(false);
                }}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition ${
                  a.id === activeId ? "bg-[#efefed]" : "hover:bg-[#f5f5f3]"
                }`}
              >
                <Avatar color={a.color} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[17px] font-medium">{a.name}</span>
                    <span className="shrink-0 text-sm text-neutral-400">
                      {a.running ? <Spinner className="h-3.5 w-3.5" /> : fmt(a.lastAt)}
                    </span>
                  </span>
                  <span className="block truncate text-[15px] text-neutral-500">
                    {a.lastMessage || a.role.slice(0, 60)}
                  </span>
                </span>
              </button>
            ))}
            {loaded && !filtered.length && <p className="p-4 text-sm text-neutral-400">No agents found.</p>}
          </nav>

          <div className="flex items-center gap-2 border-t border-black/5 p-3">
            <button
              onClick={() => {
                setView("profile");
                setDrawer(false);
              }}
              className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2 text-left transition ${
                view === "profile" ? "bg-[#efefed]" : "hover:bg-[#f5f5f3]"
              }`}
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neutral-200/70 text-sm font-medium text-neutral-600">
                {(ownerName || "You").slice(0, 2)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[17px] font-medium">{ownerName || "Workspace"}</span>
                <span className="block truncate text-sm text-neutral-500">Profile, plugins, MCP</span>
              </span>
            </button>
            <button
              onClick={() => setSettings(true)}
              title="Settings"
              className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100"
            >
              <Icon name="gear" />
            </button>
          </div>
        </aside>

        {/* main */}
        {view === "workbench" ? (
          <Workbench />
        ) : view === "profile" ? (
          <Profile />
        ) : (
        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-3 border-b border-black/5 px-3 py-3 md:px-6">
            <button onClick={() => setDrawer(true)} className="rounded-full p-2 hover:bg-neutral-100 md:hidden">
              <Icon name="menu" />
            </button>
            {active && <Avatar color={active.color} size={32} />}
            <div className="min-w-0 flex-1">
              {active && renaming !== null ? (
                <input
                  autoFocus
                  defaultValue={active.name}
                  onBlur={(e) => rename(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  className="w-full rounded-lg border border-black/20 px-2 py-1 text-lg font-semibold outline-none"
                />
              ) : (
                <button onClick={() => active && setRenaming(active.name)} className="block max-w-full truncate text-left text-lg font-semibold">
                  {active?.name ?? "Agents"}
                </button>
              )}
              {active && (
                <p className="truncate text-xs text-neutral-500">
                  {running ? (waiting ? "Waiting for you" : "Working…") : "Ready"}
                </p>
              )}
            </div>
            <button onClick={() => setSettings(true)} title="Settings" className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100 md:hidden">
              <Icon name="gear" />
            </button>
            {active && (
              <button onClick={removeAgent} title="Delete agent" className="rounded-full p-2 text-neutral-400 hover:bg-neutral-100 hover:text-red-600">
                <Icon name="trash" className="h-[18px] w-[18px]" />
              </button>
            )}
          </header>

          <div
            ref={scrollRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            }}
            className="flex-1 overflow-y-auto px-3 py-5 md:px-8"
          >
            <div className="mx-auto flex max-w-[900px] flex-col gap-3">
              {active && !msgs.length && (
                <div className="mt-8 text-center sm:mt-16">
                  <div className="mb-4 flex justify-center">
                    <Avatar color={active.color} size={64} />
                  </div>
                  <h2 className="text-2xl font-semibold">{active.name}</h2>
                  <p className="mx-auto mt-2 max-w-md text-neutral-500">{active.role}</p>
                  <div className="mx-auto mt-6 flex max-w-xl flex-col gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        onClick={() => send(s)}
                        className="rounded-2xl border border-black/10 bg-white px-4 py-3 text-left text-[15px] hover:bg-neutral-50"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {msgs.map((m) => {
                if (m.role === "user")
                  return (
                    <div key={m.id} className="flex justify-end">
                      <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-[26px] bg-[#111] px-5 py-3.5 text-[17px] leading-snug text-white sm:max-w-[75%]">
                        {m.content}
                      </div>
                    </div>
                  );
                if (m.role === "assistant")
                  return (
                    <div key={m.id} className="flex">
                      <div
                        className={`max-w-[94%] whitespace-pre-wrap break-words rounded-[26px] px-5 py-3.5 text-[17px] leading-snug sm:max-w-[85%] ${
                          m.meta.error ? "bg-red-50 text-red-800" : "bg-[#f4f4f2]"
                        }`}
                      >
                        <Rich text={m.content} />
                      </div>
                    </div>
                  );
                if (m.role === "system")
                  return (
                    <p key={m.id} className="py-2 text-center text-[15px] text-neutral-500">
                      {m.content}
                    </p>
                  );
                if (m.role === "tool")
                  return (
                    <div key={m.id} className="flex items-center gap-2 px-3 text-sm text-neutral-500">
                      {m.meta.status === "running" ? (
                        <Spinner className="h-3.5 w-3.5" />
                      ) : m.meta.status === "error" ? (
                        <span className="text-red-500">✕</span>
                      ) : (
                        <span className="text-emerald-600">✓</span>
                      )}
                      <span className="truncate">{m.content}</span>
                    </div>
                  );
                return (
                  <ComputerCard
                    key={m.id}
                    msg={m}
                    agentId={active!.id}
                    takeOver={takeOver === m.id}
                    setTakeOver={(v) => setTakeOver(v ? m.id : null)}
                    onDone={() => control("resume")}
                  />
                );
              })}

              {running && !waiting && (
                <div className="flex items-center gap-2 px-3 py-1 text-sm text-neutral-500">
                  <span className="flex gap-1">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-400" style={{ animationDelay: `${i * 0.15}s` }} />
                    ))}
                  </span>
                  Thinking
                </div>
              )}
            </div>
          </div>

          {/* composer */}
          <div className="px-3 pb-3 pt-1 md:px-8 md:pb-5">
            <div className="relative mx-auto max-w-[900px]">
              {error && <p className="mb-2 px-3 text-sm text-red-600">{error}</p>}
              {plus && (
                <div className="absolute bottom-[calc(100%+8px)] left-0 z-10 w-72 rounded-2xl border border-black/10 bg-white p-1.5 shadow-xl">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setInput(s);
                        setPlus(false);
                        taRef.current?.focus();
                      }}
                      className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-neutral-100"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2 rounded-[30px] border border-black/15 bg-white p-2 shadow-sm">
                <button
                  onClick={() => setPlus((v) => !v)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f1f1ef] text-neutral-500 hover:bg-neutral-200"
                  aria-label="Quick prompts"
                >
                  <Icon name="plus" />
                </button>
                <textarea
                  ref={taRef}
                  rows={1}
                  value={input}
                  disabled={!active}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={active ? `Message ${active.name}` : "Create an agent to start"}
                  className="max-h-40 min-h-[44px] min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-[17px] outline-none placeholder:text-neutral-400"
                />
                {running ? (
                  <button
                    onClick={() => control("stop")}
                    aria-label="Stop"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black text-white"
                  >
                    <span className="h-3.5 w-3.5 rounded-sm bg-white" />
                  </button>
                ) : input.trim() ? (
                  <button
                    onClick={() => send()}
                    aria-label="Send"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black text-white"
                  >
                    <Icon name="send" />
                  </button>
                ) : (
                  <button
                    onClick={toggleMic}
                    aria-label="Voice input"
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white ${listening ? "animate-pulse bg-red-600" : "bg-black"}`}
                  >
                    <Icon name="mic" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </main>
        )}
      </div>

      {settings && <SettingsModal onClose={() => setSettings(false)} />}
    </div>
  );
}
