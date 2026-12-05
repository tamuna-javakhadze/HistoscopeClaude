// Password hashing, sessions and a tiny rate limiter.
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { sessions, users, challenges } from "./db.js";

const scryptAsync = promisify(scrypt);
const KEY_LEN = 64;

export const SESSION_COOKIE = "hs_session";
const SHORT_SESSION_DAYS = 1;   // without "remember me"
const LONG_SESSION_DAYS = 30;   // with "remember me" or right after sign-up

/* ---------- Passwords (scrypt + random salt) ---------- */
export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await scryptAsync(password, salt, KEY_LEN);
  return `scrypt$${salt}$${key.toString("hex")}`;
}

export async function verifyPassword(password, stored) {
  const [, salt, keyHex] = stored.split("$");
  const key = await scryptAsync(password, salt, KEY_LEN);
  const expected = Buffer.from(keyHex, "hex");
  return expected.length === key.length && timingSafeEqual(expected, key);
}

/** Used when the login name does not exist, so the response takes as long as a real check. */
const DUMMY_HASH = await hashPassword(randomBytes(12).toString("hex"));
export const verifyDummy = (password) => verifyPassword(password, DUMMY_HASH);

/* ---------- Sessions ----------
   The browser gets a random token in an HttpOnly cookie; the database only stores its SHA-256,
   so a leaked database file can't be used to log in. */
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const sqliteDate = (d) => d.toISOString().replace("T", " ").slice(0, 19);

export function startSession(res, userId, remember = true) {
  const token = randomBytes(32).toString("base64url");
  const days = remember ? LONG_SESSION_DAYS : SHORT_SESSION_DAYS;
  const expires = new Date(Date.now() + days * 864e5);
  sessions.create(sha256(token), userId, sqliteDate(expires));
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(remember ? { expires } : {}), // no expiry = cookie disappears when the browser closes
  });
}

export function endSession(req, res) {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) sessions.delete(sha256(token));
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

function readCookie(req, name) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Hash of the current request's session token (used to keep this session when logging out others). */
export function currentTokenHash(req) {
  const token = readCookie(req, SESSION_COOKIE);
  return token ? sha256(token) : null;
}

/* ---------- 2FA login challenges ----------
   After a correct password, users with 2FA get a short-lived challenge token instead of a session.
   It is only good for 5 minutes and 5 code attempts. */
const CHALLENGE_MINUTES = 5;
export const MAX_CHALLENGE_ATTEMPTS = 5;

export function createChallenge(userId, remember) {
  const token = randomBytes(32).toString("base64url");
  challenges.create(sha256(token), userId, remember, sqliteDate(new Date(Date.now() + CHALLENGE_MINUTES * 60_000)));
  return token;
}

export function getChallenge(token) {
  if (typeof token !== "string" || token.length > 100) return null;
  const hash = sha256(token);
  const row = challenges.get(hash);
  return row ? { ...row, hash } : null;
}

/** Express middleware: sets req.user when the session cookie is valid. */
export function loadUser(req, _res, next) {
  const token = readCookie(req, SESSION_COOKIE);
  req.user = token ? sessions.user(sha256(token)) ?? null : null;
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Please log in first." });
  next();
}

// Clean out expired sessions once an hour.
setInterval(() => { sessions.cleanup(); challenges.cleanup(); }, 60 * 60 * 1000).unref();

/* ---------- Rate limiting (in memory, per IP) ---------- */
export function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [ip, h] of hits) if (h.reset < now) hits.delete(ip);
  }, windowMs).unref();

  return (req, res, next) => {
    const now = Date.now();
    const entry = hits.get(req.ip);
    if (!entry || entry.reset < now) {
      hits.set(req.ip, { count: 1, reset: now + windowMs });
      return next();
    }
    entry.count++;
    if (entry.count > max) {
      res.set("Retry-After", Math.ceil((entry.reset - now) / 1000));
      return res.status(429).json({ error: message });
    }
    next();
  };
}

export { users };
