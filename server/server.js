// HistoScope server: serves the website and a small JSON API backed by SQLite.
//   npm start  ->  http://localhost:3000
import express from "express";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { listSlides, listStains, listQuestions, listChapters, publicUser, users, quiz, twoFactor, challenges, sessions } from "./db.js";
import {
  hashPassword, verifyPassword, verifyDummy,
  startSession, endSession, loadUser, requireUser, rateLimit,
  createChallenge, getChallenge, MAX_CHALLENGE_ATTEMPTS, currentTokenHash,
} from "./auth.js";
import {
  newSecret, verifyTotp, otpauthURL, encryptSecret, decryptSecret,
  newRecoveryCodes, hashRecoveryCode, normaliseRecoveryCode,
} from "./twofactor.js";
import { validateRegistration, validatePlan, clean } from "./validate.js";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..");
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable("x-powered-by");
// Behind a hosting proxy (Render, Railway…) set TRUST_PROXY=1 so req.ip is the visitor, not the proxy.
const trustProxy = process.env.TRUST_PROXY;
app.set("trust proxy", trustProxy ? (/^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy) : "loopback");

// Basic security headers
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  next();
});

app.use(express.json({ limit: "10kb" }));
app.use(loadUser);

/* =========================================================
   API
   ========================================================= */
const api = express.Router();

// Reject cross-site form posts: API writes must be JSON (browsers can't send that cross-site without CORS).
api.use((req, res, next) => {
  if (req.method !== "GET" && !req.is("application/json")) {
    return res.status(415).json({ error: "Send JSON." });
  }
  next();
});

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.AUTH_RATE_LIMIT) || 20, message: "Too many attempts. Please wait a few minutes and try again." });

api.get("/slides", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(listSlides());
});

api.get("/stains", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(listStains());
});

api.get("/chapters", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(listChapters());
});

// The tissue atlas (Slide Lab → Browse by tissue) is read straight from data/atlas.json.
let atlasCache = null;
api.get("/atlas", (_req, res) => {
  atlasCache ??= JSON.parse(readFileSync(join(ROOT, "data", "atlas.json"), "utf8"));
  res.set("Cache-Control", "public, max-age=300");
  res.json(atlasCache);
});

api.get("/questions", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(listQuestions());
});

api.post("/register", authLimiter, async (req, res) => {
  const { data, errors } = validateRegistration(req.body ?? {});
  if (!errors.email && users.emailTaken(data.email)) errors.email = "An account with this email already exists.";
  if (!errors.username && users.usernameTaken(data.username)) errors.username = "This username is taken. Try another one.";
  if (Object.keys(errors).length) return res.status(400).json({ error: "Please fix the highlighted fields.", fields: errors });

  try {
    const id = users.create({ ...data, passwordHash: await hashPassword(data.password) });
    startSession(res, id, true);
    res.status(201).json({ user: publicUser(users.byId(id)) });
  } catch (err) {
    // Two sign-ups racing for the same email/username hit the UNIQUE constraint.
    if (String(err.message).includes("UNIQUE")) {
      return res.status(409).json({ error: "That email or username was just taken.", fields: {} });
    }
    throw err;
  }
});

api.post("/login", authLimiter, async (req, res) => {
  const identifier = clean(req.body?.identifier);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!identifier || !password) return res.status(400).json({ error: "Enter your email/username and password." });

  const user = users.byLogin(identifier);
  const ok = user ? await verifyPassword(password, user.password_hash) : await verifyDummy(password);
  if (!user || !ok) return res.status(401).json({ error: "Wrong email/username or password." });

  // 2FA on: no session yet. The browser must come back with a code within 5 minutes.
  if (user.totp_secret) {
    return res.json({ twoFactorRequired: true, challenge: createChallenge(user.id, Boolean(req.body.remember)) });
  }

  startSession(res, user.id, Boolean(req.body.remember));
  res.json({ user: publicUser(user) });
});

/**
 * Check a second factor: a 6-digit authenticator code, or a recovery code (each works once).
 * Returns "totp", "recovery" or null.
 */
function checkSecondFactor(user, rawCode) {
  const code = String(rawCode ?? "").trim();
  if (/^\d{3}\s?\d{3}$/.test(code)) {
    const step = verifyTotp(decryptSecret(user.totp_secret), code, user.totp_last_step);
    return step !== null && twoFactor.markStep(user.id, step) ? "totp" : null;
  }
  if (normaliseRecoveryCode(code).length === 12) {
    return twoFactor.useCode(user.id, hashRecoveryCode(code)) ? "recovery" : null;
  }
  return null;
}

api.post("/login/2fa", authLimiter, (req, res) => {
  const challenge = getChallenge(req.body?.challenge);
  if (!challenge) return res.status(401).json({ error: "Your login expired. Please enter your password again.", restart: true });

  if (challenge.attempts >= MAX_CHALLENGE_ATTEMPTS) {
    challenges.delete(challenge.hash);
    return res.status(429).json({ error: "Too many wrong codes. Please log in again.", restart: true });
  }

  const user = users.byId(challenge.user_id);
  const method = user?.totp_secret ? checkSecondFactor(user, req.body?.code) : null;
  if (!method) {
    challenges.bump(challenge.hash);
    const left = MAX_CHALLENGE_ATTEMPTS - challenge.attempts - 1;
    return res.status(401).json({ error: `That code didn't work. ${left} ${left === 1 ? "try" : "tries"} left.` });
  }

  challenges.delete(challenge.hash);
  startSession(res, user.id, Boolean(challenge.remember));
  const codesLeft = twoFactor.codesLeft(user.id);
  res.json({ user: publicUser(users.byId(user.id)), usedRecoveryCode: method === "recovery", recoveryCodesLeft: codesLeft });
});

