// SQLite database: schema, first-run seeding and the queries the API uses.
// Uses Node's built-in `node:sqlite` module (Node 22.13+), so there is nothing native to install.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || join(here, "data", "histoscope.db");

mkdirSync(dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name    TEXT NOT NULL,
    last_name     TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    plan          TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'basic', 'premium')),
    billing       TEXT NOT NULL DEFAULT 'monthly' CHECK (billing IN ('monthly', 'yearly')),
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS slides (
    id             INTEGER PRIMARY KEY,
    title          TEXT NOT NULL,
    system         TEXT NOT NULL,
    description    TEXT NOT NULL,
    image          TEXT NOT NULL,
    credit_source  TEXT,
    credit_license TEXT,
    credit_url     TEXT
  );

  CREATE TABLE IF NOT EXISTS quiz_results (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    score      INTEGER NOT NULL CHECK (score >= 0),
    total      INTEGER NOT NULL CHECK (total > 0 AND score <= total),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_quiz_user ON quiz_results(user_id, created_at);
`);

/* ---------- Two-factor authentication (added later, so migrate existing databases) ---------- */
const userColumns = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
for (const [name, type] of [["totp_secret", "TEXT"], ["totp_pending", "TEXT"], ["totp_last_step", "INTEGER NOT NULL DEFAULT 0"]]) {
  if (!userColumns.includes(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
}
db.exec(`
  CREATE TABLE IF NOT EXISTS recovery_codes (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    used_at   TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_recovery_user ON recovery_codes(user_id);

  -- Password was right, waiting for the 6-digit code (short-lived)
  CREATE TABLE IF NOT EXISTS login_challenges (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    remember   INTEGER NOT NULL DEFAULT 0,
    attempts   INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL
  );
`);

/* ---------- Learning content: slides, staining methods, quiz questions ----------
   data/*.json are the source of truth (the documentation). On every start the tables are synced
   from them, so editing a JSON file and restarting the server updates the site. */
const slideColumns = db.prepare("PRAGMA table_info(slides)").all().map((c) => c.name);
for (const [name, type] of [["year", "INTEGER NOT NULL DEFAULT 1"], ["image_stain", "TEXT"], ["image_note", "TEXT"], ["stains", "TEXT NOT NULL DEFAULT '[]'"], ["credit_author", "TEXT"]]) {
  if (!slideColumns.includes(name)) db.exec(`ALTER TABLE slides ADD COLUMN ${name} ${type}`);
}
if (!db.prepare("PRAGMA table_info(quiz_results)").all().some((c) => c.name === "label")) {
  db.exec("ALTER TABLE quiz_results ADD COLUMN label TEXT");
}
db.exec(`
  CREATE TABLE IF NOT EXISTS stains (
    id        TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    grp       TEXT NOT NULL,
    principle TEXT NOT NULL,
    results   TEXT NOT NULL,   -- JSON [{structure, colour, swatch}]
    uses      TEXT NOT NULL,
    sort      INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS questions (
    id          INTEGER PRIMARY KEY,
    year        INTEGER NOT NULL CHECK (year IN (1, 2)),
    topic       TEXT NOT NULL,
    question    TEXT NOT NULL,
    options     TEXT NOT NULL,  -- JSON array of 4 strings
    answer      INTEGER NOT NULL,
    explanation TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_questions_topic ON questions(year, topic);
  CREATE TABLE IF NOT EXISTS chapters (
    id         INTEGER PRIMARY KEY,   -- chapter number (Junqueira's Basic Histology, 13th ed.)
    title      TEXT NOT NULL,
    year       INTEGER NOT NULL,
    summary    TEXT NOT NULL,
    key_points TEXT NOT NULL,          -- JSON array of strings
    clinical   TEXT NOT NULL,          -- JSON [{title, text}]
    slides     TEXT NOT NULL           -- JSON array of slide ids
  );
`);
const questionColumns = db.prepare("PRAGMA table_info(questions)").all().map((c) => c.name);
for (const [name, type] of [["chapter", "INTEGER"], ["kind", "TEXT NOT NULL DEFAULT 'theory'"]]) {
  if (!questionColumns.includes(name)) db.exec(`ALTER TABLE questions ADD COLUMN ${name} ${type}`);
}

function readData(name) {
  return JSON.parse(readFileSync(join(here, "..", "data", name), "utf8"));
}

function syncContent() {
  const slides = readData("slides.json");
  const stains = readData("stains.json");
  const questions = readData("questions.json");
  const chapters = readData("chapters.json");

  const upSlide = db.prepare(`
    INSERT INTO slides (id, title, system, year, description, image_stain, image_note, stains, image, credit_source, credit_license, credit_author, credit_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, system=excluded.system, year=excluded.year,
      description=excluded.description, image_stain=excluded.image_stain, image_note=excluded.image_note, stains=excluded.stains, image=excluded.image,
      credit_source=excluded.credit_source, credit_license=excluded.credit_license,
      credit_author=excluded.credit_author, credit_url=excluded.credit_url`);
  const upStain = db.prepare(`
    INSERT INTO stains (id, name, grp, principle, results, uses, sort) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, grp=excluded.grp, principle=excluded.principle,
      results=excluded.results, uses=excluded.uses, sort=excluded.sort`);
  const upQuestion = db.prepare(`
    INSERT INTO questions (id, year, topic, chapter, kind, question, options, answer, explanation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET year=excluded.year, topic=excluded.topic, chapter=excluded.chapter, kind=excluded.kind,
      question=excluded.question, options=excluded.options, answer=excluded.answer, explanation=excluded.explanation`);
  const upChapter = db.prepare(`
    INSERT INTO chapters (id, title, year, summary, key_points, clinical, slides) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, year=excluded.year, summary=excluded.summary,
      key_points=excluded.key_points, clinical=excluded.clinical, slides=excluded.slides`);

  db.exec("BEGIN");
  try {
    for (const s of slides) {
      upSlide.run(s.id, s.title, s.system, s.year ?? 1, s.description, s.imageStain ?? null, s.imageNote ?? null, JSON.stringify(s.stains ?? []), s.image,
        s.credit?.source ?? null, s.credit?.license ?? null, s.credit?.author ?? null, s.credit?.url ?? null);
    }
    stains.forEach((s, i) => upStain.run(s.id, s.name, s.group, s.principle, JSON.stringify(s.results), s.uses, i));
    for (const q of questions) {
      upQuestion.run(q.id, q.year, q.topic, q.chapter ?? null, q.kind ?? "theory", q.question, JSON.stringify(q.options), q.answer, q.explanation);
    }
    for (const c of chapters) {
      upChapter.run(c.id, c.title, c.year, c.summary, JSON.stringify(c.keyPoints), JSON.stringify(c.clinical), JSON.stringify(c.slides));
    }
    // Remove rows that were deleted from the JSON files
    for (const [table, rows] of [["slides", slides], ["stains", stains], ["questions", questions], ["chapters", chapters]]) {
      const keep = JSON.stringify(rows.map((r) => r.id));
      db.prepare(`DELETE FROM ${table} WHERE id NOT IN (SELECT value FROM json_each(?))`).run(keep);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  console.log(`Content synced: ${chapters.length} chapters, ${slides.length} slides, ${stains.length} staining methods, ${questions.length} quiz questions.`);
}
syncContent();

/* ---------- Queries ---------- */
const q = {
  slides: db.prepare("SELECT * FROM slides ORDER BY id"),
  userById: db.prepare("SELECT * FROM users WHERE id = ?"),
  userByLogin: db.prepare("SELECT * FROM users WHERE email = ? OR username = ?"),
  emailTaken: db.prepare("SELECT 1 FROM users WHERE email = ?"),
  usernameTaken: db.prepare("SELECT 1 FROM users WHERE username = ?"),
  insertUser: db.prepare(`
    INSERT INTO users (first_name, last_name, email, username, password_hash, plan, billing)
    VALUES (?, ?, ?, ?, ?, ?, ?)`),
  updatePlan: db.prepare("UPDATE users SET plan = ?, billing = ? WHERE id = ?"),
  insertSession: db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"),
  sessionUser: db.prepare(`
    SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > datetime('now')`),
  deleteSession: db.prepare("DELETE FROM sessions WHERE token_hash = ?"),
  deleteExpired: db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')"),
  setPendingTotp: db.prepare("UPDATE users SET totp_pending = ? WHERE id = ?"),
  enableTotp: db.prepare("UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last_step = ? WHERE id = ?"),
  disableTotp: db.prepare("UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = 0 WHERE id = ?"),
  setLastStep: db.prepare("UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?"),
  deleteCodes: db.prepare("DELETE FROM recovery_codes WHERE user_id = ?"),
  insertCode: db.prepare("INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)"),
  useCode: db.prepare("UPDATE recovery_codes SET used_at = datetime('now') WHERE user_id = ? AND code_hash = ? AND used_at IS NULL"),
  codesLeft: db.prepare("SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL"),
  insertChallenge: db.prepare("INSERT INTO login_challenges (token_hash, user_id, remember, expires_at) VALUES (?, ?, ?, ?)"),
  getChallenge: db.prepare("SELECT * FROM login_challenges WHERE token_hash = ? AND expires_at > datetime('now')"),
  bumpChallenge: db.prepare("UPDATE login_challenges SET attempts = attempts + 1 WHERE token_hash = ?"),
  deleteChallenge: db.prepare("DELETE FROM login_challenges WHERE token_hash = ?"),
  deleteExpiredChallenges: db.prepare("DELETE FROM login_challenges WHERE expires_at <= datetime('now')"),
  deleteOtherSessions: db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?"),
  insertResult: db.prepare("INSERT INTO quiz_results (user_id, score, total, label) VALUES (?, ?, ?, ?)"),
  stains: db.prepare("SELECT * FROM stains ORDER BY sort"),
  questions: db.prepare("SELECT * FROM questions ORDER BY id"),
  chapters: db.prepare("SELECT * FROM chapters ORDER BY id"),
  stats: db.prepare(`
    SELECT COUNT(*) AS attempts,
           COALESCE(MAX(ROUND(score * 100.0 / total)), 0) AS best,
           COALESCE(ROUND(AVG(score * 100.0 / total)), 0) AS average
    FROM quiz_results WHERE user_id = ?`),
  recent: db.prepare(`
    SELECT score, total, label, created_at FROM quiz_results
    WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 10`),
};

/** Convert DB rows to the shape the front end uses (same as the files in data/). */
export function listSlides() {
  return q.slides.all().map((r) => ({
    id: r.id,
    title: r.title,
    system: r.system,
    year: r.year,
    description: r.description,
    imageStain: r.image_stain ?? undefined,
    imageNote: r.image_note ?? undefined,
    stains: JSON.parse(r.stains),
    image: r.image,
    credit: r.credit_url
      ? { source: r.credit_source, license: r.credit_license ?? undefined, author: r.credit_author ?? undefined, url: r.credit_url }
      : undefined,
  }));
}

export function listStains() {
  return q.stains.all().map((r) => ({
    id: r.id, name: r.name, group: r.grp, principle: r.principle, results: JSON.parse(r.results), uses: r.uses,
  }));
}

export function listQuestions() {
  return q.questions.all().map((r) => ({
    id: r.id, year: r.year, topic: r.topic, chapter: r.chapter, kind: r.kind, question: r.question,
    options: JSON.parse(r.options), answer: r.answer, explanation: r.explanation,
  }));
}

export function listChapters() {
  return q.chapters.all().map((r) => ({
    id: r.id, title: r.title, year: r.year, summary: r.summary,
    keyPoints: JSON.parse(r.key_points), clinical: JSON.parse(r.clinical), slides: JSON.parse(r.slides),
  }));
}

/** Never send password hashes to the browser. */
export function publicUser(u) {
  return u && {
    id: u.id,
    firstName: u.first_name,
    lastName: u.last_name,
    email: u.email,
    username: u.username,
    plan: u.plan,
    billing: u.billing,
    createdAt: u.created_at,
    twoFactor: {
      enabled: Boolean(u.totp_secret),
      recoveryCodesLeft: u.totp_secret ? q.codesLeft.get(u.id).n : 0,
    },
  };
}

export const users = {
  byId: (id) => q.userById.get(id),
  byLogin: (login) => q.userByLogin.get(login, login),
  emailTaken: (email) => Boolean(q.emailTaken.get(email)),
  usernameTaken: (name) => Boolean(q.usernameTaken.get(name)),
  create: ({ firstName, lastName, email, username, passwordHash, plan, billing }) =>
    Number(q.insertUser.run(firstName, lastName, email, username, passwordHash, plan, billing).lastInsertRowid),
  updatePlan: (id, plan, billing) => q.updatePlan.run(plan, billing, id),
};

export const sessions = {
  create: (tokenHash, userId, expiresAt) => q.insertSession.run(tokenHash, userId, expiresAt),
  user: (tokenHash) => q.sessionUser.get(tokenHash),
  delete: (tokenHash) => q.deleteSession.run(tokenHash),
  cleanup: () => q.deleteExpired.run(),
};

export const twoFactor = {
  setPending: (userId, encryptedSecret) => q.setPendingTotp.run(encryptedSecret, userId),
  /** Turn 2FA on and replace recovery codes, all in one transaction. */
  enable(userId, step, codeHashes) {
    db.exec("BEGIN");
    try {
      q.enableTotp.run(step, userId);
      q.deleteCodes.run(userId);
      for (const h of codeHashes) q.insertCode.run(userId, h);
      db.exec("COMMIT");
    } catch (err) { db.exec("ROLLBACK"); throw err; }
  },
  disable(userId) {
    db.exec("BEGIN");
    q.disableTotp.run(userId);
    q.deleteCodes.run(userId);
    db.exec("COMMIT");
  },
  replaceCodes(userId, codeHashes) {
    db.exec("BEGIN");
    q.deleteCodes.run(userId);
    for (const h of codeHashes) q.insertCode.run(userId, h);
    db.exec("COMMIT");
  },
  /** Record the time step of a used code. Returns false if it was already used (replay). */
  markStep: (userId, step) => q.setLastStep.run(step, userId, step).changes === 1,
  /** Use a recovery code. Returns true once per code. */
  useCode: (userId, codeHash) => q.useCode.run(userId, codeHash).changes === 1,
  codesLeft: (userId) => q.codesLeft.get(userId).n,
};

export const challenges = {
  create: (tokenHash, userId, remember, expiresAt) => q.insertChallenge.run(tokenHash, userId, remember ? 1 : 0, expiresAt),
  get: (tokenHash) => q.getChallenge.get(tokenHash),
  bump: (tokenHash) => q.bumpChallenge.run(tokenHash),
  delete: (tokenHash) => q.deleteChallenge.run(tokenHash),
  cleanup: () => q.deleteExpiredChallenges.run(),
};

sessions.deleteOthers = (userId, keepTokenHash) => q.deleteOtherSessions.run(userId, keepTokenHash);

export const quiz = {
  add: (userId, score, total, label = null) => q.insertResult.run(userId, score, total, label),
  stats: (userId) => ({ ...q.stats.get(userId), recent: q.recent.all(userId) }),
};
