import crypto from "crypto";

// Provider keys saved from the admin panel are encrypted at rest with
// AES-256-GCM. The key is derived from JWT_SECRET, so a database leak alone
// does not expose them. Values written before this existed (plain text) are
// still read correctly and get re-encrypted the next time they are saved.
const PREFIX = "enc:v1:";

function key() {
  const secret = process.env.JWT_SECRET || "lumina-dev-secret-change-me";
  return crypto.scryptSync(secret, "aivideocreat-config", 32);
}

export function encryptSecret(plain: string): string {
  if (!plain) return "";
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64");
}

export function decryptSecret(stored: string): string {
  if (!stored) return "";
  if (!stored.startsWith(PREFIX)) return stored; // legacy plain value
  try {
    const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const d = crypto.createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
  } catch {
    return ""; // wrong JWT_SECRET or corrupted — treat as not set
  }
}

export function isEncrypted(stored: string) {
  return stored.startsWith(PREFIX);
}
