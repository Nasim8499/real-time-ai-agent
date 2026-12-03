import type { Browser, BrowserContext, CDPSession, Page } from "playwright-core";

// playwright-core is loaded lazily: importing it at module scope breaks the
// serverless bundle for every route that only needs the DB.
type ChromiumMod = typeof import("playwright-core");
let chromiumMod: Promise<ChromiumMod> | null = null;
function loadChromium(): Promise<ChromiumMod> {
  chromiumMod ??= import("playwright-core");
  return chromiumMod;
}

export const VIEWPORT = { width: 1280, height: 800 };

export type Session = {
  agentId: string;
  context: BrowserContext;
  page: Page;
  cdp: CDPSession | null;
  lastFrame: string | null;
  subs: Set<(frame: string) => void>;
  closed: boolean;
  lastUsed: number;
};

const g = globalThis as typeof globalThis & {
  __pwBrowser?: Promise<Browser> | null;
  __pwSessions?: Map<string, Session>;
  __pwReaper?: NodeJS.Timeout;
};

const sessions = (g.__pwSessions ??= new Map<string, Session>());

const SERVERLESS = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

/** Resolve a Chromium binary: explicit path, else the serverless build. */
async function resolveChromium(): Promise<{ path?: string; args: string[] }> {
  if (process.env.CHROMIUM_PATH) return { path: process.env.CHROMIUM_PATH, args: [] };
  if (SERVERLESS) {
    try {
      const mod: any = await import("@sparticuz/chromium");
      const pkg = mod.default ?? mod;
      const path = await pkg.executablePath();
      return { path, args: pkg.args ?? [] };
    } catch (e) {
      console.error("serverless chromium unavailable", e);
    }
  }
  return { args: [] };
}

async function getBrowser(): Promise<Browser> {
  if (!g.__pwBrowser) {
    g.__pwBrowser = resolveChromium()
      .then(async ({ path, args }) => {
        const { chromium } = await loadChromium();
        return chromium.launch({
          headless: true,
          executablePath: path,
          args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", ...args],
        });
      })
      .then((b) => {
        b.on("disconnected", () => {
          g.__pwBrowser = null;
          for (const s of sessions.values()) s.closed = true;
          sessions.clear();
        });
        return b;
      })
      .catch((e) => {
        g.__pwBrowser = null;
        throw e;
      });
  }
  return g.__pwBrowser;
}

async function attach(s: Session, page: Page) {
  if (s.cdp) {
    try {
      await s.cdp.send("Page.stopScreencast");
      await s.cdp.detach();
    } catch {
      /* page may be gone */
    }
  }
  s.page = page;
  const cdp = await s.context.newCDPSession(page);
  s.cdp = cdp;
  cdp.on("Page.screencastFrame", (ev) => {
    s.lastFrame = ev.data;
    for (const fn of s.subs) fn(ev.data);
    cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 60,
    maxWidth: VIEWPORT.width,
    maxHeight: VIEWPORT.height,
    everyNthFrame: 1,
  });
}

function startReaper() {
  if (g.__pwReaper) return;
  g.__pwReaper = setInterval(() => {
    const now = Date.now();
    for (const [id, s] of sessions) {
      if (now - s.lastUsed > 20 * 60 * 1000) void closeSession(id);
    }
  }, 60_000);
  g.__pwReaper.unref();
}

/** How many browser sessions this instance is currently holding open. */
export function liveSessions(): number {
  let n = 0;
  for (const s of sessions.values()) if (!s.closed) n++;
  return n;
}

export function peekSession(agentId: string): Session | undefined {
  const s = sessions.get(agentId);
  return s && !s.closed ? s : undefined;
}

export async function getSession(agentId: string): Promise<Session> {
  const existing = peekSession(agentId);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing;
  }
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  });
  const page = await context.newPage();
  const s: Session = {
    agentId,
    context,
    page,
    cdp: null,
    lastFrame: null,
    subs: new Set(),
    closed: false,
    lastUsed: Date.now(),
  };
  sessions.set(agentId, s);
  context.on("page", (p) => {
    attach(s, p).catch(() => {});
    p.on("close", () => {
      const rest = context.pages();
      if (rest.length && s.page === p) attach(s, rest[rest.length - 1]).catch(() => {});
    });
  });
  context.on("close", () => {
    s.closed = true;
    sessions.delete(agentId);
  });
  await attach(s, page);
  await page.goto("about:blank").catch(() => {});
  startReaper();
  return s;
}

export async function closeSession(agentId: string) {
  const s = sessions.get(agentId);
  if (!s) return;
  s.closed = true;
  sessions.delete(agentId);
  await s.context.close().catch(() => {});
}

export async function screenshotBase64(agentId: string): Promise<string | null> {
  const s = peekSession(agentId);
  if (!s) return null;
  try {
    const buf = await s.page.screenshot({ type: "jpeg", quality: 45 });
    return buf.toString("base64");
  } catch {
    return s.lastFrame;
  }
}

/* ---------- safety ---------- */

