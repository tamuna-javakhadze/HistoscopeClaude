// Quiz: choose year or chapter, question type (slides, theory, clinical cases) and length; results are saved to the account.
import { loadData, loadQuestions, loadChapters, shuffle, escapeHTML } from "./ui.js";
import { api, getMe } from "./api.js";

const root = document.getElementById("quiz");
const SETTINGS_KEY = "quizSettings";

// Slide questions use the tissue atlas: every tissue type / organ with at least one image
// that has no words, letters or arrows on it (so the picture never gives the answer away).
let leaves = [];   // [{ id, name, year, chapter, parent, description, images: [text-free images] }]
let bank = [];
let chapters = [];
const TYPES = ["mixed", "image", "theory", "clinical"];
let settings = { year: "all", chapter: "all", type: "mixed", count: 10, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") };
delete settings.topic; // older saved settings used topics
// Links from the Chapters page: quiz.html?chapter=4&type=clinical
const urlParams = new URLSearchParams(location.search);
if (/^\d+$/.test(urlParams.get("chapter") || "")) { settings.chapter = urlParams.get("chapter"); settings.year = "all"; }
if (TYPES.includes(urlParams.get("type"))) settings.type = urlParams.get("type");
let questions = [];
let round = 0;
let answered = false;
let results = []; // { q, chosen, correct, skipped }

const best = () => Number(localStorage.getItem("quizBest") || 0);
const firstSentence = (text) => (text.match(/^.*?[.!?](\s|$)/)?.[0] ?? text).trim();
const yearOk = (item) => settings.year === "all" || String(item.year) === settings.year;

/* =========================================================
   Setup screen
   ========================================================= */
function chaptersFor(year) {
  return chapters.filter((c) => year === "all" || String(c.year) === year);
}

function showSetup() {
  questions = [];
  const available = chaptersFor(settings.year);
  if (settings.chapter !== "all" && !available.some((c) => String(c.id) === String(settings.chapter))) settings.chapter = "all";

  const seg = (name, options) => `
    <div class="seg" role="radiogroup" aria-label="${name}">
      ${options.map(([value, text]) => `
        <button type="button" role="radio" data-set="${name}" data-value="${value}" aria-checked="${String(settings[name]) === String(value)}">${text}</button>`).join("")}
    </div>`;
  const count = (ch, kind) => bank.filter((q) => q.chapter === ch && q.kind === kind).length;

  root.innerHTML = `
    <form class="quiz__card quiz-setup" id="setup">
      <div class="setup-row">
        <h2>Year</h2>
        ${seg("year", [["all", "Both years"], ["1", "Year 1 · Cells & tissues"], ["2", "Year 2 · Organ systems"]])}
      </div>
      <div class="setup-row">
        <h2><label for="chapter">Chapter</label></h2>
        <select id="chapter" class="input">
          <option value="all">All chapters</option>
          ${[1, 2].map((y) => {
            const group = available.filter((c) => c.year === y);
            return group.length ? `<optgroup label="Year ${y}">${group.map((c) =>
              `<option value="${c.id}" ${String(c.id) === String(settings.chapter) ? "selected" : ""}>Ch ${c.id} · ${escapeHTML(c.title)} (${count(c.id, "theory")} theory, ${count(c.id, "clinical")} clinical)</option>`).join("")}</optgroup>` : "";
          }).join("")}
        </select>
      </div>
      <div class="setup-row">
        <h2>Question type</h2>
        ${seg("type", [["mixed", "Mixed"], ["image", "Identify the slide"], ["theory", "Theory"], ["clinical", "Clinical cases"]])}
      </div>
      <div class="setup-row">
        <h2>Length</h2>
        ${seg("count", [[10, "10"], [20, "20"], [30, "30"]])}
      </div>
      <p class="muted" id="setup-summary"></p>
      <button type="submit" class="btn btn--primary btn--lg"><i class="fa-solid fa-play" aria-hidden="true"></i> Start quiz</button>
    </form>`;

  const form = root.querySelector("#setup");
  const summary = root.querySelector("#setup-summary");
  const updateSummary = () => {
    const { imagePool, theoryPool, clinicalPool } = pools();
    const parts = [[imagePool.length, "slide"], [theoryPool.length, "theory"], [clinicalPool.length, "clinical case"]].filter(([n]) => n);
    const total = imagePool.length + theoryPool.length + clinicalPool.length;
    summary.textContent = total
      ? `${total} questions available (${parts.map(([n, t]) => `${n} ${t}`).join(", ")})` + (total < settings.count ? `; the quiz will have ${total}.` : ".")
      : "No questions of this type for this selection yet.";
    form.querySelector("[type=submit]").disabled = total === 0;
  };

  form.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-set]");
    if (!btn) return;
    const key = btn.dataset.set;
    settings[key] = key === "count" ? Number(btn.dataset.value) : btn.dataset.value;
    if (key === "year") return showSetup(); // the chapter list depends on the year
    form.querySelectorAll(`[data-set="${key}"]`).forEach((b) => b.setAttribute("aria-checked", String(b === btn)));
    updateSummary();
  });
  form.querySelector("#chapter").addEventListener("change", (e) => { settings.chapter = e.target.value; updateSummary(); });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    start();
  });
  updateSummary();
}

