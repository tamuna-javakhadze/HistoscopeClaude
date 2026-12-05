// Two-factor authentication: TOTP (RFC 6238) codes from authenticator apps + one-time recovery codes.
// Built on node:crypto only. The TOTP secret is encrypted in the database with AES-256-GCM.
import { createHmac, randomBytes, createCipheriv, createDecipheriv, createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ISSUER = "HistoScope";
const STEP_SECONDS = 30;
const DIGITS = 6;
const WINDOW = 1; // accept the previous/next 30-second code too (clock drift)

/* ---------- Base32 (RFC 4648), the format authenticator apps use for secrets ---------- */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/* ---------- TOTP ---------- */
export const newSecret = () => base32Encode(randomBytes(20)); // 160 bits, as RFC 4226 recommends

function hotp(secretBuf, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", secretBuf).update(msg).digest();
  const offset = h[h.length - 1] & 15;
  const bin = (h.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return String(bin).padStart(DIGITS, "0");
}

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

export function totp(secret, step = currentStep()) {
  return hotp(base32Decode(secret), step);
}

/**
 * Check a 6-digit code. Returns the matching time step, or null.
 * `lastStep` is the step of the last code this user used: codes can't be replayed.
 */
export function verifyTotp(secret, code, lastStep = -1) {
  const digits = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const key = base32Decode(secret);
  const now = currentStep();
  for (let step = now - WINDOW; step <= now + WINDOW; step++) {
    if (step <= lastStep) continue;
    const expected = Buffer.from(hotp(key, step));
    if (timingSafeEqual(expected, Buffer.from(digits))) return step;
  }
  return null;
}

export function otpauthURL(secret, accountName) {
  const label = encodeURIComponent(`${ISSUER}:${accountName}`);
  const params = new URLSearchParams({ secret, issuer: ISSUER, algorithm: "SHA1", digits: String(DIGITS), period: String(STEP_SECONDS) });
  return `otpauth://totp/${label}?${params}`;
}

/* ---------- Encrypting secrets at rest ----------
   Key comes from the TOTP_KEY env var (64 hex chars) or a key file created on first run,
   kept next to the database (and git-ignored with it). A stolen database alone can't reveal secrets. */
const here = dirname(fileURLToPath(import.meta.url));
const KEY_FILE = process.env.TOTP_KEY_FILE || join(dirname(process.env.DB_PATH || join(here, "data", "x")), "totp.key");

function loadKey() {
  if (process.env.TOTP_KEY) return Buffer.from(process.env.TOTP_KEY, "hex");
  if (!existsSync(KEY_FILE)) {
    mkdirSync(dirname(KEY_FILE), { recursive: true });
    writeFileSync(KEY_FILE, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return Buffer.from(readFileSync(KEY_FILE, "utf8").trim(), "hex");
}
const KEY = loadKey();
if (KEY.length !== 32) throw new Error("TOTP key must be 32 bytes (64 hex characters).");

export function encryptSecret(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", KEY, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decryptSecret(stored) {
  const [, iv, tag, data] = stored.split(":");
  const decipher = createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/* ---------- Recovery codes ----------
   10 codes like "7KQ4-M2XP-9DTA", shown once; the database keeps only their SHA-256. */
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O, 1/I

export function newRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(12);
    const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
  });
}

export const normaliseRecoveryCode = (code) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const hashRecoveryCode = (code) => createHash("sha256").update(normaliseRecoveryCode(code)).digest("hex");
