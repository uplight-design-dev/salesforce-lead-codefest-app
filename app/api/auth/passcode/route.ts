import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/salesforce/config";
import { VIEWER_COOKIE, VIEWER_SESSION_SECONDS, createViewerToken, passcodeMode } from "@/lib/auth/viewer";

/** Temporary shared-passcode sign-in (only active while Google sign-in is not configured). */
export async function POST(request: Request) {
  const appUrl = getAppUrl();
  const form = await request.formData();
  const attempt = String(form.get("passcode") ?? "");
  const nextRaw = String(form.get("next") ?? "/");
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";
  const expected = process.env.VIEWER_PASSCODE ?? "";

  const a = Buffer.from(attempt);
  const b = Buffer.from(expected);
  const ok = passcodeMode() && a.length === b.length && timingSafeEqual(a, b);

  if (!ok) {
    await new Promise((resolve) => setTimeout(resolve, 800)); // slow down guessing
    return NextResponse.redirect(new URL("/login?error=passcode", appUrl), 303);
  }

  const response = NextResponse.redirect(new URL(next, appUrl), 303);
  response.cookies.set(
    VIEWER_COOKIE,
    await createViewerToken({ email: "viewer@passcode", name: "Viewer", kind: "passcode" }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: VIEWER_SESSION_SECONDS,
    }
  );
  return response;
}