/* =========================================================
   Building questions
   ========================================================= */
function pools() {
  const ch = settings.chapter === "all" ? null : Number(settings.chapter);
  const want = (kind) => settings.type === "mixed" || settings.type === kind;
  const imagePool = want("image") ? leaves.filter((l) => yearOk(l) && (!ch || l.chapter === ch)) : [];
  const fromBank = (kind) => want(kind) ? bank.filter((q) => q.kind === kind && yearOk(q) && (!ch || q.chapter === ch)) : [];
  return { imagePool, theoryPool: fromBank("theory"), clinicalPool: fromBank("clinical") };
}

function imageQuestion(answer) {
  const image = shuffle(answer.images)[0];
  // Hardest, most useful distractors first: siblings in the same group (e.g. other cartilages), then the same year.
  const siblings = shuffle(leaves.filter((l) => l.id !== answer.id && l.parent === answer.parent));
  const sameYear = shuffle(leaves.filter((l) => l.id !== answer.id && l.parent !== answer.parent && l.year === answer.year));
  const rest = shuffle(leaves.filter((l) => l.id !== answer.id && l.year !== answer.year));
  const distractors = [...siblings.slice(0, 2), ...sameYear, ...rest].slice(0, 3);
  return {
    kind: "image",
    topic: `Slide ID · Year ${answer.year}`,
    prompt: "Which tissue or organ is this?",
    image: image.src,
    options: shuffle([answer, ...distractors]).map((l) => ({ text: l.name, correct: l.id === answer.id })),
    explanation: firstSentence(answer.description),
    link: `lab.html#t=${answer.id}&i=${image.index}`,
    answerText: answer.name,
  };
}

function theoryQuestion(q) {
  return {
    kind: q.kind === "clinical" ? "clinical" : "theory",
    topic: q.kind === "clinical" ? `Clinical case · Ch ${q.chapter}` : q.topic,
    prompt: q.question,
    options: shuffle(q.options.map((text, i) => ({ text, correct: i === q.answer }))),
    explanation: q.explanation,
    answerText: q.options[q.answer],
  };
}

function buildQuestions() {
  const { imagePool, theoryPool, clinicalPool } = pools();
  const n = settings.count;
  // Draw evenly from the available pools, then shuffle the result
  const pools3 = [shuffle(imagePool).map(imageQuestion), shuffle(theoryPool).map(theoryQuestion), shuffle(clinicalPool).map(theoryQuestion)]
    .filter((p) => p.length);
  const picked = [];
  while (picked.length < n && pools3.some((p) => p.length)) {
    for (const p of pools3) if (p.length && picked.length < n) picked.push(p.shift());
  }
  return shuffle(picked);
}

function label() {
  const ch = chapters.find((c) => String(c.id) === String(settings.chapter));
  const scope = ch ? `Ch ${ch.id} · ${ch.title}` : settings.year === "all" ? "All chapters" : `Year ${settings.year}`;
  const type = { mixed: "Mixed", image: "Slide ID", theory: "Theory", clinical: "Clinical cases" }[settings.type];
  return `${scope} · ${type}`.slice(0, 80);
}

/* =========================================================
   Playing
   ========================================================= */
function start() {
  questions = buildQuestions();
  round = 0;
  results = [];
  showQuestion();
}

