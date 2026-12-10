import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/salesforce/config";
import {
  GOOGLE_PKCE_COOKIE,
  GOOGLE_STATE_COOKIE,
  VIEWER_COOKIE,
  VIEWER_SESSION_SECONDS,
  allowedDomain,
  createViewerToken,
  googleConfig,
} from "@/lib/auth/viewer";

/** Step 2: exchange the code, then accept only verified @uplight.com accounts. */
export async function GET(request: NextRequest) {
  const appUrl = getAppUrl();
  const fail = (code: string) => {
    const response = NextResponse.redirect(new URL(`/login?error=${code}`, appUrl));
    response.cookies.delete(GOOGLE_STATE_COOKIE);
    response.cookies.delete(GOOGLE_PKCE_COOKIE);
    return response;
  };

  const config = googleConfig();
  if (!config) return fail("not_configured");

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail("denied");

  const code = params.get("code");
  const state = params.get("state");
  const storedState = request.cookies.get(GOOGLE_STATE_COOKIE)?.value;
  const verifier = request.cookies.get(GOOGLE_PKCE_COOKIE)?.value;
  if (!code || !state || !storedState || state !== storedState || !verifier) return fail("state");

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: `${appUrl}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    if (!tokenResponse.ok) {
      console.error("[auth/google] token exchange failed:", tokenResponse.status);
      return fail("exchange");
    }

    // The ID token came straight from Google over TLS in this server-to-server call,
    // so its claims can be trusted without re-verifying the signature.
    const { id_token } = (await tokenResponse.json()) as { id_token?: string };
    const claims = JSON.parse(Buffer.from((id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as {
      email?: string;
      email_verified?: boolean;
      hd?: string;
      name?: string;
      aud?: string;
    };

    const domain = allowedDomain();
    const email = (claims.email ?? "").toLowerCase();
    if (
      claims.aud !== config.clientId ||
      !claims.email_verified ||
      !email.endsWith(`@${domain}`) ||
      claims.hd?.toLowerCase() !== domain
    ) {
      return fail("domain");
    }

    const next = state.split("|")[1] ?? "/";
    const response = NextResponse.redirect(new URL(next.startsWith("/") && !next.startsWith("//") ? next : "/", appUrl));
    response.cookies.set(VIEWER_COOKIE, await createViewerToken({ email, name: claims.name ?? email }), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: VIEWER_SESSION_SECONDS,
    });
    response.cookies.delete(GOOGLE_STATE_COOKIE);
    response.cookies.delete(GOOGLE_PKCE_COOKIE);
    return response;
  } catch (error) {
    console.error("[auth/google] callback error:", error);
    return fail("exchange");
  }
}
