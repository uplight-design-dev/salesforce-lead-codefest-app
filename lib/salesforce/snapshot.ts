/**
 * The synced Salesforce snapshot.
 *
 * An admin presses "Sync" -> we run the Salesforce report once, build leads,
 * and store the result here. Every visitor then reads this snapshot; nobody
 * except the sync job ever talks to Salesforce.
 */

import { kvGet, kvSet } from "@/lib/storage/kv";
import type { Lead } from "@/lib/types/lead";

const SNAPSHOT_KEY = "sf-snapshot";
const SYNC_LOG_KEY = "sf-sync-log";

export type SalesforceSnapshot = {
  leads: Lead[];
  reportName: string;
  reportId: string;
  /** ISO timestamp of the sync that produced this snapshot. */
  syncedAt: string;
  syncedBy: string;
  /** Raw report rows read from Salesforce (before collapsing touches into leads). */
  touchCount: number;
  /** False when Salesforce says the report returned only part of its rows (2,000-row API cap). */
  reportComplete: boolean;
};

export type SyncLogEntry = {
  at: string;
  by: string;
  ok: boolean;
  message: string;
  leadCount?: number;
  durationMs?: number;
};

export async function getSnapshot(): Promise<SalesforceSnapshot | null> {
  return kvGet<SalesforceSnapshot>(SNAPSHOT_KEY);
}

export async function saveSnapshot(snapshot: SalesforceSnapshot): Promise<void> {
  await kvSet(SNAPSHOT_KEY, snapshot);
}

export async function getSyncLog(): Promise<SyncLogEntry[]> {
  return (await kvGet<SyncLogEntry[]>(SYNC_LOG_KEY)) ?? [];
}

export async function appendSyncLog(entry: SyncLogEntry): Promise<void> {
  const log = await getSyncLog();
  await kvSet(SYNC_LOG_KEY, [entry, ...log].slice(0, 20));
}
