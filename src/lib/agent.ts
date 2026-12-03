import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { agents, messages } from "@/db/schema";
import { getSetting } from "@/lib/settings";
import * as browser from "@/lib/browser";

type Run = {
  running: boolean;
  abort: boolean;
  waiting: (() => void) | null;
  cardId: string | null;
};

const g = globalThis as typeof globalThis & { __agentRuns?: Map<string, Run> };
const runs = (g.__agentRuns ??= new Map<string, Run>());

export function getRunState(agentId: string) {
  const r = runs.get(agentId);
  return { running: !!r?.running, waiting: !!r?.waiting };
}

export function isRunning(agentId: string) {
  return !!runs.get(agentId)?.running;
}

export function stopRun(agentId: string) {
  const r = runs.get(agentId);
  if (!r) return;
  r.abort = true;
  r.waiting?.();
}

export function resumeRun(agentId: string) {
  const r = runs.get(agentId);
  if (!r?.waiting) return false;
  r.waiting();
  return true;
}

/* ---------- db helpers ---------- */

async function addMessage(agentId: string, role: string, content: string, meta: Record<string, unknown> = {}) {
  const [row] = await db.insert(messages).values({ agentId, role, content, meta }).returning();
  await db.update(agents).set({ updatedAt: new Date() }).where(eq(agents.id, agentId));
  return row;
}

async function patchMessage(id: string, patch: { content?: string; meta?: Record<string, unknown> }) {
  const [cur] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
  if (!cur) return;
  await db
    .update(messages)
    .set({
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      meta: { ...cur.meta, ...(patch.meta ?? {}) },
    })
    .where(eq(messages.id, id));
}

/* ---------- LLM ---------- */

type ChatMsg = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};

async function llmConfig() {
  const [apiKey, baseUrl, model] = await Promise.all([
    getSetting("LLM_API_KEY"),
    getSetting("LLM_BASE_URL"),
    getSetting("LLM_MODEL"),
  ]);
  return { apiKey, baseUrl: (baseUrl || "https://api.openai.com/v1").replace(/\/+$/, ""), model: model || "gpt-4o-mini" };
}

