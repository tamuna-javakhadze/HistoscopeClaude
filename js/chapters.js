// Chapters: study notes following the chapter structure of Junqueira's Basic Histology (13th ed.),
// with key points, clinical correlations, related slides and chapter quizzes. All text is original.
import { loadChapters, loadSlides, loadQuestions, escapeHTML } from "./ui.js";

const nav = document.getElementById("chapter-nav");
const view = document.getElementById("chapter-view");

try {
  const [chapters, slides, questions] = await Promise.all([loadChapters(), loadSlides(), loadQuestions()]);
  const slideById = Object.fromEntries(slides.map((s) => [s.id, s]));
  const count = (ch, kind) => questions.filter((q) => q.chapter === ch && q.kind === kind).length;

  nav.innerHTML = [1, 2].map((y) => `
    <p class="chapter-nav__year">Year ${y} · ${y === 1 ? "Cells & tissues" : "Organ systems"}</p>
    <ol>${chapters.filter((c) => c.year === y).map((c) => `
      <li><a href="#ch-${c.id}" data-ch="${c.id}"><span>${c.id}</span>${escapeHTML(c.title)}</a></li>`).join("")}
    </ol>`).join("");

  function show(id) {
    const c = chapters.find((x) => x.id === id) ?? chapters[0];
    nav.querySelectorAll("a").forEach((a) => a.toggleAttribute("aria-current", Number(a.dataset.ch) === c.id));
    const i = chapters.indexOf(c);
    const prev = chapters[i - 1], next = chapters[i + 1];
    const related = c.slides.map((sid) => slideById[sid]).filter(Boolean);
    const nTheory = count(c.id, "theory"), nClinical = count(c.id, "clinical");

    view.innerHTML = `
      <article class="chapter">
        <header class="chapter__head">
          <span class="eyebrow">Chapter ${c.id} · Year ${c.year}</span>
          <h2>${escapeHTML(c.title)}</h2>
          <p class="lead">${escapeHTML(c.summary)}</p>
          <div class="chapter__actions">
            <a class="btn btn--primary" href="quiz.html?chapter=${c.id}&type=mixed"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> Quiz this chapter</a>
            ${nClinical ? `<a class="btn btn--outline" href="quiz.html?chapter=${c.id}&type=clinical"><i class="fa-solid fa-user-doctor" aria-hidden="true"></i> ${nClinical} clinical cases</a>` : ""}
            <span class="muted small">${nTheory} theory · ${nClinical} clinical · ${related.length} slides</span>
          </div>
        </header>

        <section class="chapter__block">
          <h3><i class="fa-solid fa-list-check" aria-hidden="true"></i> Key points</h3>
          <ul class="key-points">${c.keyPoints.map((k) => `<li>${escapeHTML(k)}</li>`).join("")}</ul>
        </section>

        <section class="chapter__block">
          <h3><i class="fa-solid fa-stethoscope" aria-hidden="true"></i> Clinical correlations</h3>
          <div class="clinical-grid">
            ${c.clinical.map((x) => `
              <div class="clinical-card">
                <h4>${escapeHTML(x.title)}</h4>
                <p>${escapeHTML(x.text)}</p>
              </div>`).join("")}
          </div>
        </section>

        ${related.length ? `
        <section class="chapter__block">
          <h3><i class="fa-solid fa-microscope" aria-hidden="true"></i> Slides for this chapter</h3>
          <ul class="stain-pictured">${related.map((s) => `
            <li><a href="lab.html?slide=${s.id}">
              <img src="${escapeHTML(s.image.replace("?width=900", "?width=320"))}" alt="${escapeHTML(s.title)}" loading="lazy" referrerpolicy="no-referrer">
              <span>${escapeHTML(s.title)}</span>
            </a></li>`).join("")}
          </ul>
        </section>` : ""}

        <p class="chapter__source muted small">
          <i class="fa-solid fa-book" aria-hidden="true"></i>
          Further reading: Mescher AL. <em>Junqueira's Basic Histology: Text and Atlas</em>, 13th ed., chapter ${c.id}.
          These notes are an original summary written for HistoScope, not an extract from the book.
        </p>

        <nav class="chapter__pager" aria-label="Chapters">
          ${prev ? `<a class="btn btn--ghost" href="#ch-${prev.id}"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Ch ${prev.id} · ${escapeHTML(prev.title)}</a>` : "<span></span>"}
          ${next ? `<a class="btn btn--ghost" href="#ch-${next.id}">Ch ${next.id} · ${escapeHTML(next.title)} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>` : ""}
        </nav>
      </article>`;
  }

  const fromHash = () => Number((location.hash.match(/^#ch-(\d+)$/) || [])[1]) || 1;
  window.addEventListener("hashchange", () => {
    show(fromHash());
    view.scrollIntoView({ block: "start" });
  });
  show(fromHash());
} catch (err) {
  console.error(err);
  view.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
    <h2>Couldn't load the chapters</h2><p>Open the site through the server (npm start).</p></div>`;
}
