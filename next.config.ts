import { execSync } from "child_process";
import type { NextConfig } from "next";

function gitValue(args: string): string {
  try {
    return execSync(`git ${args}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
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
