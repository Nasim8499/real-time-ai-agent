"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type ProfileData = {
  profile: {
    name: string;
    email: string;
    handle: string;
    timezone: string;
    githubRepo: string;
    githubBranch: string;
    githubToken: string;
    autoSync: boolean;
    lastSyncAt: string | null;
    lastSyncSha: string;
    lastSyncMessage: string;
  };
  plugins: { id: string; name: string; detail: string; enabled: boolean }[];
  connectors: { id: string; name: string; detail: string; kind: string; connected: boolean; note: string }[];
  tokens: { id: string; label: string; prefix: string; createdAt: string; lastUsedAt: string | null }[];
  mcp: { endpoint: string; config: string; tools: string[] };
};

function when(iso: string | null) {
  if (!iso) return "never";
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function copySync(text: string) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** last resort: leave the text selected so one keystroke copies it */
function selectFallback(text: string) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "0";
  ta.style.top = "0";
  ta.style.width = "1px";
  ta.style.height = "1px";
  ta.style.opacity = "0.01";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  window.setTimeout(() => ta.remove(), 20000);
}

async function copy(text: string): Promise<"copied" | "selected"> {
  // run the synchronous path first so the click gesture is still active
  if (copySync(text)) return "copied";
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    selectFallback(text);
    return "selected";
  }
}

