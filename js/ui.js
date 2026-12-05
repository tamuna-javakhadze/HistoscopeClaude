// Small helpers shared by every page.

/** Escape text before putting it into innerHTML. */
export function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

/** Show a short message in the corner of the screen. */
export function toast(message, icon = "fa-circle-check", duration = 3500) {
  let region = document.querySelector(".toast-region");
  if (!region) {
    region = document.createElement("div");
    region.className = "toast-region";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
  }
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span></span>`;
  el.querySelector("span").textContent = message;
  region.append(el);
  setTimeout(() => el.remove(), duration);
}

/** Wait until the user stops typing before running fn. */
export function debounce(fn, wait = 200) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Content (slides, stains, questions) comes from the database through the API, with the static JSON
// files in data/ as a fallback, so the Lab and quiz still work on static hosting (e.g. GitHub Pages).
const cache = {};
export function loadData(name) {
  cache[name] ??= (async () => {
    for (const url of [`/api/${name}`, `data/${name}.json`]) {
      try {
        const res = await fetch(url);
        if (res.ok && res.headers.get("content-type")?.includes("json")) return await res.json();
      } catch { /* try the next source */ }
    }
    delete cache[name];
    throw new Error(`Could not load ${name}`);
  })();
  return cache[name];
}
export const loadSlides = () => loadData("slides");
export const loadStains = () => loadData("stains");
export const loadQuestions = () => loadData("questions");
export const loadChapters = () => loadData("chapters");

/** Replace a broken image with a friendly placeholder. */
export function attachImageFallback(img, label) {
  img.addEventListener("error", () => {
    const box = document.createElement("div");
    box.className = "img-fallback";
    box.innerHTML = `<i class="fa-solid fa-microscope" aria-hidden="true"></i><span></span>`;
    box.querySelector("span").textContent = label;
    img.replaceWith(box);
  }, { once: true });
}
