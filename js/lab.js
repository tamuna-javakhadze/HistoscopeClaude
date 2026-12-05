// Slide Lab: live search, body-system filters, sorting and a detail dialog.
// The state lives in the URL (?q=liver&system=Digestive&slide=12) so results can be shared.
import { loadSlides, loadStains, debounce, escapeHTML, attachImageFallback } from "./ui.js";

const grid = document.getElementById("slide-grid");
const input = document.getElementById("search-input");
const clearBtn = document.getElementById("search-clear");
const chipsBox = document.getElementById("chips");
const countEl = document.getElementById("result-count");
const sortEl = document.getElementById("sort");
const yearBox = document.getElementById("year-toggle");
const modal = document.getElementById("slide-modal");

const params = new URLSearchParams(location.search);
const state = {
  q: params.get("q") || "",
  system: params.get("system") || "All",
  year: ["1", "2"].includes(params.get("year")) ? params.get("year") : "all",
  sort: params.get("sort") || "default",
};

let slides = [];
let stainById = {};
const inYear = (s) => state.year === "all" || String(s.year) === state.year;
const stainText = (s) => (s.stains || []).map((x) => stainById[x.id]?.name ?? x.id).join(" ");
let visible = [];
let openIndex = -1;

/* ---------- helpers ---------- */
const normalise = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function highlight(text, query) {
  const safe = escapeHTML(text);
  if (!query) return safe;
  const pattern = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  return safe.replace(pattern, '<mark class="hl">$1</mark>');
}

/** When the match is deep inside the description, show the sentence that contains it. */
function snippet(description, query) {
  if (!query) return description;
  const i = normalise(description).indexOf(normalise(query));
  if (i < 120) return description;
  const start = description.lastIndexOf(". ", i);
  return "…" + description.slice(start + 2);
}

function syncURL() {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.system !== "All") p.set("system", state.system);
  if (state.year !== "all") p.set("year", state.year);
  if (state.sort !== "default") p.set("sort", state.sort);
  if (openIndex >= 0) p.set("slide", visible[openIndex].id);
  const qs = p.toString();
  history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
}

/* ---------- filters ---------- */
function renderChips() {
  const pool = slides.filter(inYear);
  const counts = pool.reduce((acc, s) => ({ ...acc, [s.system]: (acc[s.system] || 0) + 1 }), {});
  if (state.system !== "All" && !counts[state.system]) state.system = "All";
  const systems = ["All", ...Object.keys(counts).sort()];
  chipsBox.replaceChildren(...systems.map((name) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.dataset.system = name;
    chip.setAttribute("aria-pressed", String(name === state.system));
    chip.innerHTML = `${escapeHTML(name)}<small>${name === "All" ? pool.length : counts[name]}</small>`;
    return chip;
  }));
}

chipsBox.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  state.system = chip.dataset.system;
  chipsBox.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
  render();
});

/* ---------- results ---------- */
function filterSlides() {
  const q = normalise(state.q.trim());
  let list = slides.filter((s) =>
    inYear(s) &&
    (state.system === "All" || s.system === state.system) &&
    (!q || normalise(`${s.title} ${s.system} ${s.description} ${stainText(s)}`).includes(q)));

  if (state.sort === "az") list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  if (state.sort === "za") list = [...list].sort((a, b) => b.title.localeCompare(a.title));

  // Title matches first: someone searching "bone" wants "Bone" before "Red bone marrow" text matches
  if (q) {
    list = [...list].sort((a, b) =>
      Number(normalise(b.title).includes(q)) - Number(normalise(a.title).includes(q)));
  }
  return list;
}

function card(slide, index, query) {
  const a = document.createElement("a");
  a.className = "slide-card";
  a.href = `?slide=${slide.id}`;
  a.dataset.index = index;
  a.innerHTML = `
    <div class="slide-card__img">
      <img src="${escapeHTML(slide.image)}" alt="Micrograph of ${escapeHTML(slide.title.toLowerCase())}" loading="lazy" decoding="async" referrerpolicy="no-referrer">
      <span class="slide-card__tag">${escapeHTML(slide.system)}</span>
      <span class="slide-card__year">Year ${slide.year}</span>
    </div>
    <div class="slide-card__body">
      <h3>${highlight(slide.title, query)}</h3>
      <p>${highlight(snippet(slide.description, query), query)}</p>
    </div>`;
  attachImageFallback(a.querySelector("img"), slide.title);
  return a;
}

