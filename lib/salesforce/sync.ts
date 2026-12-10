/**
 * Admin-triggered sync: Salesforce report -> shared snapshot.
 */

import { fetchEngagedContactsFromSalesforce } from "./reports";
import { appendSyncLog, saveSnapshot, type SalesforceSnapshot } from "./snapshot";

let running = false;

export type SyncOutcome =
  | { ok: true; snapshot: Omit<SalesforceSnapshot, "leads">; leadCount: number; durationMs: number }
  | { ok: false; error: string };

export async function runSalesforceSync(triggeredBy: string): Promise<SyncOutcome> {
  if (running) return { ok: false, error: "A sync is already running. Give it a minute." };
  running = true;
  const started = Date.now();

  try {
    const result = await fetchEngagedContactsFromSalesforce();
    if (!result) {
      throw new Error("Salesforce isn't connected (or no report ID is set). Connect Salesforce first.");
    }
    if (result.leads.length === 0) {
      throw new Error(
        "The Salesforce report returned no rows, so the existing data was left untouched. Check the report's filters."
      );
    }

    const snapshot: SalesforceSnapshot = {
      leads: result.leads,
      reportName: result.reportName,
      reportId: result.reportId,
      syncedAt: new Date().toISOString(),
      syncedBy: triggeredBy,
      touchCount: result.touchCount,
      reportComplete: result.reportComplete,
    };
    await saveSnapshot(snapshot);

    const durationMs = Date.now() - started;
    await appendSyncLog({
      at: snapshot.syncedAt,
      by: triggeredBy,
      ok: true,
      leadCount: result.leads.length,
      durationMs,
      message: result.reportComplete
        ? `Synced ${result.leads.length} leads from ${result.reportName}.`
        : `Synced ${result.leads.length} leads, but Salesforce cut the report at its row limit.`,
    });

    const { leads: _leads, ...meta } = snapshot;
    void _leads;
    return { ok: true, snapshot: meta, leadCount: result.leads.length, durationMs };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed.";
    console.error("[salesforce/sync]", message);
    await appendSyncLog({ at: new Date().toISOString(), by: triggeredBy, ok: false, message }).catch(() => {});
    return { ok: false, error: message };
  } finally {
    running = false;
  }
}
