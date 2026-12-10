import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/salesforce/config";
import { generateCodeChallenge, generateCodeVerifier } from "@/lib/salesforce/pkce";
import { GOOGLE_PKCE_COOKIE, GOOGLE_STATE_COOKIE, allowedDomain, googleConfig } from "@/lib/auth/viewer";

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 60 * 10,
  path: "/",
};

/** Step 1: send the browser to Google, hinting the Uplight Workspace domain. */
export async function GET(request: Request) {
  const config = googleConfig();
  if (!config) {
    return NextResponse.redirect(new URL("/login?error=not_configured", getAppUrl()));
  }

  const next = new URL(request.url).searchParams.get("next") ?? "/";
  const state = `${randomBytes(24).toString("hex")}|${next.startsWith("/") && !next.startsWith("//") ? next : "/"}`;
  const verifier = generateCodeVerifier();

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", `${getAppUrl()}/api/auth/google/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", generateCodeChallenge(verifier));
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("hd", allowedDomain());
  url.searchParams.set("prompt", "select_account");

  const response = NextResponse.redirect(url);
  response.cookies.set(GOOGLE_STATE_COOKIE, state, cookieOptions);
  response.cookies.set(GOOGLE_PKCE_COOKIE, verifier, cookieOptions);
  return response;
}