function render() {
  visible = filterSlides();
  const query = state.q.trim();
  clearBtn.hidden = !state.q;

  if (!visible.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <i class="fa-solid fa-microscope" aria-hidden="true"></i>
        <h2>No slides found</h2>
        <p>Nothing matches “${escapeHTML(query)}”${state.system !== "All" ? ` in ${escapeHTML(state.system)}` : ""}.</p>
        <button type="button" class="btn btn--outline" id="reset-filters" style="margin-top:1.25rem">Reset filters</button>
      </div>`;
    document.getElementById("reset-filters").addEventListener("click", resetFilters);
  } else {
    grid.replaceChildren(...visible.map((s, i) => card(s, i, query)));
  }

  countEl.textContent = `${visible.length} of ${slides.length} slides` +
    (state.year !== "all" ? ` · Year ${state.year}` : "") +
    (state.system !== "All" ? ` in ${state.system}` : "") +
    (query ? ` matching “${query}”` : "");
  syncURL();
}

function resetFilters() {
  state.q = "";
  state.system = "All";
  state.year = "all";
  renderYear();
  input.value = "";
  renderChips();
  render();
  input.focus();
}

/* ---------- search box ---------- */
const onSearch = debounce(() => { state.q = input.value; render(); }, 150);
input.addEventListener("input", onSearch);
document.getElementById("search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  state.q = input.value;
  render();
});
clearBtn.addEventListener("click", () => { input.value = ""; state.q = ""; render(); input.focus(); });
sortEl.addEventListener("change", () => { state.sort = sortEl.value; render(); });

document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== input && !modal.open) {
    e.preventDefault();
    input.focus();
  }
});

/* ---------- year filter ---------- */
function renderYear() {
  yearBox.querySelectorAll("[data-year]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.year === state.year)));
}
yearBox.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-year]");
  if (!btn) return;
  state.year = btn.dataset.year;
  renderYear();
  renderChips();
  render();
});

/* ---------- staining methods in the dialog ---------- */
function renderStains(s) {
  const box = document.getElementById("modal-stains");
  const list = s.stains || [];
  if (!list.length) { box.innerHTML = ""; return; }
  const inImage = s.imageStain && stainById[s.imageStain];
  // The pictured method first, then the others
  const sorted = [...list].sort((a, b) => Number(b.id === s.imageStain) - Number(a.id === s.imageStain));
  box.innerHTML = `
    <h3><i class="fa-solid fa-flask" aria-hidden="true"></i> Staining methods for this ${s.year === 1 ? "tissue" : "organ"}</h3>
    <p class="stain-in-image">
      ${inImage
        ? `Stain in this image: <a href="stains.html#${escapeHTML(s.imageStain)}">${escapeHTML(inImage.name)}</a>`
        : "Stain in this image: <em>not specified by the source</em>"}
      ${s.imageNote ? `<br><small>${escapeHTML(s.imageNote)}</small>` : ""}
    </p>
    <ul class="stain-list">
      ${sorted.map((x) => {
        const st = stainById[x.id];
        const sw = st?.results?.[0]?.swatch ?? "#999";
        const pictured = x.id === s.imageStain;
        return `<li class="${pictured ? "is-pictured" : ""}"><span class="swatch" style="background:${escapeHTML(sw)}" aria-hidden="true"></span>
          <div><a href="stains.html#${escapeHTML(x.id)}">${escapeHTML(st?.name ?? x.id)}${pictured ? ' <em class="pictured-badge">this image</em>' : ""}</a><span>${escapeHTML(x.shows)}</span></div></li>`;
      }).join("")}
    </ul>`;
}

/* ---------- detail dialog ---------- */
function openSlide(index) {
  openIndex = index;
  const s = visible[index];
  const imgBox = document.getElementById("modal-img");
  imgBox.innerHTML = `<img src="${escapeHTML(s.image)}" alt="Micrograph of ${escapeHTML(s.title.toLowerCase())}" referrerpolicy="no-referrer">`;
  attachImageFallback(imgBox.querySelector("img"), s.title);
  document.getElementById("modal-system").textContent = `${s.system} · Year ${s.year}`;
  renderStains(s);
  document.getElementById("modal-title").textContent = s.title;
  document.getElementById("modal-desc").textContent = s.description;

  const c = s.credit || {};
  document.getElementById("modal-credit").innerHTML = c.url
    ? `Image: ${c.author ? `${escapeHTML(c.author)}, ` : ""}<a href="${escapeHTML(c.url)}" target="_blank" rel="noopener">${escapeHTML(c.source)}</a>${c.license ? ` (${escapeHTML(c.license)})` : ""}`
    : "";

  modal.querySelector('[data-step="-1"]').disabled = index === 0;
  modal.querySelector('[data-step="1"]').disabled = index === visible.length - 1;
  if (!modal.open) modal.showModal();
  syncURL();
}

grid.addEventListener("click", (e) => {
  const link = e.target.closest(".slide-card");
  if (!link) return;
  e.preventDefault();
  openSlide(Number(link.dataset.index));
});

modal.addEventListener("click", (e) => {
  if (e.target === modal || e.target.closest("[data-close]")) modal.close();
  const step = e.target.closest("[data-step]");
  if (step) openSlide(openIndex + Number(step.dataset.step));
});
modal.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight" && openIndex < visible.length - 1) openSlide(openIndex + 1);
  if (e.key === "ArrowLeft" && openIndex > 0) openSlide(openIndex - 1);
});
modal.addEventListener("close", () => {
  const card = grid.querySelector(`[data-index="${openIndex}"]`);
  openIndex = -1;
  syncURL();
  card?.focus();
});

/* ---------- start ---------- */
try {
  [slides, stainById] = await Promise.all([
    loadSlides(),
    loadStains().then((list) => Object.fromEntries(list.map((x) => [x.id, x]))).catch(() => ({})),
  ]);
  renderYear();
  input.value = state.q;
  sortEl.value = state.sort;
  if (state.system !== "All" && !slides.some((s) => s.system === state.system)) state.system = "All";
  renderChips();
  render();

  const linked = Number(params.get("slide"));
  if (linked) {
    const i = visible.findIndex((s) => s.id === linked);
    if (i >= 0) openSlide(i);
  }
} catch (err) {
  console.error(err);
  countEl.textContent = "";
  grid.innerHTML = `
    <div class="empty-state" style="grid-column:1/-1">
      <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
      <h2>Couldn't load the slide library</h2>
      <p>If you opened this file directly from your computer, start a local server instead (see README).</p>
    </div>`;
}
