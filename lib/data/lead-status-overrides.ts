/**
 * Lead status edits from the admin lightbox, kept in the shared store so every
 * visitor sees them (the old JSON-file approach vanished on Vercel).
 */

import { kvGet, kvSet } from "@/lib/storage/kv";
import type { Lead, LeadStatus } from "@/lib/types/lead";

const OVERRIDES_KEY = "lead-status-overrides";

export type StatusOverrides = Record<string, LeadStatus>;

export async function getStatusOverrides(): Promise<StatusOverrides> {
  try {
    return (await kvGet<StatusOverrides>(OVERRIDES_KEY)) ?? {};
  } catch {
    return {};
  }
}

export async function setStatusOverrides(updates: StatusOverrides): Promise<StatusOverrides> {
  const next = { ...(await getStatusOverrides()), ...updates };
  await kvSet(OVERRIDES_KEY, next);
  return next;
}

export async function applyStatusOverrides(leads: Lead[]): Promise<Lead[]> {
  const overrides = await getStatusOverrides();
  if (Object.keys(overrides).length === 0) return leads;

  return leads.map((lead) => {
    const status = overrides[lead.id];
    return status && status !== lead.status ? { ...lead, status } : lead;
  });
}
