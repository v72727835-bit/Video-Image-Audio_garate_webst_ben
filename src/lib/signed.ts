import crypto from "crypto";

/** Short-lived, HMAC-signed access tokens for media URLs, so a specific file
 *  can be shared or embedded for a limited time without a login session.
 *  The secret is derived from JWT_SECRET; no new config needed. */
function key() {
  return crypto.scryptSync(process.env.JWT_SECRET || "aioxo-dev-secret", "aioxo-signed-url", 32);
}

/** Make a `token` proving access to `path` until `exp` (unix seconds). */
export function signPath(path: string, ttlSeconds = 3600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const mac = crypto
    .createHmac("sha256", key())
    .update(`${path}:${exp}`)
    .digest("base64url");
  return `${exp}.${mac}`;
}

/** Verify a token for `path`. Returns true only if unexpired and the MAC matches. */
export function verifyPath(path: string, token: string): boolean {
  if (!token || !token.includes(".")) return false;
  const [expStr, mac] = token.split(".");
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = crypto
    .createHmac("sha256", key())
    .update(`${path}:${exp}`)
    .digest("base64url");
  try {
    return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
  } catch {
    return false;
  }
}