export async function llm(msgs: ChatMsg[], tools?: unknown[]): Promise<ChatMsg> {
  const { apiKey, baseUrl, model } = await llmConfig();
  if (!apiKey) throw new Error("NO_LLM_KEY");
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: msgs,
      ...(tools ? { tools, tool_choice: "auto" } : {}),
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`LLM error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { choices: { message: ChatMsg }[] };
  return json.choices[0].message;
}

/* ---------- Exa ---------- */

export async function exaSearch(query: string, numResults = 5) {
  const key = await getSetting("EXA_API_KEY");
  if (!key) return "Exa search is not configured. Ask the user to add an Exa API key in Settings.";
  const res = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: { "x-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      query,
      type: "auto",
      numResults: Math.min(Math.max(numResults, 1), 10),
      contents: { text: { maxCharacters: 1200 } },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) return `Exa error ${res.status}: ${(await res.text()).slice(0, 300)}`;
  const json = (await res.json()) as {
    results?: { title?: string; url: string; publishedDate?: string; text?: string }[];
  };
  const out = (json.results ?? []).map(
    (r, i) =>
      `${i + 1}. ${r.title || r.url}\n   ${r.url}${r.publishedDate ? ` (${r.publishedDate.slice(0, 10)})` : ""}\n   ${(r.text || "").replace(/\s+/g, " ").slice(0, 900)}`,
  );
  return out.length ? out.join("\n\n") : "No results.";
}

/* ---------- tools ---------- */

const TOOLS = [
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web with Exa. Returns titles, URLs and text excerpts. Use for research and finding pages.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" }, num_results: { type: "number" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_goto",
      description: "Open a URL in the live browser (the user watches it in real time). Returns a text snapshot of the page.",
      parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_click",
      description: "Click an interactive element by its numeric id from the latest snapshot.",
      parameters: { type: "object", properties: { id: { type: "number" } }, required: ["id"] },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_type",
      description: "Type text into an input by id. Set submit=true to press Enter afterwards.",
      parameters: {
        type: "object",
        properties: { id: { type: "number" }, text: { type: "string" }, submit: { type: "boolean" } },
        required: ["id", "text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_scroll",
      description: "Scroll the page up or down and get a fresh snapshot.",
      parameters: { type: "object", properties: { direction: { type: "string", enum: ["up", "down"] } }, required: ["direction"] },
    },
  },
  {
    type: "function",
    function: { name: "browser_back", description: "Go back one page.", parameters: { type: "object", properties: {} } },
  },
  {
    type: "function",
    function: {
      name: "ask_human",
      description:
        "Hand the browser to the user when you need them to do something you cannot (sign in, solve a captcha, 2FA, approve). Pauses until they click 'I'm done'. Never ask for passwords in chat.",
      parameters: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] },
    },
  },
];

const TOOL_LABELS: Record<string, (a: Record<string, unknown>) => string> = {
  web_search: (a) => `Searching the web for “${String(a.query ?? "")}”`,
  browser_goto: (a) => `Opening ${String(a.url ?? "")}`,
  browser_click: (a) => `Clicking element ${String(a.id ?? "")}`,
  browser_type: (a) => `Typing “${String(a.text ?? "").slice(0, 40)}”`,
  browser_scroll: (a) => `Scrolling ${String(a.direction ?? "down")}`,
  browser_back: () => "Going back",
  ask_human: () => "Waiting for you",
};

async function ensureCard(agentId: string, run: Run, title: string) {
  await browser.getSession(agentId);
  if (run.cardId) return run.cardId;
  const row = await addMessage(agentId, "computer", title, { status: "working" });
  run.cardId = row.id;
  return row.id;
}

function waitForHuman(run: Run) {
  return new Promise<void>((resolve) => {
    run.waiting = () => {
      run.waiting = null;
      resolve();
    };
  });
}

async function execTool(agentId: string, run: Run, name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "web_search":
      return exaSearch(String(args.query ?? ""), Number(args.num_results ?? 5));
    case "browser_goto":
      await ensureCard(agentId, run, "Browsing the web");
      return browser.goto(agentId, String(args.url ?? ""));
    case "browser_click":
      await ensureCard(agentId, run, "Browsing the web");
      return browser.click(agentId, Number(args.id));
    case "browser_type":
      await ensureCard(agentId, run, "Browsing the web");
      return browser.typeInto(agentId, Number(args.id), String(args.text ?? ""), !!args.submit);
    case "browser_scroll":
      await ensureCard(agentId, run, "Browsing the web");
      return browser.scroll(agentId, args.direction === "up" ? "up" : "down");
    case "browser_back":
      await ensureCard(agentId, run, "Browsing the web");
      return browser.back(agentId);
    case "ask_human": {
      const id = await ensureCard(agentId, run, "Browsing the web");
      await patchMessage(id, { content: String(args.reason ?? "I need your help."), meta: { status: "action_needed" } });
      await waitForHuman(run);
      await patchMessage(id, { content: "Browsing the web", meta: { status: "working" } });
      if (run.abort) return "The user stopped the task.";
      return `The user finished their action. Current page:\n${await browser.snapshot(agentId)}`;
    }
    default:
      return `Unknown tool ${name}`;
  }
}

/* ---------- main loop ---------- */

function systemPrompt(name: string, role: string) {
  return `You are "${name}", an autonomous AI agent inside a chat app. ${role}
Today is ${new Date().toISOString().slice(0, 10)}.

You can search the web (web_search, powered by Exa) and operate a real browser the user can watch live (browser_* tools). Work step by step:
- Prefer web_search for research; open pages in the browser when you need to read, interact with, or sign in to a site.
- After each browser action you get a text snapshot with numbered interactive elements; use those ids.
- If a site needs a login, captcha or 2FA, call ask_human with a short instruction. Never ask for passwords in chat.
- Be concise and direct. Cite source URLs for facts you found. Report what you actually did; never invent results.
- When finished, reply with a short final answer (no tool call).`;
}

async function autoRename(agentId: string, firstUserText: string) {
  try {
    const out = await llm([
      { role: "system", content: "Give a 2-3 word title (Title Case, no quotes, no punctuation) for an agent that handles this task." },
      { role: "user", content: firstUserText.slice(0, 500) },
    ]);
    const name = (out.content || "").replace(/["'.\n]/g, "").trim().slice(0, 40);
    if (!name) return;
    await db.update(agents).set({ name }).where(eq(agents.id, agentId));
    await addMessage(agentId, "system", `Renamed to ${name}`);
  } catch {
    /* ignore */
  }
}

export function startRun(agentId: string) {
  if (isRunning(agentId)) return false;
  const run: Run = { running: true, abort: false, waiting: null, cardId: null };
  runs.set(agentId, run);
  void runAgent(agentId, run)
    .catch(async (e) => {
      const msg = (e as Error).message;
      const text =
        msg === "NO_LLM_KEY"
          ? "I need an LLM API key before I can think. Open Settings (gear icon) and add one — any OpenAI-compatible provider works."
          : `Something went wrong: ${msg}`;
      await addMessage(agentId, "assistant", text, { error: true }).catch(() => {});
    })
    .finally(async () => {
      if (run.cardId) {
        const shot = await browser.screenshotBase64(agentId).catch(() => null);
        await patchMessage(run.cardId, { meta: { status: "done", shot: shot ?? undefined } }).catch(() => {});
      }
      run.running = false;
      run.waiting = null;
    });
  return true;
}

async function runAgent(agentId: string, run: Run) {
  const [agent] = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1);
  if (!agent) return;

  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.agentId, agentId)))
    .orderBy(desc(messages.createdAt))
    .limit(40);
  const history = rows.reverse().filter((m) => m.role === "user" || (m.role === "assistant" && !m.meta.error));

  const userCount = history.filter((m) => m.role === "user").length;
  if (agent.name === "New agent" && userCount === 1) {
    void autoRename(agentId, history.find((m) => m.role === "user")?.content ?? "");
  }

  const convo: ChatMsg[] = [
    { role: "system", content: systemPrompt(agent.name, agent.role) },
    ...history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
  ];

  for (let step = 0; step < 18; step++) {
    if (run.abort) {
      await addMessage(agentId, "system", "Stopped");
      return;
    }
    const out = await llm(convo, TOOLS);
    if (!out.tool_calls?.length) {
      await addMessage(agentId, "assistant", out.content?.trim() || "Done.");
      return;
    }
    if (out.content?.trim()) await addMessage(agentId, "assistant", out.content.trim());
    convo.push({ role: "assistant", content: out.content ?? null, tool_calls: out.tool_calls });

    for (const tc of out.tool_calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function.arguments || "{}");
      } catch {
        /* keep empty */
      }
      const label = (TOOL_LABELS[tc.function.name] ?? (() => tc.function.name))(args);
      const row =
        tc.function.name === "ask_human"
          ? null
          : await addMessage(agentId, "tool", label, { tool: tc.function.name, status: "running" });
      let result: string;
      try {
        result = await execTool(agentId, run, tc.function.name, args);
        if (row) await patchMessage(row.id, { meta: { status: "done" } });
      } catch (e) {
        result = `Tool error: ${(e as Error).message}`;
        if (row) await patchMessage(row.id, { meta: { status: "error" } });
      }
      convo.push({ role: "tool", tool_call_id: tc.id, content: result.slice(0, 7000) });
      if (run.abort) break;
    }
  }
  await addMessage(agentId, "assistant", "I reached my step limit for this task. Tell me if you want me to keep going.");
}

/* ---------- seed ---------- */

const SEED = [
  { name: "Sales Outbound", color: "#f5a03a", role: "You research target accounts and prospects and draft concise, personalised outreach." },
  { name: "Research Scout", color: "#3b82f6", role: "You do deep web research and return sourced, structured findings." },
  { name: "Inbox Manager", color: "#6a5df0", role: "You help triage email and web inboxes, drafting replies for the user's approval." },
  { name: "Chief", color: "#5bbfa8", role: "You are a generalist chief of staff: plan, research, browse and get things done." },
];

export async function seedIfEmpty() {
  const existing = await db.select({ id: agents.id }).from(agents).limit(1);
  if (existing.length) return;
  for (const [i, a] of SEED.entries()) {
    await db.insert(agents).values({ ...a, updatedAt: new Date(Date.now() - i * 1000) });
  }
}

export const AGENT_COLORS = ["#5bbfa8", "#f5a03a", "#6a5df0", "#a259f0", "#3b82f6", "#f07a2a", "#ec5b8c"];