export function validateUrl(raw: string): URL {
  let input = raw.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(input)) input = "https://" + input;
  const u = new URL(input);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http(s) URLs are allowed");
  const h = u.hostname.toLowerCase();
  const privateHost =
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".internal") ||
    h === "0.0.0.0" ||
    h === "[::1]" ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h);
  if (privateHost) throw new Error("Private/local addresses are blocked");
  return u;
}

/* ---------- actions for the agent ---------- */

async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded", { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(700);
}

export async function snapshot(agentId: string): Promise<string> {
  const s = await getSession(agentId);
  await settle(s.page);
  try {
    const data = await s.page.evaluate(() => {
      document.querySelectorAll("[data-agent-id]").forEach((e) => e.removeAttribute("data-agent-id"));
      const els = Array.from(
        document.querySelectorAll(
          'a[href],button,input,textarea,select,[role="button"],[role="link"],[contenteditable="true"]',
        ),
      ) as HTMLElement[];
      let n = 0;
      const items: string[] = [];
      for (const el of els) {
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        if (r.width < 2 || r.height < 2 || st.visibility === "hidden" || st.display === "none") continue;
        if (r.bottom < 0 || r.top > window.innerHeight * 2.5) continue;
        n++;
        el.setAttribute("data-agent-id", String(n));
        const label = (
          el.getAttribute("aria-label") ||
          el.innerText ||
          el.getAttribute("placeholder") ||
          el.getAttribute("value") ||
          el.getAttribute("name") ||
          el.getAttribute("title") ||
          ""
        )
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 80);
        const tag = el.tagName.toLowerCase();
        const type = el.getAttribute("type");
        items.push(
          `[${n}] ${tag}${type ? `(${type})` : ""} "${label}"` +
            (tag === "a" ? ` -> ${(el.getAttribute("href") || "").slice(0, 90)}` : ""),
        );
        if (n >= 60) break;
      }
      const text = (document.body?.innerText || "").replace(/\n{2,}/g, "\n").slice(0, 3000);
      return { title: document.title, url: location.href, text, items };
    });
    return `URL: ${data.url}\nTitle: ${data.title}\n\nVisible text:\n${data.text}\n\nInteractive elements (use the number as "id"):\n${data.items.join("\n") || "(none)"}`;
  } catch (e) {
    return `Could not read page: ${(e as Error).message}`;
  }
}

export async function goto(agentId: string, url: string) {
  const u = validateUrl(url);
  const s = await getSession(agentId);
  await s.page.goto(u.toString(), { waitUntil: "domcontentloaded", timeout: 25000 }).catch((e) => {
    if (!/Timeout/i.test(String(e))) throw e;
  });
  return snapshot(agentId);
}

export async function click(agentId: string, id: number) {
  const s = await getSession(agentId);
  await s.page.locator(`[data-agent-id="${id}"]`).first().click({ timeout: 6000 });
  return snapshot(agentId);
}

export async function typeInto(agentId: string, id: number, text: string, submit: boolean) {
  const s = await getSession(agentId);
  const loc = s.page.locator(`[data-agent-id="${id}"]`).first();
  await loc.click({ timeout: 6000 });
  await loc.fill(text, { timeout: 6000 }).catch(async () => {
    await s.page.keyboard.type(text, { delay: 15 });
  });
  if (submit) await s.page.keyboard.press("Enter");
  return snapshot(agentId);
}

export async function scroll(agentId: string, direction: "up" | "down") {
  const s = await getSession(agentId);
  await s.page.mouse.wheel(0, direction === "down" ? 700 : -700);
  return snapshot(agentId);
}

export async function back(agentId: string) {
  const s = await getSession(agentId);
  await s.page.goBack({ timeout: 8000 }).catch(() => {});
  return snapshot(agentId);
}

/* ---------- human takeover input ---------- */

export type InputEvent =
  | { type: "click"; x: number; y: number }
  | { type: "move"; x: number; y: number }
  | { type: "scroll"; dy: number }
  | { type: "type"; text: string }
  | { type: "key"; key: string }
  | { type: "navigate"; url: string };

export async function sendInput(agentId: string, ev: InputEvent) {
  const s = peekSession(agentId);
  if (!s) throw new Error("No active browser session");
  s.lastUsed = Date.now();
  const p = s.page;
  switch (ev.type) {
    case "click":
      await p.mouse.click(ev.x * VIEWPORT.width, ev.y * VIEWPORT.height);
      break;
    case "move":
      await p.mouse.move(ev.x * VIEWPORT.width, ev.y * VIEWPORT.height);
      break;
    case "scroll":
      await p.mouse.wheel(0, Math.max(-2000, Math.min(2000, ev.dy)));
      break;
    case "type":
      await p.keyboard.type(ev.text.slice(0, 2000), { delay: 8 });
      break;
    case "key":
      await p.keyboard.press(ev.key.slice(0, 40));
      break;
    case "navigate": {
      const u = validateUrl(ev.url);
      await p.goto(u.toString(), { waitUntil: "domcontentloaded", timeout: 25000 }).catch(() => {});
      break;
    }
  }
}

/** Ops check: can this deployment launch Chromium at all? */
export async function selftest(): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    const b = await getBrowser();
    return { ok: true, version: b.version() };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
