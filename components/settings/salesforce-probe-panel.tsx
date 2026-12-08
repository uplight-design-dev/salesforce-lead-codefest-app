"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import type { ProbeCheck, ProbeCheckStatus, SalesforceProbeResult } from "@/lib/salesforce/probe";

const STATUS_STYLES: Record<ProbeCheckStatus, string> = {
  ok: "bg-uplight-green/20 text-emerald-800",
  empty: "bg-amber-100 text-amber-900",
  missing: "bg-amber-100 text-amber-900",
  forbidden: "bg-red-100 text-red-800",
  error: "bg-red-100 text-red-800",
  not_configured: "bg-surface text-muted",
};

const STATUS_LABELS: Record<ProbeCheckStatus, string> = {
  ok: "Pulled",
  empty: "Empty",
  missing: "Not found",
  forbidden: "No access",
  error: "Failed",
  not_configured: "Not configured",
};

function ProbeRow({ check }: { check: ProbeCheck }) {
  return (
    <div className="rounded-lg border border-border bg-white px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{check.label}</p>
          <p className="mt-1 text-xs text-muted">{check.detail}</p>
        </div>
        <Badge className={`shrink-0 ${STATUS_STYLES[check.status]}`}>
          {STATUS_LABELS[check.status]}
          {typeof check.count === "number" ? ` · ${check.count}` : ""}
        </Badge>
      </div>
    </div>
  );
}

export function SalesforceProbePanel({ enabled }: { enabled: boolean }) {
  const [probe, setProbe] = useState<SalesforceProbeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    fetch("/api/salesforce/probe")
      .then(async (response) => {
        const body = (await response.json()) as {
          probe?: SalesforceProbeResult;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(body.error ?? "Salesforce check failed.");
        }
        return body.probe ?? null;
      })
      .then((result) => {
        if (!cancelled) setProbe(result);
      })
      .catch((fetchError: unknown) => {
        if (!cancelled) {
          setError(fetchError instanceof Error ? fetchError.message : "Salesforce check failed.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="mt-4 rounded-lg border border-border bg-surface/60 p-4">
      <p className="text-sm font-medium">What this connection can pull</p>
      {loading && (
        <p className="mt-1 text-xs text-muted">Checking the report in the background…</p>
      )}
      {error && <p className="mt-2 text-xs text-red-800">{error}</p>}
      {probe && (
        <>
          <p className="mt-1 text-xs text-muted break-all">Instance: {probe.instanceUrl}</p>
          <div className="mt-3 space-y-2">
            <ProbeRow check={probe.report} />
            <ProbeRow check={probe.leads} />
          </div>
          {!probe.dashboardReady && (
            <p className="mt-3 text-xs text-amber-800">
              The dashboard keeps using the backup CSV until this report returns detail rows.
              A report with more than a million campaign members will time out. Save a filtered
              copy, then refresh.
            </p>
          )}
        </>
      )}
    </div>
  );
}