function showQuestion() {
  answered = false;
  const q = questions[round];
  const score = results.filter((r) => r.correct).length;
  root.innerHTML = `
    <div class="quiz__bar"><span>Question ${round + 1} / ${questions.length}</span><span class="quiz__topic">${escapeHTML(q.topic)}</span><span class="quiz__score-live">Score: ${score}</span></div>
    <div class="quiz__progress" role="progressbar" aria-valuemin="0" aria-valuemax="${questions.length}" aria-valuenow="${round}"><span style="width:${(round / questions.length) * 100}%"></span></div>
    <div class="quiz__card">
      ${q.kind === "image" ? `<div class="quiz__img"><img src="${escapeHTML(q.image)}" alt="Mystery histology slide" referrerpolicy="no-referrer"></div>` : ""}
      <div class="quiz__body">
        <h2 class="quiz__q">${escapeHTML(q.prompt)}</h2>
        ${q.kind === "clinical" ? '<p class="case-badge"><i class="fa-solid fa-user-doctor" aria-hidden="true"></i> Clinical case</p>' : ""}
        <div class="quiz__options ${q.kind !== "image" ? "quiz__options--stack" : ""}">
          ${q.options.map((o, i) => `<button type="button" class="quiz__option" data-i="${i}"><kbd>${i + 1}</kbd>${escapeHTML(o.text)}</button>`).join("")}
        </div>
        <div class="quiz__feedback-slot"></div>
        <div class="quiz__footer"></div>
      </div>
    </div>`;

  // If an external image is unavailable, skip the question instead of giving the answer away.
  root.querySelector(".quiz__img img")?.addEventListener("error", (e) => {
    e.target.replaceWith(Object.assign(document.createElement("div"), {
      className: "img-fallback",
      innerHTML: '<i class="fa-solid fa-image" aria-hidden="true"></i><span>Image unavailable: this one won\'t count.</span>',
    }));
    lock(null, true);
  }, { once: true });

  root.querySelector(".quiz__option").focus({ preventScroll: true });
}

function lock(chosen, skipped = false) {
  if (answered) return;
  answered = true;
  const q = questions[round];
  const correct = !skipped && q.options[chosen]?.correct === true;
  results.push({ q, chosen, correct, skipped });

  root.querySelectorAll(".quiz__option").forEach((btn, i) => {
    btn.disabled = true;
    if (q.options[i].correct) btn.classList.add("is-correct");
    else if (i === chosen) btn.classList.add("is-wrong");
  });

  if (!skipped) {
    root.querySelector(".quiz__feedback-slot").innerHTML = `
      <div class="quiz__feedback">
        <strong>${correct ? "✅ Correct!" : `❌ The answer is: ${escapeHTML(q.answerText)}`}</strong>
        ${escapeHTML(q.explanation)}
        ${q.link ? `<a href="${q.link}" class="link">Read more →</a>` : ""}
      </div>`;
    root.querySelector(".quiz__score-live").textContent = `Score: ${results.filter((r) => r.correct).length}`;
  }

  const last = round === questions.length - 1;
  const next = document.createElement("button");
  next.type = "button";
  next.className = "btn btn--primary";
  next.innerHTML = last ? "See results" : 'Next <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>';
  next.addEventListener("click", advance, { once: true });
  root.querySelector(".quiz__footer").append(next);
  next.focus({ preventScroll: true });
}

function advance() {
  round++;
  round < questions.length ? showQuestion() : showResult();
}

/* =========================================================
   Results
   ========================================================= */