/* ---------- Managing 2FA from the account page ---------- */
api.post("/2fa/setup", requireUser, async (req, res) => {
  if (req.user.totp_secret) return res.status(400).json({ error: "Two-factor authentication is already on." });
  const secret = newSecret();
  twoFactor.setPending(req.user.id, encryptSecret(secret));
  const url = otpauthURL(secret, req.user.email);
  res.set("Cache-Control", "no-store");
  res.json({
    secret: secret.match(/.{1,4}/g).join(" "), // easier to type by hand
    otpauthUrl: url,
    qr: await QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#17122b", light: "#ffffff" } }),
  });
});

api.post("/2fa/enable", requireUser, authLimiter, (req, res) => {
  if (req.user.totp_secret) return res.status(400).json({ error: "Two-factor authentication is already on." });
  if (!req.user.totp_pending) return res.status(400).json({ error: "Start the setup first." });

  const step = verifyTotp(decryptSecret(req.user.totp_pending), req.body?.code);
  if (step === null) return res.status(400).json({ error: "That code didn't match. Check your phone's clock and try the newest code." });

  const codes = newRecoveryCodes();
  twoFactor.enable(req.user.id, step, codes.map(hashRecoveryCode));
  // Sign out every other device: from now on they need the second factor too.
  sessions.deleteOthers(req.user.id, currentTokenHash(req));
  res.set("Cache-Control", "no-store");
  res.json({ recoveryCodes: codes, user: publicUser(users.byId(req.user.id)) });
});

api.post("/2fa/disable", requireUser, authLimiter, async (req, res) => {
  if (!req.user.totp_secret) return res.status(400).json({ error: "Two-factor authentication is already off." });
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!(await verifyPassword(password, req.user.password_hash))) return res.status(401).json({ error: "Wrong password.", field: "password" });
  if (!checkSecondFactor(req.user, req.body?.code)) return res.status(401).json({ error: "That code didn't work.", field: "code" });

  twoFactor.disable(req.user.id);
  res.json({ user: publicUser(users.byId(req.user.id)) });
});

api.post("/2fa/recovery-codes", requireUser, authLimiter, (req, res) => {
  if (!req.user.totp_secret) return res.status(400).json({ error: "Turn on two-factor authentication first." });
  const step = verifyTotp(decryptSecret(req.user.totp_secret), req.body?.code, req.user.totp_last_step);
  if (step === null || !twoFactor.markStep(req.user.id, step)) {
    return res.status(401).json({ error: "Enter a current code from your authenticator app." });
  }
  const codes = newRecoveryCodes();
  twoFactor.replaceCodes(req.user.id, codes.map(hashRecoveryCode));
  res.set("Cache-Control", "no-store");
  res.json({ recoveryCodes: codes, user: publicUser(users.byId(req.user.id)) });
});

api.post("/logout", (req, res) => {
  endSession(req, res);
  res.json({ ok: true });
});

api.get("/me", (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!req.user) return res.json({ user: null });
  res.json({ user: publicUser(req.user), quiz: quiz.stats(req.user.id) });
});

api.patch("/me/plan", requireUser, (req, res) => {
  const { plan, billing, error } = validatePlan(req.body ?? {});
  if (error) return res.status(400).json({ error });
  users.updatePlan(req.user.id, plan, billing);
  res.json({ user: publicUser(users.byId(req.user.id)) });
});

api.post("/quiz-results", requireUser, (req, res) => {
  const { score, total } = req.body ?? {};
  if (!Number.isInteger(score) || !Number.isInteger(total) || total < 1 || total > 100 || score < 0 || score > total) {
    return res.status(400).json({ error: "Invalid quiz result." });
  }
  const label = typeof req.body.label === "string" ? req.body.label.trim().slice(0, 80) || null : null;
  quiz.add(req.user.id, score, total, label);
  res.status(201).json({ quiz: quiz.stats(req.user.id) });
});

api.use((_req, res) => res.status(404).json({ error: "Not found." }));

app.use("/api", api);

/* =========================================================
   Static website
   ========================================================= */
// Never serve server code, the database or dependencies.
app.use((req, res, next) => {
  if (/^\/(server|node_modules)(\/|$)|^\/package(-lock)?\.json$|\.(pdf|key|db|md)$/i.test(req.path)) return res.status(404).end();
  next();
});
app.use(express.static(ROOT, { extensions: ["html"], dotfiles: "ignore" }));
app.use((_req, res) => res.status(404).sendFile(join(ROOT, "index.html")));

// Unexpected errors: log them, don't leak details.
app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON." });
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
});

app.listen(PORT, (err) => {
  if (err) {
    console.error(err.code === "EADDRINUSE"
      ? `Port ${PORT} is already in use. Is HistoScope already running? Stop it or set PORT=3001.`
      : err);
    process.exit(1);
  }
  console.log(`HistoScope running at http://localhost:${PORT}`);
});
