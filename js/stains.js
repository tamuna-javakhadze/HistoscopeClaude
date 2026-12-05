// Staining methods guide: every stain with its principle, colour results, uses and the slides it applies to.
import { loadStains, loadSlides, escapeHTML } from "./ui.js";

const root = document.getElementById("stain-guide");
const nav = document.getElementById("stain-nav");
const filterBox = document.getElementById("stain-groups");

try {
  const [stains, slides] = await Promise.all([loadStains(), loadSlides()]);

  // Which slides document each stain (and whether that slide's image uses it)
  const usage = Object.fromEntries(stains.map((s) => [s.id, []]));
  for (const slide of slides) {
    for (const x of slide.stains || []) usage[x.id]?.push({ slide, shows: x.shows, inImage: slide.imageStain === x.id });
  }

  const groups = ["All", ...new Set(stains.map((s) => s.group))];
  filterBox.innerHTML = groups.map((g) =>
    `<button type="button" class="chip" data-group="${escapeHTML(g)}" aria-pressed="${g === "All"}">${escapeHTML(g)}</button>`).join("");

  nav.innerHTML = stains.map((s) => `<li><a href="#${s.id}">${escapeHTML(s.name.replace(/\s*\(.*\)$/, ""))}</a></li>`).join("");

  const stainName = Object.fromEntries(stains.map((s) => [s.id, s.name.replace(/\s*\(.*\)$/, "")]));

  root.innerHTML = stains.map((s) => {
    // Only slides whose photo was really made with this method are shown as pictures.
    const pictured = usage[s.id].filter((u) => u.inImage);
    const applied = usage[s.id].filter((u) => !u.inImage).sort((a, b) => a.slide.year - b.slide.year || a.slide.title.localeCompare(b.slide.title));
    return `
    <article class="stain-card reveal is-visible" id="${s.id}" data-group="${escapeHTML(s.group)}">
      <header>
        <div class="stain-swatches" aria-hidden="true">${s.results.map((r) => `<span style="background:${escapeHTML(r.swatch)}"></span>`).join("")}</div>
        <div>
          <span class="eyebrow">${escapeHTML(s.group)}</span>
          <h2>${escapeHTML(s.name)}</h2>
        </div>
      </header>
      <p>${escapeHTML(s.principle)}</p>
      <h3>Results</h3>
      <table class="stain-results">
        <tbody>${s.results.map((r) => `
          <tr><td><span class="swatch" style="background:${escapeHTML(r.swatch)}" aria-hidden="true"></span>${escapeHTML(r.colour)}</td><td>${escapeHTML(r.structure)}</td></tr>`).join("")}
        </tbody>
      </table>
      <h3>Used for</h3>
      <p>${escapeHTML(s.uses)}</p>
      ${pictured.length ? `
        <h3>Pictured with this stain in the Slide Lab (${pictured.length})</h3>
        <ul class="stain-pictured">${pictured.map((u) => `
          <li>
            <a href="lab.html?slide=${u.slide.id}">
              <img src="${escapeHTML(u.slide.image.replace("?width=900", "?width=320"))}" alt="${escapeHTML(u.slide.title)}, ${escapeHTML(stainName[s.id])}" loading="lazy" referrerpolicy="no-referrer">
              <span>${escapeHTML(u.slide.title)}</span>
            </a>
          </li>`).join("")}
        </ul>` : `<p class="muted small stain-none"><i class="fa-regular fa-image" aria-hidden="true"></i> None of the Slide Lab images use this method yet.</p>`}
      ${applied.length ? `
        <details class="stain-usage">
          <summary>Also used for ${applied.length} ${applied.length === 1 ? "tissue" : "tissues & organs"} (their Slide Lab images use other stains)</summary>
          <ul>${applied.map((u) => `
            <li>
              <a href="lab.html?slide=${u.slide.id}">${escapeHTML(u.slide.title)}</a>
              <small>Year ${u.slide.year} · Lab image: ${u.slide.imageStain ? escapeHTML(stainName[u.slide.imageStain]) : "stain not specified"}</small>
              <span>${escapeHTML(u.shows)}</span>
            </li>`).join("")}
          </ul>
        </details>` : ""}
    </article>`;
  }).join("");

  filterBox.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-group]");
    if (!chip) return;
    const g = chip.dataset.group;
    filterBox.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
    root.querySelectorAll(".stain-card").forEach((card) => { card.hidden = g !== "All" && card.dataset.group !== g; });
  });

  // Opened from a slide (stains.html#pas) or the table of contents: show that stain and open its usage list
  function focusHash() {
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!target || !target.classList.contains("stain-card")) return;
    if (target.hidden) filterBox.querySelector('[data-group="All"]').click();
    root.querySelectorAll(".is-target").forEach((c) => c.classList.remove("is-target"));
    target.querySelector("details")?.setAttribute("open", "");
    target.classList.add("is-target");
    target.scrollIntoView();
  }
  window.addEventListener("hashchange", focusHash);
  focusHash();
} catch (err) {
  console.error(err);
  root.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
    <h2>Couldn't load the staining guide</h2><p>Open the site through the server (npm start).</p></div>`;
}
