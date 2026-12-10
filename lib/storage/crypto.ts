/** AES-256-GCM helpers for secrets at rest (the Salesforce refresh token). Server-only. */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV !== "production") return "dev-only-insecure-session-secret";
  throw new Error("SESSION_SECRET is not set (needs 16+ characters). Set it in Vercel env vars.");
}

function key(): Buffer {
  return createHash("sha256").update(`enc:${getSessionSecret()}`).digest();
}

export function encryptString(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decryptString(payload: string): string {
  const [iv, tag, data] = payload.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
