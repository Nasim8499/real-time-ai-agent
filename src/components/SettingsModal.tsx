"use client";

import { useEffect, useState } from "react";

type S = Record<string, { set: boolean; source: string | null; value?: string; hint?: string }>;

function Status({ s }: { s?: S[string] }) {
  if (!s?.set) return <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-500">Not set</span>;
  return (
    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
      {s.source === "env" ? "From environment" : s.source === "db" ? "Saved" : "Default"}
      {s.hint ? ` · ${s.hint}` : ""}
    </span>
  );
}

export default function SettingsModal({ onClose }: { onClose: () => void }) {
  const [cur, setCur] = useState<S>({});
  const [form, setForm] = useState({ EXA_API_KEY: "", LLM_API_KEY: "", LLM_BASE_URL: "", LLM_MODEL: "" });
  const [msg, setMsg] = useState<Record<string, { ok: boolean; message: string } | "loading">>({});
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const r = await fetch("/api/settings").then((r) => r.json());
    setCur(r.settings);
    setForm((f) => ({
      ...f,
      LLM_BASE_URL: r.settings.LLM_BASE_URL?.value ?? "",
      LLM_MODEL: r.settings.LLM_MODEL?.value ?? "",
    }));
  };
  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    setSaving(true);
    const body: Record<string, string> = { LLM_BASE_URL: form.LLM_BASE_URL, LLM_MODEL: form.LLM_MODEL };
    if (form.EXA_API_KEY.trim()) body.EXA_API_KEY = form.EXA_API_KEY;
    if (form.LLM_API_KEY.trim()) body.LLM_API_KEY = form.LLM_API_KEY;
    await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setForm((f) => ({ ...f, EXA_API_KEY: "", LLM_API_KEY: "" }));
    await load();
    setSaving(false);
  };

  const test = async (service: "exa" | "llm") => {
    setMsg((m) => ({ ...m, [service]: "loading" }));
    const r = await fetch("/api/settings/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service }),
    }).then((r) => r.json());
    setMsg((m) => ({ ...m, [service]: r }));
  };

  const input =
    "w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-black/40";

  const TestLine = ({ k }: { k: "exa" | "llm" }) => {
    const m = msg[k];
    return (
      <div className="mt-2 flex items-center gap-3 text-xs">
        <button onClick={() => test(k)} className="rounded-full border border-black/10 px-3 py-1 font-medium hover:bg-neutral-50">
          {m === "loading" ? "Testing…" : "Test connection"}
        </button>
        {m && m !== "loading" && (
          <span className={m.ok ? "text-emerald-700" : "text-red-600"}>{m.message.slice(0, 160)}</span>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#fcfcfb] p-5 shadow-2xl sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Settings</h2>
          <button onClick={onClose} className="rounded-full px-3 py-1 text-sm text-neutral-500 hover:bg-neutral-100">
            Close
          </button>
        </div>

        <div className="space-y-5">
          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-medium">Exa API key (web search)</label>
              <Status s={cur.EXA_API_KEY} />
            </div>
            <input
              type="password"
              autoComplete="off"
              className={input}
              placeholder="Paste your exa.ai key"
              value={form.EXA_API_KEY}
              onChange={(e) => setForm({ ...form, EXA_API_KEY: e.target.value })}
            />
            <TestLine k="exa" />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">LLM API key (agent brain)</label>
              <Status s={cur.LLM_API_KEY} />
            </div>
            <input
              type="password"
              autoComplete="off"
              className={input}
              placeholder="Any OpenAI-compatible key"
              value={form.LLM_API_KEY}
              onChange={(e) => setForm({ ...form, LLM_API_KEY: e.target.value })}
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                className={input}
                placeholder="Base URL"
                value={form.LLM_BASE_URL}
                onChange={(e) => setForm({ ...form, LLM_BASE_URL: e.target.value })}
              />
              <input
                className={input}
                placeholder="Model"
                value={form.LLM_MODEL}
                onChange={(e) => setForm({ ...form, LLM_MODEL: e.target.value })}
              />
            </div>
            <p className="text-xs text-neutral-500">
              Works with OpenAI, OpenRouter, Groq, Together, or any endpoint exposing /chat/completions with tool calling.
            </p>
            <TestLine k="llm" />
          </section>
        </div>

        <button
          onClick={save}
          disabled={saving}
          className="mt-6 w-full rounded-full bg-black py-3 text-sm font-medium text-white disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save settings"}
        </button>
        <p className="mt-3 text-center text-xs text-neutral-400">
          Keys are stored server-side and never sent back to the browser. You can also set EXA_API_KEY / LLM_API_KEY as environment variables.
        </p>
      </div>
    </div>
  );
}
