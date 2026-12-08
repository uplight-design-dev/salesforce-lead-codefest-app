export type BuildInfo = {
  environmentLabel: string;
  freshnessLabel: string;
  builtAtLabel: string;
  commit: string;
  message: string;
};

function shortCommit(sha: string): string {
  const trimmed = sha.trim();
  if (!trimmed) return "";
  return trimmed.slice(0, 7);
}

/** Metadata for the build that is actually serving this page. */
export function getBuildInfo(now = new Date()): BuildInfo {
  const vercelEnv = process.env.VERCEL_ENV;
  const builtAt = process.env.APP_BUILD_TIME;
  const builtAtDate = builtAt ? new Date(builtAt) : now;
  const builtAtLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(builtAtDate);

  const environmentLabel =
    vercelEnv === "production"
      ? "Production"
      : vercelEnv === "preview"
        ? "Preview"
        : "Local";

  return {
    environmentLabel,
    freshnessLabel: vercelEnv ? "Deployed" : "Dev server started",
    builtAtLabel,
    commit: shortCommit(process.env.APP_GIT_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA ?? ""),
    message: (process.env.APP_GIT_COMMIT_MESSAGE ?? "").trim(),
  };
}
