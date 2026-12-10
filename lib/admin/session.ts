/**
 * Admin sessions.
 *
 * Previously the password ("uplightiq") was hard-coded in source and the cookie
 * value was the constant string "authenticated", so anyone could forge it with
 * devtools. Now: the password lives in ADMIN_PASSWORD, and the cookie is an
 * HMAC-signed, expiring token that can't be forged without SESSION_SECRET.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getSessionSecret } from "@/lib/storage/crypto";

export const ADMIN_SESSION_COOKIE = "admin_session";

/** Admin usernames (case-insensitive). Override with ADMIN_USERS="a@x.com,b@x.com". */
const DEFAULT_ADMIN_USERS = ["admin", "jackson.deloria@uplight.com", "jacob.newbauer@uplight.com"];

export function getAdminUsers(): string[] {
  const fromEnv = process.env.ADMIN_USERS?.split(",").map((u) => u.trim().toLowerCase()).filter(Boolean);
  return fromEnv?.length ? fromEnv : DEFAULT_ADMIN_USERS.map((u) => u.toLowerCase());
}

const SESSION_SECONDS = 60 * 60 * 8;

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_SECONDS,
};

function adminPassword(): string | null {
  const configured = process.env.ADMIN_PASSWORD;
  if (configured) return configured;
  // Local development convenience only; production fails closed.
  return process.env.NODE_ENV !== "production" ? "uplightiq" : null;
}

/** True when admin login can work at all (production needs ADMIN_PASSWORD). */
export function isAdminLoginConfigured(): boolean {
  return adminPassword() !== null;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function isValidAdminCredentials(username: string, password: string): boolean {
  const expected = adminPassword();
  if (!expected) return false;
  const isKnownUser = getAdminUsers().includes(username.trim().toLowerCase());
  // Always run the password comparison so timing doesn't reveal valid usernames.
  const passwordOk = safeEqual(password, expected);
  return isKnownUser && passwordOk;
}

function sign(payload: string): string {
  return createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
}

function createSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({ u: username.trim().toLowerCase(), exp: Date.now() + SESSION_SECONDS * 1000 })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readSessionToken(token: string | undefined): { username: string } | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature || !safeEqual(signature, sign(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u?: string; exp?: number };
    if (!data.u || !data.exp || Date.now() > data.exp) return null;
    return getAdminUsers().includes(data.u) ? { username: data.u } : null;
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<{ username: string } | null> {
  const cookieStore = await cookies();
  return readSessionToken(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
}

export async function hasAdminSession(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}

export function setAdminSessionOnResponse(response: NextResponse, username: string): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, createSessionToken(username), COOKIE_OPTIONS);
}

export function clearAdminSessionOnResponse(response: NextResponse): void {
  response.cookies.delete(ADMIN_SESSION_COOKIE);
}
