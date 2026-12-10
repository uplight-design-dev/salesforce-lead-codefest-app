/**
 * Tiny server-side key/value store shared by every visitor.
 *
 * Why this exists: Vercel serverless functions have no durable disk, and the
 * old code kept Salesforce tokens in the *admin's browser cookie*, so nobody
 * else could ever see Salesforce data. Anything that must outlive a request or
 * be visible to everyone (the synced snapshot, the Salesforce refresh token,
 * lead status overrides) goes through here.
 *
 * Backends (no extra npm packages — plain fetch):
 *  - Upstash Redis REST (provisioned from the Vercel Marketplace). Reads
 *    KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/TOKEN.
 *  - Local JSON files in .data/kv for `npm run dev` when no Redis is set.
 *
 * Values are gzipped and split into <=400KB chunks so large snapshots stay
 * under Upstash's request size limit.
 */

import fs from "fs";
import path from "path";
import { gunzipSync, gzipSync } from "zlib";

const CHUNK_CHARS = 400_000;

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export function storageBackend(): "redis" | "file" | "none" {
  if (redisConfig()) return "redis";
  // Vercel's filesystem is read-only/ephemeral, so files are not a real store there.
  if (process.env.VERCEL) return "none";
  return "file";
}

async function redis(command: (string | number)[]): Promise<unknown> {
  const config = redisConfig();
  if (!config) throw new Error("Redis is not configured.");
  const response = await fetch(config.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const body = (await response.json()) as { result?: unknown; error?: string };
  if (!response.ok || body.error) {
    throw new Error(`Storage request failed: ${body.error ?? response.status}`);
  }
  return body.result;
}

function filePath(key: string): string {
  return path.join(process.cwd(), ".data", "kv", `${key.replace(/[^a-zA-Z0-9_.-]/g, "_")}.json`);
}

function encode(value: unknown): string[] {
  const packed = gzipSync(Buffer.from(JSON.stringify(value), "utf8")).toString("base64");
  const chunks: string[] = [];
  for (let i = 0; i < packed.length; i += CHUNK_CHARS) chunks.push(packed.slice(i, i + CHUNK_CHARS));
  return chunks.length ? chunks : [""];
}

function decode<T>(chunks: string[]): T {
  const json = gunzipSync(Buffer.from(chunks.join(""), "base64")).toString("utf8");
  return JSON.parse(json) as T;
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const backend = storageBackend();
  if (backend === "none") {
    throw new Error("Storage is not configured. Add an Upstash Redis database to this Vercel project.");
  }
  try {
    if (backend === "file") {
      const file = filePath(key);
      if (!fs.existsSync(file)) return null;
      return JSON.parse(fs.readFileSync(file, "utf8")) as T;
    }
    const count = Number(await redis(["GET", `${key}:n`]));
    if (!count) return null;
    const chunks: string[] = [];
    for (let i = 0; i < count; i++) {
      chunks.push(String((await redis(["GET", `${key}:${i}`])) ?? ""));
    }
    return decode<T>(chunks);
  } catch (error) {
    console.error(`[kv] read failed for "${key}":`, error);
    throw error;
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const backend = storageBackend();
  if (backend === "none") {
    throw new Error("Storage is not configured. Add an Upstash Redis database to this Vercel project.");
  }
  if (backend === "file") {
    const file = filePath(key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value), "utf8");
    return;
  }
  const chunks = encode(value);
  // Write chunks first, flip the chunk count last, so readers never see a half-written value.
  for (let i = 0; i < chunks.length; i++) await redis(["SET", `${key}:${i}`, chunks[i]]);
  await redis(["SET", `${key}:n`, chunks.length]);
}

export async function kvDelete(key: string): Promise<void> {
  const backend = storageBackend();
  if (backend === "file") {
    fs.rmSync(filePath(key), { force: true });
    return;
  }
  if (backend === "redis") {
    const count = Number(await redis(["GET", `${key}:n`])) || 0;
    const keys = [`${key}:n`, ...Array.from({ length: count }, (_, i) => `${key}:${i}`)];
    await redis(["DEL", ...keys]);
  }
}
