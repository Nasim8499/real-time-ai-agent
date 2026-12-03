import { NextResponse } from "next/server";
import { getProfile, syncGitHub } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function POST() {
  const p = await getProfile();
  try {
    const row = await syncGitHub(p);
    return NextResponse.json({
      ok: true,
      lastSyncAt: row.lastSyncAt,
      sha: row.lastSyncSha,
      message: row.lastSyncMessage,
      repo: row.githubRepo,
      branch: row.githubBranch,
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Sync failed" }, { status: 400 });
  }
}
