import { execSync } from "child_process";
import type { NextConfig } from "next";

function gitValue(args: string): string {
  try {
    return execSync(`git ${args}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

/**
 * Who may frame this app (the Uplight Labs site). Comma-separated origins in
 * EMBED_ALLOWED_ORIGINS; the defaults cover uplight.com subdomains, Lovable
 * previews and local dev. Everyone else is blocked from framing it.
 */
const frameAncestors = (
  process.env.EMBED_ALLOWED_ORIGINS ??
  "https://*.uplight.com https://uplight.com https://*.lovable.app https://*.lovableproject.com http://localhost:*"
)
  .split(/[\s,]+/)
  .filter(Boolean)
  .join(" ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: `frame-ancestors 'self' ${frameAncestors}` },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  env: {
    // Frozen when `next build` or `next dev` starts, so Settings can show this running build.
    APP_BUILD_TIME: new Date().toISOString(),
    APP_GIT_COMMIT:
      process.env.VERCEL_GIT_COMMIT_SHA || gitValue("rev-parse --short HEAD"),
    APP_GIT_COMMIT_MESSAGE:
      process.env.VERCEL_GIT_COMMIT_MESSAGE || gitValue("log -1 --pretty=%s"),
  },
};

export default nextConfig;
