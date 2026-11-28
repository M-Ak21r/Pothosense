import { createHash } from "node:crypto";

export const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ACCOUNT_ATTEMPTS = 5;
const MAX_IP_ATTEMPTS = 30;
const BUCKET_CLEANUP_INTERVAL_MS = 60 * 1000;

type AttemptBucket = {
  attempts: number;
  resetAt: number;
};

type RateLimitResult =
  | { allowed: true; retryAfterSeconds: 0 }
  | { allowed: false; retryAfterSeconds: number };

const buckets = new Map<string, AttemptBucket>();
let nextCleanupAt = 0;

function accountKey(email: string): string {
  const digest = createHash("sha256").update(email).digest("hex");
  return `account:${digest}`;
}

function cleanupExpiredBuckets(now: number): void {
  if (now < nextCleanupAt) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  nextCleanupAt = now + BUCKET_CLEANUP_INTERVAL_MS;
}

function getBucket(key: string, now: number): AttemptBucket {
  const current = buckets.get(key);
  if (current && current.resetAt > now) return current;

  const bucket = { attempts: 0, resetAt: now + LOGIN_RATE_LIMIT_WINDOW_MS };
  buckets.set(key, bucket);
  return bucket;
}

export function consumeLoginAttempt(
  email: string,
  clientIp: string,
  now = Date.now(),
): RateLimitResult {
  cleanupExpiredBuckets(now);

  const accountBucket = getBucket(accountKey(email), now);
  const ipBucket = getBucket(`ip:${clientIp}`, now);
  const blockedBuckets: AttemptBucket[] = [];
  if (accountBucket.attempts >= MAX_ACCOUNT_ATTEMPTS) blockedBuckets.push(accountBucket);
  if (ipBucket.attempts >= MAX_IP_ATTEMPTS) blockedBuckets.push(ipBucket);

  if (blockedBuckets.length > 0) {
    const resetAt = Math.max(...blockedBuckets.map((bucket) => bucket.resetAt));
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    };
  }

  accountBucket.attempts += 1;
  ipBucket.attempts += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearAccountLoginAttempts(email: string): void {
  buckets.delete(accountKey(email));
}

export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",", 1)[0].trim();
  if (forwardedFor && forwardedFor.length <= 64) return forwardedFor;

  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp && realIp.length <= 64 ? realIp : "unknown";
}
