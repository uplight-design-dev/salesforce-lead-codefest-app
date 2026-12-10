"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";

type SyncStatus = {
  storage: "redis" | "file" | "none";
  connected: boolean;
  snapshot: {
    syncedAt: string;
    syncedBy: string;
    reportName: string;
    leadCount: number;
    touchCount: number;
    reportComplete: boolean;
  } | null;
  log: { at: string; by: string; ok: boolean; message: string }[];
};

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

/** Admin-only: shows the last sync and lets an admin publish fresh Salesforce data. */
export function SalesforceSyncPanel() {
  const router = useRouter();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/sync", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not load sync status.");
      setStatus(body as SyncStatus);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load sync status.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function sync() {
    setSyncing(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/sync", { method: "POST" });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error ?? "Sync failed.");
      setResult({
        ok: true,
        message: `Published ${body.leadCount} leads in ${(body.durationMs / 1000).toFixed(1)}s. Everyone now sees this data.`,
      });
      await load();
      router.refresh();
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : "Sync failed." });
      await load();
    } finally {
      setSyncing(false);
    }
  }

  const snapshot = status?.snapshot;

  return (
    <div className="mt-4 rounded-xl border border-border bg-surface/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Publish Salesforce data to the site</p>
          <p className="mt-0.5 text-xs text-muted">
            Pulls the report once and stores it, so visitors see the data without touching Salesforce.
          </p>
        </div>
        <button
          type="button"
          onClick={sync}
          disabled={syncing || !status?.connected || status.storage === "none"}
          className="inline-flex items-center gap-2 rounded-full bg-uplight-blue px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-uplight-navy disabled:cursor-not-allowed disabled:opacity-50"
        >
          {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {syncing ? "Syncing…" : "Sync from Salesforce"}
        </button>
      </div>

      {loadError && <p className="mt-3 text-sm text-red-700">{loadError}</p>}

      {status?.storage === "none" && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          No storage is configured. Add an Upstash Redis database to this Vercel project, then redeploy.
        </p>
      )}
      {status && !status.connected && status.storage !== "none" && (
        <p className="mt-3 text-sm text-muted">Connect Salesforce above first, then sync.</p>
      )}

      {result && (
        <p
          className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${
            result.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
          }`}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          {result.message}
        </p>
      )}

      <div className="mt-3 text-sm">
        {snapshot ? (
          <>
            <p>
              <span className="font-medium">Live on the site:</span> {snapshot.leadCount} leads from{" "}
              {snapshot.reportName}, synced {when(snapshot.syncedAt)} by {snapshot.syncedBy}.
            </p>
            {!snapshot.reportComplete && (
              <p className="mt-2 flex items-start gap-2 text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Salesforce cut this report at its API row limit (2,000 rows). Narrow the report&apos;s
                filters so every row comes through.
              </p>
            )}
          </>
        ) : (
          status && <p className="text-muted">Nothing synced yet — visitors currently see the backup file.</p>
        )}
      </div>

      {status && status.log.length > 0 && (
        <details className="mt-3 text-xs text-muted">
          <summary className="cursor-pointer select-none font-medium">Recent syncs</summary>
          <ul className="mt-2 space-y-1">
            {status.log.slice(0, 8).map((entry) => (
              <li key={entry.at + entry.message}>
                {entry.ok ? "✓" : "✕"} {when(entry.at)} — {entry.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
