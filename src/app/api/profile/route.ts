import { NextResponse } from "next/server";
import { connectorStatus, getProfile, listTokens, PLUGIN_CATALOG, updateProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

function originOf(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "real-time-ai-agent.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

function mcpConfig(origin: string) {
  return `{
  "mcpServers": {
    "nspace-workbench": {
      "httpUrl": "${origin}/api/mcp",
      "headers": { "Authorization": "Bearer <YOUR_TOKEN>" }
    }
  }
}`;
}

export async function GET(req: Request) {
  const origin = originOf(req);
  const p = await getProfile();
  const [tokens, connectors] = await Promise.all([listTokens(), connectorStatus(p, origin)]);
  const safe = { ...p, githubToken: p.githubToken ? "saved" : "" };
  return NextResponse.json({
    profile: safe,
    plugins: PLUGIN_CATALOG.map((pl) => ({ ...pl, enabled: p.plugins?.[pl.id] ?? false })),
    connectors,
    tokens: tokens.map((t) => ({
      id: t.id,
      label: t.label,
      prefix: t.prefix,
      createdAt: t.createdAt,
      lastUsedAt: t.lastUsedAt,
    })),
    mcp: {
      endpoint: `${origin}/api/mcp`,
      config: mcpConfig(origin),
      tools: [
        "workbench_stats",
        "list_agents",
        "send_message",
        "list_watchlist",
        "check_applicant",
        "add_applicant",
        "list_portals",
        "get_profile",
      ],
    },
  });
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.plugins && typeof body.plugins === "object") {
    const p = await getProfile();
    body.plugins = { ...(p.plugins ?? {}), ...(body.plugins as Record<string, boolean>) };
  }
  const row = await updateProfile(body);
  return NextResponse.json({ profile: { ...row, githubToken: row.githubToken ? "saved" : "" } });
}
