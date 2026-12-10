import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin/session";
import { getSnapshot, getSyncLog } from "@/lib/salesforce/snapshot";
import { runSalesforceSync } from "@/lib/salesforce/sync";
import { hasActiveConnection } from "@/lib/salesforce/token-store";
import { storageBackend } from "@/lib/storage/kv";

export const dynamic = "force-dynamic";
// A big report plus contact lookups can take a while; Vercel allows up to 300s with Fluid compute.
export const maxDuration = 300;

/** Sync status for the admin panel: last snapshot meta, connection, recent runs. */
export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const [snapshot, log, connected] = await Promise.all([
      getSnapshot(),
      getSyncLog(),
      hasActiveConnection(),
    ]);
    return NextResponse.json({
      storage: storageBackend(),
      connected,
      snapshot: snapshot
        ? {
            syncedAt: snapshot.syncedAt,
            syncedBy: snapshot.syncedBy,
            reportName: snapshot.reportName,
            leadCount: snapshot.leads.length,
            touchCount: snapshot.touchCount,
            reportComplete: snapshot.reportComplete,
          }
        : null,
      log,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not read sync status." },
      { status: 500 }
    );
  }
}

/** Run a sync now: pull the Salesforce report and publish it for every visitor. */
export async function POST() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const outcome = await runSalesforceSync(session.username);
  return NextResponse.json(outcome, { status: outcome.ok ? 200 : 502 });
}
