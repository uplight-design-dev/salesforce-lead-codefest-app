import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/salesforce/config";
import { VIEWER_COOKIE } from "@/lib/auth/viewer";
import { ADMIN_SESSION_COOKIE } from "@/lib/admin/session";

export async function GET() {
  const response = NextResponse.redirect(new URL("/login", getAppUrl()));
  response.cookies.delete(VIEWER_COOKIE);
  response.cookies.delete(ADMIN_SESSION_COOKIE);
  return response;
}
