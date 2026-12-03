"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import LivePreview from "./LivePreview";

type Portal = {
  code: string;
  country: string;
  authority: string;
  url: string;
  fields: { key: string; label: string; placeholder: string }[];
  documents: string[];
};

type Applicant = {
  id: string;
  applicant: string;
  email: string;
  country: string;
  countryCode: string;
  portalUrl: string;
  mode: string;
  status: string;
  approved: boolean;
  fields: Record<string, string>;
  result: {
    ok?: boolean;
    title?: string;
    url?: string;
    snippet?: string;
    shot?: string;
    ms?: number;
    error?: string;
    exa?: { title: string; url: string; text: string }[];
  };
  lastCheckedAt: string | null;
  createdAt: string;
};

type Stats = { messages: number; searches: number; watched: number; verified: number; browsers: number };

const CHIP: Record<string, string> = {
  pending: "bg-black/5 text-neutral-600",
  checking: "bg-[#f3e2c6] text-[#b0701a]",
  verified: "bg-[#dfece5] text-[#2d7a56]",
  action: "bg-[#f7e3d3] text-[#a85c1c]",
  error: "bg-red-50 text-red-700",
};

function Meter({ filled, total }: { filled: number; total: number }) {
  const pct = total ? Math.round((filled / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/10">
        <div className="h-full rounded-full bg-[#2d7a56] transition-all" style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0 text-sm tabular-nums text-neutral-600">
        {filled} / {total}
      </span>
    </div>
  );
}

export default function Workbench() {
  const [tab, setTab] = useState<"dashboard" | "check" | "form">("dashboard");
  const [portals, setPortals] = useState<Portal[]>([]);
  const [rows, setRows] = useState<Applicant[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [country, setCountry] = useState("AU");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mode, setMode] = useState<"browser_use" | "exa">("browser_use");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [live, setLive] = useState<{ id: string; url: string } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const [p, w, s] = await Promise.all([
      fetch("/api/portals").then((r) => r.json()),
      fetch("/api/watchlist").then((r) => r.json()),
      fetch("/api/stats").then((r) => r.json()),
    ]);
    setPortals(p.portals ?? []);
    setRows(w.applicants ?? []);
    setStats(s);
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => {
      void fetch("/api/stats").then((r) => r.json()).then(setStats).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [load]);

  const portal = useMemo(() => portals.find((p) => p.code === country), [portals, country]);
  const current = useMemo(() => rows.find((r) => r.id === selected) ?? null, [rows, selected]);
  /** The form always follows the selected applicant's own country, not the picker. */
  const formPortal = useMemo(
    () => (current ? (portals.find((p) => p.code === current.countryCode) ?? null) : null),
    [portals, current],
  );

  useEffect(() => {
    if (current) setForm(current.fields ?? {});
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addApplicant() {
    if (!name.trim()) {
      setNote("Applicant name lagbe.");
      return;
    }
    setBusy("add");
    const res = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicant: name, email, countryCode: country, mode }),
    });
    const data = await res.json();
    setBusy(null);
    if (!res.ok) {
      setNote(data.error ?? "Add failed");
      return;
    }
    setName("");
    setEmail("");
    setNote(`${data.applicant.applicant} watchlist e add hoye gese.`);
    await load();
  }

  async function check(id: string) {
    setBusy(id);
    setNote(null);
    const res = await fetch(`/api/watchlist/${id}/check`, { method: "POST" });
    const data = await res.json();
    setBusy(null);
    setNote(
      res.ok
        ? data.result?.ok
          ? `Live check done: ${data.result.title || data.result.url}`
          : `Check failed: ${data.result?.error ?? "unknown"}`
        : (data.error ?? "Check failed"),
    );
    await load();
  }

  async function checkAll() {
    if (!rows.length) {
      setNote("Watchlist khali. Age applicant add koro.");
      return;
    }
    setBusy("all");
    setNote("Checking every applicant…");
    const res = await fetch("/api/watchlist/check-all", { method: "POST" });
    const data = await res.json();
    setBusy(null);
    setNote(res.ok ? `${data.results.filter((r: { ok: boolean }) => r.ok).length} of ${data.results.length} portals responded.` : (data.error ?? "Check all failed"));
    await load();
  }

  async function remove(id: string) {
    setBusy(id);
    await fetch(`/api/watchlist/${id}`, { method: "DELETE" });
    setBusy(null);
    if (selected === id) setSelected(null);
    await load();
  }

  async function openLive(a: Applicant) {
    setBusy(a.id);
    const key = `wl_${a.id}`;
    const res = await fetch(`/api/browser/${key}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: a.portalUrl }),
    });
    setBusy(null);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setNote(d.error ?? "Live browser start failed");
      return;
    }
    setLive({ id: key, url: a.portalUrl });
  }

  async function saveFields(next: Record<string, string>, approved?: boolean) {
    if (!current) return;
    setForm(next);
    await fetch(`/api/watchlist/${current.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: next, ...(approved === undefined ? {} : { approved }) }),
    });
    await load();
  }

  const filled = formPortal ? formPortal.fields.filter((f) => (form[f.key] ?? "").trim()).length : 0;
  const ready = formPortal ? filled === formPortal.fields.length : false;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-black/5 px-3 py-3 md:px-6">
        <h1 className="mr-auto text-lg font-semibold">Workbench</h1>
        {stats && (
          <div className="flex flex-wrap gap-2 text-xs text-neutral-600">
            <span className="rounded-full bg-black/5 px-3 py-1.5">{stats.messages} messages</span>
            <span className="rounded-full bg-black/5 px-3 py-1.5">{stats.browsers} live browsers</span>
            <span className="rounded-full bg-black/5 px-3 py-1.5">{stats.searches} searches</span>
            <span className="rounded-full bg-[#dfece5] px-3 py-1.5 text-[#2d7a56]">
              {stats.verified}/{stats.watched} verified
            </span>
          </div>
        )}
      </header>

      <div className="flex gap-2 px-3 pt-3 md:px-6">
        {([
          ["dashboard", "Dashboard"],
          ["check", "Live visa check"],
          ["form", "Form fill-up"],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition ${
              tab === k ? "bg-[#111] text-white" : "bg-black/5 text-neutral-700 hover:bg-black/10"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {note && <p className="px-3 pt-3 text-sm text-neutral-600 md:px-6">{note}</p>}

      <div className="flex-1 overflow-y-auto px-3 py-4 md:px-6">
        {tab === "dashboard" && (
          <div className="flex flex-col gap-4">
            <section className="rounded-2xl border border-black/10 bg-white p-4">
              <h2 className="mb-3 text-sm font-semibold text-neutral-700">Add to Visa Watchlist</h2>
              <div className="grid gap-2 sm:grid-cols-4">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Applicant name"
                  className="rounded-xl border border-black/15 px-3 py-2.5 text-sm outline-none focus:border-black/40"
                />
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email (optional)"
                  className="rounded-xl border border-black/15 px-3 py-2.5 text-sm outline-none focus:border-black/40"
                />
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="rounded-xl border border-black/15 px-3 py-2.5 text-sm outline-none focus:border-black/40"
                >
                  {portals.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.country}
                    </option>
                  ))}
                </select>
                <button
                  onClick={addApplicant}
                  disabled={busy === "add"}
                  className="rounded-xl bg-[#111] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {busy === "add" ? "Adding…" : "Add applicant"}
                </button>
              </div>
              <p className="mt-2 text-xs text-neutral-500">
                Mode: {mode === "browser_use" ? "Browser Use Cloud Live" : "Exa + Interactive Takeover"} ·{" "}
                {portal ? portal.authority : "—"}
              </p>
            </section>

            <section className="rounded-2xl border border-black/10 bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-black/5 p-4">
                <h2 className="text-sm font-semibold text-neutral-700">Visa Watchlist</h2>
                <button
                  onClick={checkAll}
                  disabled={busy === "all"}
                  className="rounded-xl border border-black/15 px-3 py-2 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50"
                >
                  {busy === "all" ? "Checking…" : "Check all now"}
                </button>
              </div>
              {!rows.length && <p className="p-4 text-sm text-neutral-500">No applicants yet.</p>}
              <ul className="divide-y divide-black/5">
                {rows.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-[15px] font-medium">
                        {a.applicant}
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${CHIP[a.status] ?? CHIP.pending}`}>
                          {a.status}
                        </span>
                      </p>
                      <p className="truncate text-sm text-neutral-500">
                        {a.country} · {a.portalUrl}
                      </p>
                      {a.result?.title && (
                        <p className="mt-1 truncate text-xs text-neutral-500">
                          {a.result.title}
                          {a.result.ms ? ` · ${a.result.ms} ms` : ""}
                        </p>
                      )}
                      {a.result?.error && <p className="mt-1 text-xs text-red-600">{a.result.error}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => check(a.id)}
                        disabled={busy === a.id}
                        className="rounded-xl bg-[#111] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {busy === a.id ? "Checking…" : "Check"}
                      </button>
                      <button
                        onClick={() => openLive(a)}
                        className="rounded-xl border border-black/15 px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                      >
                        Live browser
                      </button>
                      <button
                        onClick={() => {
                          setSelected(a.id);
                          setTab("form");
                        }}
                        className="rounded-xl border border-black/15 px-3 py-1.5 text-xs font-medium hover:bg-neutral-50"
                      >
                        Form
                      </button>
                      <button
                        onClick={() => remove(a.id)}
                        className="rounded-xl px-2 py-1.5 text-xs text-neutral-400 hover:text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            {live && (
              <section className="rounded-2xl border border-black/10 bg-white p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-neutral-700">Live browser · {live.url}</h2>
                  <button onClick={() => setLive(null)} className="text-xs text-neutral-500 hover:text-black">
                    Close
                  </button>
                </div>
                <LivePreview agentId={live.id} interactive />
              </section>
            )}
          </div>
        )}

        {tab === "check" && (
          <div className="flex flex-col gap-4">
            <section className="rounded-2xl border border-black/10 bg-white p-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-neutral-600">Country</span>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-xl border border-black/15 px-3 py-2.5 text-sm outline-none"
                  >
                    {portals.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.country}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-neutral-600">Live mode</span>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as "browser_use" | "exa")}
                    className="w-full rounded-xl border border-black/15 px-3 py-2.5 text-sm outline-none"
                  >
                    <option value="browser_use">Browser Use Cloud Live</option>
                    <option value="exa">Exa + Interactive Takeover</option>
                  </select>
                </label>
              </div>

              {portal && (
                <div className="mt-4 space-y-3">
                  <p className="text-sm text-neutral-600">
                    Official portal: <span className="font-medium text-neutral-900">{portal.authority}</span>
                  </p>
                  <a href={portal.url} target="_blank" rel="noreferrer" className="block break-all text-sm underline">
                    {portal.url}
                  </a>
                  <div>
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-500">Required fields</p>
                    <ul className="flex flex-wrap gap-2">
                      {portal.fields.map((f) => (
                        <li key={f.key} className="rounded-full bg-black/5 px-3 py-1.5 text-xs">
                          {f.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={addApplicant}
                      disabled={busy === "add"}
                      className="rounded-xl border border-black/15 px-4 py-2.5 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50"
                    >
                      Save to Watchlist
                    </button>
                    <button
                      onClick={() => {
                        const target = rows.find((r) => r.countryCode === portal.code) ?? rows[0];
                        if (target) void check(target.id);
                        else setNote("Age applicant add koro, tarpor live check chalao.");
                      }}
                      disabled={busy !== null}
                      className="rounded-xl bg-[#111] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {busy && busy !== "add" ? "Running live check…" : "Start Live Visa Check"}
                    </button>
                  </div>
                  <p className="text-xs text-neutral-500">
                    Mode {mode === "browser_use" ? "opens the portal in the live Chromium session" : "runs Exa search, then hands the portal over for takeover"}.
                  </p>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-black/10 bg-white p-4">
              <h2 className="mb-2 text-sm font-semibold text-neutral-700">Last check output</h2>
              {rows.find((r) => r.result?.title || r.result?.error) ? (
                rows
                  .filter((r) => r.result?.title || r.result?.error)
                  .slice(0, 3)
                  .map((r) => (
                    <div key={r.id} className="border-t border-black/5 py-2 text-sm first:border-0">
                      <p className="font-medium">
                        {r.applicant} · {r.country}
                      </p>
                      <p className="break-all text-neutral-600">{r.result.title || r.result.error}</p>
                      {r.result.snippet && <p className="mt-1 line-clamp-3 text-xs text-neutral-500">{r.result.snippet}</p>}
                    </div>
                  ))
              ) : (
                <p className="text-sm text-neutral-500">No checks run yet.</p>
              )}
            </section>
          </div>
        )}

        {tab === "form" && (
          <div className="flex flex-col gap-4">
            <section className="rounded-2xl border border-black/10 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="mr-auto text-sm font-semibold text-neutral-700">Form fill-up</h2>
                <select
                  value={selected ?? ""}
                  onChange={(e) => setSelected(e.target.value || null)}
                  className="rounded-xl border border-black/15 px-3 py-2 text-sm outline-none"
                >
                  <option value="">Select applicant</option>
                  {rows.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.applicant} · {r.country}
                    </option>
                  ))}
                </select>
              </div>

              {!current || !formPortal ? (
                <p className="text-sm text-neutral-500">Pick an applicant to fill their portal form.</p>
              ) : (
                <div className="space-y-4">
                  <Meter filled={filled} total={formPortal.fields.length} />
                  <div className="grid gap-2 sm:grid-cols-2">
                    {formPortal.fields.map((f) => (
                      <label key={f.key} className="text-sm">
                        <span className="mb-1 block text-neutral-600">{f.label}</span>
                        <input
                          value={form[f.key] ?? ""}
                          onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                          onBlur={() => saveFields(form)}
                          placeholder={f.placeholder}
                          className="w-full rounded-xl border border-black/15 px-3 py-2.5 text-sm outline-none focus:border-black/40"
                        />
                      </label>
                    ))}
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-500">
                      {formPortal.country} required documents
                    </p>
                    <ul className="flex flex-wrap gap-2">
                      {formPortal.documents.map((d) => (
                        <li key={d} className="rounded-full border border-black/10 px-3 py-1.5 text-xs text-neutral-700">
                          {d}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-black/5 pt-3">
                    <button
                      disabled={!ready || !current.approved}
                      className="rounded-xl bg-[#111] px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Submit application
                    </button>
                    <button
                      disabled={!ready || !current.approved}
                      className="rounded-xl border border-black/15 px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Pay fee
                    </button>
                    {current.approved ? (
                      <span className="text-xs text-[#2d7a56]">Approved by you — submit unlocked.</span>
                    ) : (
                      <button
                        onClick={() => saveFields(form, true)}
                        className="rounded-xl border border-[#2d7a56]/40 bg-[#dfece5] px-4 py-2.5 text-sm font-medium text-[#2d7a56]"
                      >
                        Approve (ask_human)
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500">
                    {ready
                      ? current.approved
                        ? "All fields complete and approved. Submit and payment are live."
                        : "Fields complete. Submit stays locked until you approve."
                      : `Locked: ${formPortal.fields.length - filled} field(s) still empty.`}
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
