import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agents, messages, searchLog, watchlist } from "@/db/schema";
import { PORTALS } from "@/lib/portals";
import { getProfile, verifyToken } from "@/lib/profile";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type JsonRpcId = string | number | null;
type RpcRequest = { jsonrpc?: string; id?: JsonRpcId; method?: string; params?: Record<string, unknown> };

const SERVER_INFO = { name: "nspace-workbench", version: "1.0.0" };

const TOOLS = [
  {
    name: "workbench_stats",
    description: "Live counts for the workbench: messages, searches, watched applicants, verified applicants.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_agents",
    description: "List the agents in this workspace with their last message and running state.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "send_message",
    description: "Send a message to an agent and let it run. Omit agentId to use the first agent.",
    inputSchema: {
      type: "object",
      properties: { agentId: { type: "string" }, content: { type: "string" } },
      required: ["content"],
      additionalProperties: false,
    },
  },
  {
    name: "list_watchlist",
    description: "List visa watchlist applicants with country, status and last check time.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "check_applicant",
    description: "Run a real browser check of one applicant against their official portal. Slow (up to 60s).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "add_applicant",
    description: "Add an applicant to the visa watchlist.",
    inputSchema: {
      type: "object",
      properties: { applicant: { type: "string" }, countryCode: { type: "string" }, email: { type: "string" }, mode: { type: "string" } },
      required: ["applicant", "countryCode"],
      additionalProperties: false,
    },
  },
  {
    name: "list_portals",
    description: "List the official visa portals this workbench checks, with authority and URL.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "get_profile",
    description: "Read the personal profile: GitHub sync state, enabled plugins, connector status.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

function originOf(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "real-time-ai-agent.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

async function callTool(name: string, args: Record<string, unknown>, origin: string) {
  switch (name) {
    case "workbench_stats": {
      const [msg, searches, watched, verified] = await Promise.all([
        db.select({ n: sql<number>`count(*)::int` }).from(messages),
        db.select({ n: sql<number>`count(*)::int` }).from(searchLog),
        db.select({ n: sql<number>`count(*)::int` }).from(watchlist),
        db.select({ n: sql<number>`count(*)::int` }).from(watchlist).where(sql`status = 'verified'`),
      ]);
      return {
        messages: msg[0]?.n ?? 0,
        searches: searches[0]?.n ?? 0,
        watched: watched[0]?.n ?? 0,
        verified: verified[0]?.n ?? 0,
        at: new Date().toISOString(),
      };
    }
    case "list_agents": {
      const rows = await db.select().from(agents).orderBy(desc(agents.updatedAt));
      return rows.map((a) => ({ id: a.id, name: a.name, role: a.role, updatedAt: a.updatedAt }));
    }
    case "send_message": {
      const content = String(args.content ?? "").trim();
      if (!content) throw new Error("content is required");
      let agentId = String(args.agentId ?? "").trim();
      if (!agentId) {
        const rows = await db.select().from(agents).orderBy(desc(agents.updatedAt)).limit(1);
        agentId = rows[0]?.id ?? "";
      }
      if (!agentId) throw new Error("No agent found. Create one in the workbench first.");
      const res = await fetch(`${origin}/api/agents/${agentId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(body.error ?? `send failed (${res.status})`));
      return { ok: true, agentId, messageId: (body.message as { id?: string } | undefined)?.id ?? null };
    }
    case "list_watchlist": {
      const rows = await db.select().from(watchlist).orderBy(desc(watchlist.createdAt));
      return rows.map((r) => ({
        id: r.id,
        applicant: r.applicant,
        country: r.country,
        countryCode: r.countryCode,
        status: r.status,
        approved: r.approved,
        portalUrl: r.portalUrl,
        lastCheckedAt: r.lastCheckedAt,
      }));
    }
    case "check_applicant": {
      const id = String(args.id ?? "").trim();
      if (!id) throw new Error("id is required");
      const res = await fetch(`${origin}/api/watchlist/${id}/check`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(body.error ?? `check failed (${res.status})`));
      return body.result ?? body;
    }
    case "add_applicant": {
      const res = await fetch(`${origin}/api/watchlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicant: args.applicant,
          countryCode: args.countryCode,
          email: args.email,
          mode: args.mode,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(body.error ?? `add failed (${res.status})`));
      return body.applicant ?? body;
    }
    case "list_portals": {
      const q = String(args.query ?? "").toLowerCase().trim();
      const rows = q
        ? PORTALS.filter((p) => p.country.toLowerCase().includes(q) || p.code.toLowerCase().includes(q))
        : PORTALS;
      return rows.map((p) => ({ code: p.code, country: p.country, authority: p.authority, url: p.url }));
    }
    case "get_profile": {
      const p = await getProfile();
      return {
        name: p.name,
        email: p.email,
        handle: p.handle,
        timezone: p.timezone,
        githubRepo: p.githubRepo,
        githubBranch: p.githubBranch,
        autoSync: p.autoSync,
        plugins: p.plugins,
        lastSyncAt: p.lastSyncAt,
        lastSyncSha: p.lastSyncSha,
        lastSyncMessage: p.lastSyncMessage,
      };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export async function GET(req: Request) {
  const origin = originOf(req);
  return NextResponse.json({
    server: SERVER_INFO,
    transport: "http-json-rpc",
    endpoint: `${origin}/api/mcp`,
    auth: "Authorization: Bearer <personal access token from your profile>",
    tools: TOOLS.map((t) => t.name),
  });
}

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  const row = await verifyToken(token);
  if (!row) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Invalid or revoked token. Create one in Profile → Personal access token." } },
      { status: 401 },
    );
  }

  const body = (await req.json().catch(() => null)) as RpcRequest | RpcRequest[] | null;
  if (!body) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const origin = originOf(req);

  async function handle(rpc: RpcRequest) {
    const id = rpc.id ?? null;
    try {
      switch (rpc.method) {
        case "initialize":
          return {
            jsonrpc: "2.0",
            id,
            result: {
              protocolVersion: "2025-06-18",
              capabilities: { tools: { listChanged: false } },
              serverInfo: SERVER_INFO,
            },
          };
        case "notifications/initialized":
        case "notifications/cancelled":
          return null;
        case "ping":
          return { jsonrpc: "2.0", id, result: {} };
        case "tools/list":
          return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
        case "tools/call": {
          const params = (rpc.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
          const name = String(params.name ?? "");
          const args = params.arguments ?? {};
          try {
            const out = await callTool(name, args, origin);
            return {
              jsonrpc: "2.0",
              id,
              result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], isError: false },
            };
          } catch (err) {
            return {
              jsonrpc: "2.0",
              id,
              result: {
                content: [{ type: "text", text: err instanceof Error ? err.message : "Tool failed" }],
                isError: true,
              },
            };
          }
        }
        default:
          return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${rpc.method}` } };
      }
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: err instanceof Error ? err.message : "Internal error" },
      };
    }
  }

  if (Array.isArray(body)) {
    const out = await Promise.all(body.map(handle));
    return NextResponse.json(out.filter(Boolean));
  }
  const out = await handle(body);
  if (!out) return new NextResponse(null, { status: 202 });
  return NextResponse.json(out);
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    },
  });
}
