import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { watchlist } from "@/db/schema";
import { getSetting } from "@/lib/settings";
import * as browser from "@/lib/browser";
import { findPortal } from "@/lib/portals";

export type CheckResult = {
  ok: boolean;
  mode: string;
  portalUrl: string;
  title?: string;
  url?: string;
  snippet?: string;
  exa?: { title: string; url: string; text: string }[];
  shot?: string;
  checkedAt: string;
  ms: number;
  error?: string;
};

const sessionKey = (id: string) => `wl_${id}`;

async function exaLookup(country: string, portalUrl: string) {
  const key = await getSetting("EXA_API_KEY");
  if (!key) return { results: [] as { title: string; url: string; text: string }[], note: "no-exa-key" };
  try {
    const res = await fetch("https://api.exa.ai/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: JSON.stringify({
        query: `${country} work visa application status official portal requirements`,
        numResults: 3,
        contents: { text: { maxCharacters: 500 } },
      }),
    });
    if (!res.ok) return { results: [], note: `exa-${res.status}` };
    const data = (await res.json()) as { results?: { title?: string; url?: string; text?: string }[] };
    const results = (data.results ?? []).map((r) => ({
      title: r.title ?? "",
      url: r.url ?? "",
      text: (r.text ?? "").replace(/\s+/g, " ").slice(0, 300),
    }));
    return { results, note: `exa-ok (${portalUrl ? "portal known" : "portal unknown"})` };
  } catch (e) {
    return { results: [], note: `exa-error: ${(e as Error).message}` };
  }
}

/** Open the applicant's official portal in the live browser and record what came back. */
export async function checkApplicant(id: string): Promise<CheckResult> {
  const started = Date.now();
  const [row] = await db.select().from(watchlist).where(eq(watchlist.id, id)).limit(1);
  if (!row) throw new Error("Applicant not found");
  const portal = findPortal(row.countryCode);
  const portalUrl = row.portalUrl || portal?.url || "";

  await db.update(watchlist).set({ status: "checking", updatedAt: new Date() }).where(eq(watchlist.id, id));

  const exa = row.mode === "exa" ? await exaLookup(row.country, portalUrl) : { results: [], note: "browser-use" };

  let result: CheckResult = {
    ok: false,
    mode: row.mode,
    portalUrl,
    exa: exa.results,
    checkedAt: new Date().toISOString(),
    ms: 0,
  };

  if (!portalUrl) {
    result.error = "No official portal URL for this country.";
  } else {
    try {
      const key = sessionKey(id);
      const s = await browser.getSession(key);
      await s.page.goto(portalUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
      await s.page.waitForTimeout(1200).catch(() => {});
      const info = await s.page.evaluate(() => ({
        title: document.title,
        url: location.href,
        text: (document.body?.innerText ?? "").replace(/\s+/g, " ").slice(0, 400),
      }));
      const shot = await browser.screenshotBase64(key);
      result = {
        ...result,
        ok: true,
        title: info.title,
        url: info.url,
        snippet: info.text,
        shot: shot ?? undefined,
      };
    } catch (e) {
      result.error = (e as Error).message;
    }
  }

  result.ms = Date.now() - started;
  await db
    .update(watchlist)
    .set({
      status: result.ok ? "verified" : "error",
      result: result as unknown as Record<string, unknown>,
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(watchlist.id, id));
  return result;
}

/** Check every pending applicant, newest first, inside one function budget. */
export async function checkAll(budgetMs = 45_000) {
  const rows = await db.select().from(watchlist).orderBy(sql`${watchlist.createdAt} desc`).limit(6);
  const started = Date.now();
  const out: { id: string; applicant: string; ok: boolean; status: string }[] = [];
  for (const r of rows) {
    if (Date.now() - started > budgetMs) {
      out.push({ id: r.id, applicant: r.applicant, ok: false, status: "skipped" });
      continue;
    }
    try {
      const res = await checkApplicant(r.id);
      out.push({ id: r.id, applicant: r.applicant, ok: res.ok, status: res.ok ? "verified" : "error" });
    } catch (e) {
      out.push({ id: r.id, applicant: r.applicant, ok: false, status: `error: ${(e as Error).message}` });
    }
  }
  return out;
}

export { sessionKey };