function Card({ title, hint, children, action }: { title: string; hint?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-black/10 bg-white p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[17px] font-semibold">{title}</h3>
          {hint && <p className="mt-0.5 text-sm text-neutral-500">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-[#111]" : "bg-black/15"}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-6" : "left-1"}`} />
    </button>
  );
}

export default function Profile() {
  const [data, setData] = useState<ProfileData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [tokenLabel, setTokenLabel] = useState("Gemini");
  const [form, setForm] = useState({ name: "", email: "", githubRepo: "", githubBranch: "", githubToken: "" });
  const toastRef = useRef<number | null>(null);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    if (toastRef.current) window.clearTimeout(toastRef.current);
    toastRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const load = useCallback(async () => {
    const r = await fetch("/api/profile").then((x) => x.json());
    setData(r);
    setForm({
      name: r.profile.name ?? "",
      email: r.profile.email ?? "",
      githubRepo: r.profile.githubRepo ?? "",
      githubBranch: r.profile.githubBranch ?? "",
      githubToken: "",
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(body: Record<string, unknown>, tag: string) {
    setBusy(tag);
    try {
      await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function saveIdentity() {
    await patch(
      { name: form.name, email: form.email, githubRepo: form.githubRepo, githubBranch: form.githubBranch, ...(form.githubToken ? { githubToken: form.githubToken } : {}) },
      "identity",
    );
    setForm((f) => ({ ...f, githubToken: "" }));
    flash("Profile saved");
  }

  async function sync() {
    setBusy("sync");
    const r = await fetch("/api/profile/sync", { method: "POST" }).then((x) => x.json());
    setBusy(null);
    if (r.ok) {
      await load();
      flash(`Synced ${r.repo}@${r.branch} · ${r.sha}`);
    } else {
      flash(r.error ?? "Sync failed");
    }
  }

  async function makeToken() {
    setBusy("token");
    const r = await fetch("/api/profile/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: tokenLabel || "AI agent" }),
    }).then((x) => x.json());
    setBusy(null);
    if (r.token) {
      setNewToken(r.token);
      await load();
      const cr = await copy(r.token);
      flash(cr === "copied" ? "Token created and copied" : "Token created. Press Ctrl or ⌘ + C to copy it.");
    } else {
      flash(r.error ?? "Could not create token");
    }
  }

  async function revoke(id: string) {
    await fetch(`/api/profile/tokens?id=${id}`, { method: "DELETE" });
    await load();
    flash("Token revoked");
  }

  async function copyText(text: string, msg: string) {
    const r = await copy(text);
    flash(r === "copied" ? msg : "Text selected. Press Ctrl or ⌘ + C to copy.");
  }

  if (!data) return <div className="flex-1 p-8 text-sm text-neutral-400">Loading profile…</div>;

  const p = data.profile;
  const enabled = data.plugins.filter((x) => x.enabled).length;
  const connected = data.connectors.filter((x) => x.connected).length;
  const onboarding = `You are connected to my nspace workbench over MCP.
Endpoint: ${data.mcp.endpoint}
Auth header: Authorization: Bearer <my personal access token>
Tools: ${data.mcp.tools.join(", ")}

Rules for you:
1. Call workbench_stats and list_watchlist first so you know the current state.
2. check_applicant runs a real browser against the official portal and can take up to 60s. Never invent a result if the tool errors.
3. Never submit a portal form, never pay a fee, never delete a record without asking me first.
4. After any change, read the state again with list_watchlist and report what actually changed.`;

  return (
    <div className="relative flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[980px] px-4 py-6 md:px-8 md:py-8">
        {toast && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#111] px-4 py-2 text-sm text-white shadow-lg">
            {toast}
          </div>
        )}

        {/* identity */}
        <div className="mb-5 flex flex-wrap items-center gap-4 rounded-3xl border border-black/10 bg-white p-5">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-neutral-200/70 text-lg font-medium text-neutral-600">
            {(p.name || "You").slice(0, 2)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-2xl font-semibold">{p.name || "You"}</h2>
            <p className="truncate text-sm text-neutral-500">
              {p.email || "no email yet"} · {p.handle} · {p.timezone}
            </p>
          </div>
          <div className="flex gap-2">
            <span className="rounded-full bg-[#dfece5] px-3 py-1.5 text-sm font-medium text-[#2d7a56]">{connected} connectors live</span>
            <span className="rounded-full bg-black/5 px-3 py-1.5 text-sm font-medium text-neutral-600">{enabled} plugins on</span>
          </div>
        </div>

        {/* stat strip */}
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { k: "GitHub sync", v: p.lastSyncSha ? p.lastSyncSha : "—", s: p.lastSyncAt ? when(p.lastSyncAt) : "not synced" },
            { k: "Tokens", v: String(data.tokens.length), s: "personal access" },
            { k: "MCP tools", v: String(data.mcp.tools.length), s: "agent ready" },
            { k: "Connectors", v: `${connected}/${data.connectors.length}`, s: "connected" },
          ].map((c) => (
            <div key={c.k} className="rounded-3xl border border-black/10 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">{c.k}</p>
              <p className="mt-1 truncate text-2xl font-semibold">{c.v}</p>
              <p className="truncate text-xs text-neutral-500">{c.s}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card
            title="GitHub real-time sync"
            hint="Pull the latest commit of the repo straight into this workbench."
            action={
              <button
                onClick={sync}
                disabled={busy === "sync"}
                className="rounded-full bg-[#111] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy === "sync" ? "Syncing…" : "Sync now"}
              </button>
            }
          >
            <div className="space-y-2">
              <input
                value={form.githubRepo}
                onChange={(e) => setForm({ ...form, githubRepo: e.target.value })}
                placeholder="owner/repo"
                className="w-full rounded-2xl border border-black/15 bg-[#f6f6f4] px-3.5 py-2.5 text-[15px] outline-none"
              />
              <div className="flex gap-2">
                <input
                  value={form.githubBranch}
                  onChange={(e) => setForm({ ...form, githubBranch: e.target.value })}
                  placeholder="main"
                  className="w-28 rounded-2xl border border-black/15 bg-[#f6f6f4] px-3.5 py-2.5 text-[15px] outline-none"
                />
                <input
                  value={form.githubToken}
                  onChange={(e) => setForm({ ...form, githubToken: e.target.value })}
                  placeholder={p.githubToken ? "token saved · paste to replace" : "personal access token"}
                  className="min-w-0 flex-1 rounded-2xl border border-black/15 bg-[#f6f6f4] px-3.5 py-2.5 text-[15px] outline-none"
                />
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-[#f6f6f4] px-3.5 py-2.5">
                <span className="text-sm text-neutral-600">Auto-sync on open</span>
                <Toggle on={p.autoSync} label="Auto-sync" onChange={(v) => patch({ autoSync: v }, "auto")} />
              </div>
              <p className="text-sm text-neutral-500">
                {p.lastSyncAt
                  ? `Last sync ${when(p.lastSyncAt)} · ${p.lastSyncSha} · ${p.lastSyncMessage || "no message"}`
                  : "Not synced yet."}
              </p>
              <button onClick={saveIdentity} disabled={busy === "identity"} className="text-sm font-medium underline underline-offset-2">
                {busy === "identity" ? "Saving…" : "Save repo and token"}
              </button>
            </div>
          </Card>

          <Card title="Personal profile" hint="Shown in the sidebar and on receipts.">
            <div className="space-y-2">
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Your name"
                className="w-full rounded-2xl border border-black/15 bg-[#f6f6f4] px-3.5 py-2.5 text-[15px] outline-none"
              />
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="you@example.com"
                className="w-full rounded-2xl border border-black/15 bg-[#f6f6f4] px-3.5 py-2.5 text-[15px] outline-none"
              />
              <button onClick={saveIdentity} disabled={busy === "identity"} className="w-full rounded-2xl bg-[#111] py-2.5 text-sm font-medium text-white disabled:opacity-50">
                {busy === "identity" ? "Saving…" : "Save profile"}
              </button>
            </div>
          </Card>
        </div>

        {/* plugins */}
        <div className="mt-4">
          <Card title="Plugins" hint="Turn workbench capabilities on or off for this profile.">
            <div className="grid gap-2 sm:grid-cols-2">
              {data.plugins.map((pl) => (
                <div key={pl.id} className="flex items-start gap-3 rounded-2xl border border-black/10 bg-[#fcfcfb] p-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium">{pl.name}</p>
                    <p className="text-sm text-neutral-500">{pl.detail}</p>
                  </div>
                  <Toggle on={pl.enabled} label={pl.name} onChange={(v) => patch({ plugins: { [pl.id]: v } }, pl.id)} />
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* connectors */}
        <div className="mt-4">
          <Card title="Connectors" hint="Live status read from this deployment.">
            <div className="grid gap-2 sm:grid-cols-2">
              {data.connectors.map((c) => (
                <div key={c.id} className="flex items-center gap-3 rounded-2xl border border-black/10 bg-[#fcfcfb] p-3.5">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${c.connected ? "bg-[#2d7a56]" : "bg-neutral-300"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">{c.name}</p>
                    <p className="truncate text-sm text-neutral-500">{c.detail}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-black/5 px-2.5 py-1 text-xs text-neutral-600">{c.note}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* MCP */}
        <div className="mt-4">
          <Card
            title="MCP setup"
            hint="Copy this into Gemini (or any MCP client) so your own AI agent can run this workbench live."
            action={
              <button
                onClick={() => copyText(onboarding, "Onboarding prompt copied")}
                className="rounded-full bg-[#111] px-4 py-2 text-sm font-medium text-white"
              >
                Click to copy and onboard
              </button>
            }
          >
            <div className="space-y-3">
              <div className="rounded-2xl border border-black/10 bg-[#f6f6f4] p-3.5">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-400">Endpoint</p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate text-sm">{data.mcp.endpoint}</code>
                  <button onClick={() => copyText(data.mcp.endpoint, "Endpoint copied")} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-medium shadow-sm">
                    Copy
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-black/10 bg-[#f6f6f4] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">MCP config</p>
                  <button onClick={() => copyText(data.mcp.config, "MCP config copied")} className="rounded-full bg-white px-3 py-1.5 text-xs font-medium shadow-sm">
                    Copy
                  </button>
                </div>
                <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all text-xs leading-relaxed text-neutral-700">{data.mcp.config}</pre>
              </div>

              <div className="rounded-2xl border border-black/10 bg-[#f6f6f4] p-3.5">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-400">Personal access token</p>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={tokenLabel}
                    onChange={(e) => setTokenLabel(e.target.value)}
                    placeholder="Gemini"
                    className="min-w-0 flex-1 rounded-xl border border-black/15 bg-white px-3 py-2 text-sm outline-none"
                  />
                  <button onClick={makeToken} disabled={busy === "token"} className="rounded-xl bg-[#111] px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                    {busy === "token" ? "Creating…" : "Create token"}
                  </button>
                </div>
                {newToken && (
                  <div className="mt-2 rounded-xl border border-[#2d7a56]/30 bg-[#dfece5] p-3">
                    <p className="text-xs font-medium text-[#2d7a56]">Copy it now, it is shown once</p>
                    <div className="mt-1 flex items-center gap-2">
                      <code className="min-w-0 flex-1 break-all text-xs text-[#1d5a3e]">{newToken}</code>
                      <button onClick={() => copyText(newToken, "Token copied")} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-medium">
                        Copy
                      </button>
                    </div>
                  </div>
                )}
                <div className="mt-3 space-y-1.5">
                  {!data.tokens.length && <p className="text-sm text-neutral-500">No tokens yet. Create one to let an AI agent in.</p>}
                  {data.tokens.map((t) => (
                    <div key={t.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">
                        {t.label} · <code className="text-xs text-neutral-500">{t.prefix}…</code>
                      </span>
                      <span className="shrink-0 text-xs text-neutral-400">used {when(t.lastUsedAt)}</span>
                      <button onClick={() => revoke(t.id)} className="shrink-0 rounded-full px-2 py-1 text-xs text-neutral-500 hover:bg-black/5">
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {data.mcp.tools.map((t) => (
                  <span key={t} className="rounded-full bg-black/5 px-2.5 py-1 text-xs text-neutral-600">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
