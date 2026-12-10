/**
 * Viewer sign-in (Google, @uplight.com only).
 *
 * Uses only Web Crypto so the same code runs in middleware (Edge) and in
 * route handlers (Node). The session is an HMAC-signed, expiring cookie.
 */

export const VIEWER_COOKIE = "viewer_session";
export const GOOGLE_STATE_COOKIE = "g_oauth_state";
export const GOOGLE_PKCE_COOKIE = "g_oauth_pkce";
export const VIEWER_SESSION_SECONDS = 60 * 60 * 12;

export function allowedDomain(): string {
  return (process.env.ALLOWED_EMAIL_DOMAIN ?? "uplight.com").toLowerCase();
}

export function googleConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/**
 * The gate is off only in local development with no Google credentials.
 * In production it always applies (and fails closed if Google isn't configured).
 */
export function viewerGateEnabled(): boolean {
  return process.env.NODE_ENV === "production" || googleConfig() !== null;
}

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV !== "production") return "dev-only-insecure-session-secret";
  return ""; // fail closed: nothing verifies without a secret
}

const encoder = new TextEncoder();

function toB64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function hmac(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`viewer:${secret()}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return toB64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload))));
}

export type ViewerSession = { email: string; name: string; kind?: "google" | "passcode" };

/**
 * Temporary shared passcode, for use until Google sign-in is configured.
 * It stops working automatically once GOOGLE_CLIENT_ID/SECRET are set.
 */
export function passcodeMode(): boolean {
  return googleConfig() === null && Boolean(process.env.VIEWER_PASSCODE);
}

export async function createViewerToken(session: ViewerSession): Promise<string> {
  const payload = toB64Url(
    encoder.encode(JSON.stringify({ ...session, exp: Date.now() + VIEWER_SESSION_SECONDS * 1000 }))
  );
  return `${payload}.${await hmac(payload)}`;
}

export async function readViewerToken(token: string | undefined): Promise<ViewerSession | null> {
  if (!token || !secret()) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = await hmac(payload);
  // Constant-time-ish comparison of equal-length strings.
  if (expected.length !== signature.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromB64Url(payload))) as {
      email?: string;
      name?: string;
      kind?: string;
      exp?: number;
    };
    if (!data.email || !data.exp || Date.now() > data.exp) return null;
    if (data.kind === "passcode") {
      return passcodeMode() ? { email: data.email, name: "Viewer", kind: "passcode" } : null;
    }
    if (!data.email.toLowerCase().endsWith(`@${allowedDomain()}`)) return null;
    return { email: data.email, name: data.name ?? data.email };
  } catch {
    return null;
  }
}