async function showResult() {
  // Replace the last question straight away so "See results" can't be clicked twice while saving.
  root.innerHTML = '<div class="quiz__card quiz__result"><p class="lead" style="margin:auto">Saving your result…</p></div>';

  const counted = results.filter((r) => !r.skipped);
  const score = counted.filter((r) => r.correct).length;
  const total = counted.length;
  const pct = total ? Math.round((score / total) * 100) : 0;
  const message =
    pct === 100 ? "Flawless. You could teach this! 🏆" :
    pct >= 80 ? "Excellent work, you really know your histology. 🔬" :
    pct >= 50 ? "Good effort! Review the questions below and try again." :
    "Every expert started here. Review the answers below and try again!";

  // Logged in: save to the database. Otherwise keep a local best score.
  const { user, quiz: before } = await getMe();
  let bestLine;
  if (user && total > 0) {
    try {
      const { quiz } = await api("/quiz-results", { method: "POST", body: { score, total, label: label() } });
      bestLine = pct > (before?.best ?? 0) ? "🎉 New personal best! Saved to your account."
        : `Saved to your account. Personal best: ${quiz.best}% · ${quiz.attempts} quizzes taken`;
      getMe({ refresh: true });
    } catch (err) {
      bestLine = `Couldn't save your result: ${escapeHTML(err.message)}`;
    }
  } else {
    const isBest = pct > best();
    if (isBest) localStorage.setItem("quizBest", String(pct));
    bestLine = (isBest ? "🎉 New personal best!" : `Personal best: ${best()}%`) +
      ' · <a href="login.html?next=quiz.html" class="link">Log in</a> to save your results.';
  }

  // Per-topic breakdown
  const byTopic = {};
  for (const r of counted) {
    byTopic[r.q.topic] ??= { right: 0, total: 0 };
    byTopic[r.q.topic].total++;
    if (r.correct) byTopic[r.q.topic].right++;
  }
  const mistakes = counted.filter((r) => !r.correct);

  root.innerHTML = `
    <div class="quiz__card quiz__result">
      <span class="eyebrow">${escapeHTML(label())}</span>
      <p class="quiz__score">${score} / ${total}</p>
      <h2>${message}</h2>
      <p class="lead" style="margin:1rem auto 1.5rem">${bestLine}</p>
      <ul class="topic-scores">
        ${Object.entries(byTopic).map(([t, v]) => {
          const p = Math.round((v.right / v.total) * 100);
          return `<li><span>${escapeHTML(t)}</span><span class="history__bar"><span style="width:${p}%"></span></span><strong>${v.right}/${v.total}</strong></li>`;
        }).join("")}
      </ul>
      <div class="result-actions">
        <button type="button" class="btn btn--primary btn--lg" id="restart"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> Same settings again</button>
        <button type="button" class="btn btn--outline btn--lg" id="change"><i class="fa-solid fa-sliders" aria-hidden="true"></i> Change settings</button>
      </div>
    </div>
    ${mistakes.length ? `
      <section class="review">
        <h2>Review your mistakes (${mistakes.length})</h2>
        ${mistakes.map((r) => `
          <article class="review__item">
            ${r.q.kind === "image" ? `<img src="${escapeHTML(r.q.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
            <div>
              <p class="review__q">${escapeHTML(r.q.prompt)}</p>
              <p class="review__wrong">Your answer: ${escapeHTML(r.q.options[r.chosen]?.text ?? "-")}</p>
              <p class="review__right">Correct: ${escapeHTML(r.q.answerText)}</p>
              <p class="muted">${escapeHTML(r.q.explanation)} ${r.q.link ? `<a class="link" href="${r.q.link}">Open slide →</a>` : ""}</p>
            </div>
          </article>`).join("")}
      </section>` : ""}`;
  document.getElementById("restart").addEventListener("click", start);
  document.getElementById("change").addEventListener("click", showSetup);
  document.getElementById("restart").focus({ preventScroll: true });
}

/* ---------- input ---------- */
root.addEventListener("click", (e) => {
  const opt = e.target.closest(".quiz__option");
  if (opt && !answered) lock(Number(opt.dataset.i));
});

document.addEventListener("keydown", (e) => {
  if (!questions.length || answered || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.("select, input")) return;
  const n = Number(e.key);
  if (n >= 1 && n <= 4 && root.querySelectorAll(".quiz__option")[n - 1]) lock(n - 1);
});

/* ---------- start ---------- */
try {
  let atlas;
  [atlas, bank, chapters] = await Promise.all([loadData("atlas"), loadQuestions(), loadChapters()]);
  const parentOf = {};
  for (const n of atlas.nodes) for (const c of n.children || []) parentOf[c] = n.id;
  leaves = atlas.nodes
    .filter((n) => n.images)
    .map((n) => ({ ...n, parent: parentOf[n.id], images: n.images.map((im, index) => ({ ...im, index })).filter((im) => im.textFree) }))
    .filter((n) => n.images.length);
  showSetup();
} catch (err) {
  console.error(err);
  root.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
    <h2>Couldn't load the quiz</h2><p>Open the site through the server (npm start).</p></div>`;
}
