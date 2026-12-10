import { NextResponse, type NextRequest } from "next/server";
import { VIEWER_COOKIE, readViewerToken, viewerGateEnabled } from "@/lib/auth/viewer";

/**
 * Everything except the sign-in page, the Google auth routes and static assets
 * requires a signed-in @uplight.com Google account.
 */
export async function middleware(request: NextRequest) {
  if (!viewerGateEnabled()) return NextResponse.next();

  const session = await readViewerToken(request.cookies.get(VIEWER_COOKIE)?.value);
  if (session) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in with your Uplight Google account." }, { status: 401 });
  }

  const login = new URL("/login", request.url);
  const returnTo = request.nextUrl.pathname + request.nextUrl.search;
  if (returnTo !== "/") login.searchParams.set("next", returnTo);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/((?!login|api/auth/|_next/static|_next/image|favicon|icon\\.png|top-gradient\\.png|logo/|og-image\\.jpg).*)",
  ],
};
