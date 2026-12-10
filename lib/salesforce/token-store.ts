/**
 * Server-side Salesforce connection storage.
 *
 * The OAuth tokens used to live in the admin's own browser cookie, so the
 * connection only worked for that one person on that one browser. Tokens now
 * live in the shared store (refresh token encrypted at rest), which is what
 * lets any admin session run a sync and keeps viewers out of Salesforce.
 */

import { decryptString, encryptString } from "@/lib/storage/crypto";
import { kvDelete, kvGet, kvSet } from "@/lib/storage/kv";

const TOKENS_KEY = "sf-tokens";

/** Salesforce sessions typically last ~2h when expires_in is omitted from the token response. */
export const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 7200;

export type SalesforceTokens = {
  accessToken: string;
  refreshToken: string;
  instanceUrl: string;
  /** Salesforce `issued_at` — milliseconds since Unix epoch. */
  issuedAt: number;
  /** Access-token lifetime in seconds (Salesforce usually omits it; default 2h). */
  expiresIn: number;
  /** When an admin last completed OAuth. */
  connectedAt?: number;
};

type StoredTokens = Omit<SalesforceTokens, "refreshToken"> & { refreshTokenEnc: string };

export async function saveTokens(tokens: SalesforceTokens): Promise<void> {
  const { refreshToken, ...rest } = tokens;
  const stored: StoredTokens = {
    ...rest,
    refreshTokenEnc: refreshToken ? encryptString(refreshToken) : "",
  };
  await kvSet(TOKENS_KEY, stored);
}

export async function getTokens(): Promise<SalesforceTokens | null> {
  const stored = await kvGet<StoredTokens>(TOKENS_KEY);
  if (!stored?.accessToken || !stored.instanceUrl) return null;
  let refreshToken = "";
  try {
    refreshToken = stored.refreshTokenEnc ? decryptString(stored.refreshTokenEnc) : "";
  } catch {
    // SESSION_SECRET changed — the stored refresh token is unreadable; admin must reconnect.
    return null;
  }
  const { refreshTokenEnc: _unused, ...rest } = stored;
  void _unused;
  return { ...rest, refreshToken };
}

export async function clearTokens(): Promise<void> {
  await kvDelete(TOKENS_KEY);
}

/**
 * True when a Salesforce connection is stored. A refresh token means the
 * connection is durable even if the short-lived access token has expired.
 */
export async function hasActiveConnection(): Promise<boolean> {
  try {
    const tokens = await getTokens();
    if (!tokens) return false;
    if (tokens.refreshToken) return true;
    return Date.now() < tokens.issuedAt + tokens.expiresIn * 1000;
  } catch {
    return false;
  }
}
