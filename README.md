# 🔬 HistoScope

**Learn histology the visual way.** HistoScope is a website for students learning microscopic anatomy. It has a searchable library of real histology slides, an image-based "name that tissue" quiz, pricing plans, and real user accounts stored in a SQL database (SQLite). Content covers **first- and second-year histology**: 23 chapters of study notes with clinical correlations, 70 documented slides, 20 staining methods, and 263 quiz questions (170 theory + 93 clinical cases).

**🌐 Live site: [histoscope-8o9k.onrender.com](https://histoscope-8o9k.onrender.com/)** (hosted on Render's free plan: the first visit after a quiet spell can take up to a minute to wake the server, and accounts are reset when it restarts).

> Student project by **Tamuna Javakhadze**. The team members, testimonials and prices are demo content.

## ✨ Features

| Page | What it does |
|------|--------------|
| **Home** | Hero slideshow (autoplay, pause button, swipe, keyboard), feature overview, "Our experts" team with *show more*, student stories, FAQ accordion |
| **Chapters** | 23 chapters following the structure of *Junqueira's Basic Histology* (13th ed.): summary, key points, 140 clinical correlations, the chapter's slides, and buttons to quiz the chapter or its clinical cases (`chapters.html#ch-4`) |
| **Slide Lab → Browse by tissue** | A tissue tree to drill into (e.g. Basic tissues › Connective tissue › Cartilage › Hyaline cartilage). Each of the 75 tissue types and organs has a description, how to recognise it, where it is found and a gallery (147 micrographs) with 375 numbered pointers explaining what you see. Modes: Labels, Test yourself (labels hidden until you click), Clean image. Deep links: `lab.html#t=hyaline&i=2` |
| **Slide Lab → All slides** | 70 slides (30 Year 1 tissues, 40 Year 2 organs) across 13 body systems. Filters by year and system, live search by name, feature or stain, a detail pop-up with description, staining methods and image credit, and shareable URLs (`lab.html?q=PAS`, `lab.html?year=2`, `lab.html?slide=12`) |
| **Quiz** | Choose year or chapter, type (mixed, slide identification, theory or clinical cases) and length (10/20/30). Chapter quizzes include that chapter's slides; links such as `quiz.html?chapter=12&type=clinical` preselect settings. Explanation after every answer, per-topic score breakdown, a review of mistakes, and results saved to your account |
| **Stains** | Guide to 20 staining methods (H&E, PAS, trichrome, Van Gieson, elastic, silver, Alcian blue, toluidine blue, safranin O, Romanowsky, Oil Red O, Luxol fast blue, Nissl, Golgi, iron hematoxylin, Prussian blue, von Kossa, Congo red, IHC, phase contrast): principle, colour results, uses, and every slide it applies to |
| **Pricing** | Monthly/yearly switch. The chosen plan is carried over to the sign-up page |
| **Log in / Register** | Real accounts saved in the database. Live validation, a password-strength meter, show/hide password, and "email/username already taken" checks |
| **My account** | Profile, current plan, quiz history and stats, and two-step verification settings |
| **Two-step verification** | Optional 2FA with any authenticator app (QR code setup), 10 one-time recovery codes, and log-in by code or recovery code |

Across the whole site:
- 🌙 Dark mode (follows your system setting, toggle in the header)
- 📱 Fully responsive, with a slide-in mobile menu
- ♿ Accessibility: semantic HTML, keyboard support, visible focus, a skip link, ARIA labels, and support for `prefers-reduced-motion`
- 🍪 Cookie notice that remembers your choice

## 🚀 Run it locally

You need **Node.js 22.13 or newer**. It has SQLite built in, so there is no database to install.

```bash
npm install
npm start          # → http://localhost:3000
npm run dev        # same, but restarts when server files change
npm run reset-db   # delete the database and 2FA key (recreated, and the slides re-seeded, on next start)
```

The database is created automatically at `server/data/histoscope.db` the first time the server starts, and the 30 slides from `data/slides.json` are loaded into it. You can open it with any SQLite viewer, e.g. [DB Browser for SQLite](https://sqlitebrowser.org/).

> **GitHub Pages:** Pages only serves static files, so the Slide Lab and quiz still work there (they fall back to `data/slides.json`), but accounts need the Node server. Use a host that runs Node, such as Render, Railway or Fly.io, with `npm start` as the start command. Set `NODE_ENV=production` so the session cookie is marked secure (HTTPS only).

## 🗄️ Database

| Table | Columns |
|-------|---------|
| `users` | id, first_name, last_name, email *(unique)*, username *(unique)*, password_hash, plan, billing, created_at |
| `sessions` | token_hash, user_id → users, expires_at |
| `slides` | id, title, system, year, description, image_stain, stains, image, credit_source, credit_license, credit_author, credit_url |
| `quiz_results` | id, user_id → users, score, total, created_at |
| `recovery_codes` | id, user_id → users, code_hash, used_at |
| `login_challenges` | token_hash, user_id → users, remember, attempts, expires_at |
| `stains` | id, name, grp, principle, results (JSON), uses, sort |
| `questions` | id, year, topic, chapter, kind, question, options (JSON), answer, explanation |
| `chapters` | id, title, year, summary, key_points (JSON), clinical (JSON), slides (JSON) |

`slides` also has `year`, `image_stain`, `stains` (JSON) and `credit_author`, and `quiz_results` has `label` (e.g. "Year 1 · Epithelium · Theory").

`users` also has `totp_secret`, `totp_pending` and `totp_last_step` for two-step verification. Existing databases are upgraded automatically on start.

**Security:** passwords are hashed with scrypt and a random salt. Sessions are random tokens in an HttpOnly, SameSite cookie, and only their SHA-256 hash is stored. All queries are parameterised, every input is validated on the server, and log-in and sign-up are rate-limited. The server refuses to serve `server/`, `node_modules/` or the database file.

## 📚 Content and how to edit it

All learning content lives in three JSON files in `data/`. **They are the documentation and the source of truth:** on every start the server syncs them into the database (adding, updating and removing rows), so edit a file and restart.

| File | What it holds |
|------|---------------|
| `data/slides.json` | 70 slides: `title`, `system`, `year` (1 = cells & basic tissues, 2 = organ systems), `description`, `imageStain` (the stain used in this image, only where certain), `stains` (the methods relevant to this tissue and what each shows), `image`, `credit` |
| `data/stains.json` | 20 staining methods: `group`, `principle`, `results` (structure, colour, swatch), `uses` |
| `data/atlas.json` | The tissue tree: `roots` and `nodes` (groups with `children`; tissue types with `description`, `features`, `where` and `images` [{src, credit, stain, caption, annotations: [{x, y, label, text}]}], where x/y are percentages of the image) |
| `data/chapters.json` | 23 chapters: `title`, `year`, `summary`, `keyPoints`, `clinical` ([{title, text}]), `slides` (slide ids) |
| `data/questions.json` | 263 questions: `year`, `chapter`, `kind` (`theory` or `clinical`), `topic`, `question`, `options` (4), `answer` (index of the correct option), `explanation` |

**Syllabus covered.** The 23 chapters follow *Junqueira's Basic Histology* (13th ed.). Year 1 (chapters 1–10, 12, 13) covers methods, the cell, basic tissues, blood and haemopoiesis; Year 2 (chapters 11, 14–23) covers the organ systems.

**About the textbook.** The chapter structure follows Mescher, *Junqueira's Basic Histology: Text and Atlas*, 13th ed. All summaries, key points, clinical notes and questions are **original text written for this site**; nothing is copied from the book, which is copyrighted and is **not** part of this repository. Keep your copy outside the site folder: the server refuses to serve `.pdf` files, and `.gitignore` excludes them.

Slide-identification questions are generated automatically from the slides, with wrong options taken from the same year and body system, so every new slide also becomes a quiz question.

All descriptions, staining notes and questions are original text written for this project. Check them against your course material: they are a study aid, not a replacement for your textbook.

## 🔐 Two-step verification

Users can turn it on from **My account → Two-step verification**:

1. Scan the QR code (or type the key) into an authenticator app: Google Authenticator, Microsoft Authenticator, 1Password, Authy and so on.
2. Enter the 6-digit code to confirm. You get **10 recovery codes**, shown once, to copy or download.
3. From then on, logging in asks for the password **and** a code. A recovery code works instead of the app code, once each.

How it's protected:
- Standard TOTP (RFC 6238: SHA-1, 6 digits, 30 s), checked against the official test vectors. One step of clock drift is allowed either way.
- **Replay protection:** a code can't be used twice.
- **No session until the second step:** a correct password only gives a 5-minute challenge token, which locks after 5 wrong codes.
- The TOTP secret is encrypted in the database with **AES-256-GCM**. Recovery codes are stored only as SHA-256 hashes.
- Turning 2FA on signs out your other devices. Turning it off needs your password and a code.

> ⚠️ The encryption key is created on first run at `server/data/totp.key` (git-ignored). **Back it up with the database**: without it, nobody with 2FA turned on can log in. In production, set `TOTP_KEY` (64 hex characters) as an environment variable instead.

## 🔌 API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/slides` | Slide library with staining documentation |
| GET | `/api/stains` | Staining-methods catalogue |
| GET | `/api/questions` | Question bank (theory + clinical cases) |
| GET | `/api/chapters` | Chapter study notes and clinical correlations |
| POST | `/api/register` | `{ firstName, lastName, email, username, password, terms, plan?, billing? }` |
| POST | `/api/login` | `{ identifier, password, remember? }`, where identifier is an email or username. With 2FA on, returns `{ twoFactorRequired, challenge }` |
| POST | `/api/logout` | End the session |
| GET | `/api/me` | Current user and quiz stats (`{ user: null }` when logged out) |
| PATCH | `/api/me/plan` | `{ plan, billing }` (log-in required) |
| POST | `/api/quiz-results` | `{ score, total, label? }` (log-in required) |
| POST | `/api/login/2fa` | `{ challenge, code }`: second log-in step (authenticator or recovery code) |
| POST | `/api/2fa/setup` | Start setup: returns `{ secret, otpauthUrl, qr }` |
| POST | `/api/2fa/enable` | `{ code }`: confirm setup, returns 10 recovery codes |
| POST | `/api/2fa/disable` | `{ password, code }` |
| POST | `/api/2fa/recovery-codes` | `{ code }`: replace recovery codes |

## 📁 Project structure

```
├── index.html, chapters.html, lab.html, quiz.html, stains.html, pricing.html, login.html, register.html, account.html
├── data/
│   ├── slides.json      # slide library + staining documentation per slide
│   ├── stains.json      # staining-methods catalogue
│   ├── questions.json   # theory + clinical question bank
│   └── chapters.json    # chapter notes and clinical correlations
├── styles/main.css      # one stylesheet: design tokens, light/dark theme, all components
├── server/
│   ├── server.js        # Express app: API + static files
│   ├── db.js            # SQLite schema, seeding, queries
│   ├── auth.js          # password hashing, sessions, 2FA challenges, rate limiting
│   ├── twofactor.js     # TOTP, secret encryption, recovery codes
│   └── validate.js      # server-side validation
├── js/
│   ├── api.js           # calls the API from the browser
│   ├── account.js       # account page
│   ├── security.js      # two-step verification settings
│   ├── ui.js            # shared helpers (toast, debounce, shuffle, data loading)
│   ├── main.js          # every page: menu, theme, scroll effects, cookie notice
│   ├── home.js          # slideshow + team
│   ├── lab.js           # search, filters, detail pop-up
│   ├── quiz.js          # quiz setup, questions, results and review
│   ├── stains.js        # staining-methods guide
│   ├── chapters.js      # chapters page
│   ├── atlas.js         # Slide Lab tissue browser with pointers
│   ├── lab-tabs.js      # Slide Lab tabs
│   ├── pricing.js       # billing switch
│   ├── forms.js         # reusable validation
│   └── login.js, register.js
└── images/
```

### Adding a slide
Add an object to `data/slides.json` and restart the server:

```json
{
  "id": 71,
  "title": "Kidney: renal corpuscle",
  "system": "Urinary",
  "year": 2,
  "description": "…",
  "imageStain": "pas",
  "stains": [
    { "id": "pas", "shows": "Glomerular basement membranes in magenta." },
    { "id": "he", "shows": "Glomerular capillaries, podocytes and Bowman's space." }
  ],
  "image": "https://…",
  "credit": { "source": "Wikimedia Commons", "author": "…", "license": "CC BY-SA 4.0", "url": "https://…" }
}
```

It appears in the Lab, in the slide-identification quiz and under each listed stain in the Stains guide. New body systems get their own filter. Stain `id`s must match an entry in `data/stains.json`.

### Adding a question
Add an object to `data/questions.json` with its `chapter` (1–23) and `kind` (`theory` or `clinical`). `answer` is the index of the correct option; options are shuffled in the quiz.

## 🖼️ Image credits

Slide images belong to their original authors; the author, source and licence are shown under every slide in the Lab. 45 of the 70 images (all 40 slides added in version 3, plus bone, kidney, large intestine, tongue and red bone marrow) are freely licensed from [Wikimedia Commons](https://commons.wikimedia.org) (CC0, public domain, CC BY or CC BY-SA). The other 25 are hotlinked from their original educational publishers, as in the original project; replacing them with openly licensed images is recommended before publishing widely.
