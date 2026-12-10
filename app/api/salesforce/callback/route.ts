import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { exchangeCodeForTokens } from "@/lib/salesforce/client";
import { getAppUrl } from "@/lib/salesforce/config";
import { OAUTH_PKCE_COOKIE, OAUTH_STATE_COOKIE } from "@/lib/salesforce/oauth";
import { hasAdminSession } from "@/lib/admin/session";

const SETTINGS_PATH = "/settings";

/**
 * GET /api/salesforce/callback
 *
 * Step 2 of the OAuth flow (server-side only):
 * 1. Salesforce redirects here with `code` and `state` query parameters.
 * 2. Verify the state matches the httpOnly cookie set in /connect (CSRF check).
 * 3. Exchange the authorization code for access + refresh tokens using the client secret.
 * 4. Tokens are stored server-side (encrypted) so any admin session can sync.
 * 5. Redirect back to Settings. The report check runs in the browser after the page opens.
 */
export async function GET(request: NextRequest) {
  const appUrl = getAppUrl();
  const redirectWith = (params: Record<string, string>) => {
    const url = new URL(SETTINGS_PATH, appUrl);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return NextResponse.redirect(url);
  };

  if (!(await hasAdminSession())) {
    return redirectWith({ error: "Admin sign-in required to connect Salesforce." });
  }

  const searchParams = request.nextUrl.searchParams;
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  // User denied access or Salesforce returned an error.
  if (error) {
    console.error("[salesforce/callback] OAuth error:", error, errorDescription);
    return redirectWith({
      error: errorDescription ?? error,
    });
  }

  const code = searchParams.get("code");
  const state = searchParams.get("state");

  if (!code || !state) {
    return redirectWith({ error: "Missing authorization code or state parameter." });
  }

  // Verify CSRF state against the httpOnly cookie from /connect.
  const cookieStore = await cookies();
  const storedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
  const codeVerifier = cookieStore.get(OAUTH_PKCE_COOKIE)?.value;

  if (!storedState || storedState !== state) {
    return redirectWith({ error: "Invalid OAuth state. Please try connecting again." });
  }

  if (!codeVerifier) {
    return redirectWith({
      error: "Missing PKCE verifier. Please try connecting again.",
    });
  }

  try {
    // Tokens are saved to the shared server-side store by the exchange (not to a cookie).
    await exchangeCodeForTokens(code, codeVerifier);

    const response = redirectWith({ connected: "true" });
    // Clear one-time OAuth cookies on the redirect response.
    response.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });
    response.cookies.set(OAUTH_PKCE_COOKIE, "", { path: "/", maxAge: 0 });

    return response;
  } catch (tokenError) {
    const message =
      tokenError instanceof Error
        ? tokenError.message
        : "Token exchange failed.";
    console.error("[salesforce/callback]", message);
    return redirectWith({ error: message });
  }
}
