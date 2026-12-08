import { Badge } from "@/components/ui/badge";
import { getBuildInfo } from "@/lib/build-info";

export function BuildStamp() {
  const info = getBuildInfo();

  return (
    <div className="rounded-2xl border border-border bg-white px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">This build</p>
        <Badge className="bg-surface text-muted">{info.environmentLabel}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">
        {info.freshnessLabel} {info.builtAtLabel}
      </p>
      {info.commit && (
        <p className="mt-1 truncate text-xs text-muted">
          <span className="font-mono">{info.commit}</span>
          {info.message ? ` · ${info.message}` : ""}
        </p>
      )}
    </div>
  );
}
