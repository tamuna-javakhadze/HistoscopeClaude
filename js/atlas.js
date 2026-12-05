// Slide Lab → "Browse by tissue": a tissue tree you can drill into
// (e.g. Basic tissues › Connective tissue › Cartilage › Hyaline cartilage), ending in a gallery of
// micrographs with numbered pointers that explain what you see. State lives in the URL hash: #t=hyaline&i=2
import { loadData, loadStains, escapeHTML, attachImageFallback } from "./ui.js";

const root = document.getElementById("atlas");
let nodes = {};
let roots = [];
let stainName = {};
let parentOf = {};

/* ---------- helpers ---------- */
const leaves = (id) => {
  const n = nodes[id];
  return n.children ? n.children.flatMap(leaves) : [n];
};
const imageCount = (id) => leaves(id).reduce((sum, l) => sum + (l.images?.length || 0), 0);
const cover = (id) => leaves(id).find((l) => l.images?.length)?.images[0];
const thumb = (src, w = 480) => src.includes("Special:FilePath") ? src.replace(/\?width=\d+/, `?width=${w}`) : src;

function trail(id) {
  const path = [];
  for (let cur = id; cur; cur = parentOf[cur]) path.unshift(nodes[cur]);
  return path;
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  return { t: p.get("t"), i: Number(p.get("i")) || 0 };
}
function go(t, i = 0, replace = false) {
  const hash = t ? `#t=${encodeURIComponent(t)}${i ? `&i=${i}` : ""}` : "#browse";
  replace ? history.replaceState(null, "", hash) : (location.hash = hash);
  if (replace) render();
}

function breadcrumb(id) {
  const items = [`<a href="#browse">All tissues</a>`, ...trail(id).map((n, k, arr) =>
    k === arr.length - 1 ? `<span aria-current="page">${escapeHTML(n.name)}</span>` : `<a href="#t=${n.id}">${escapeHTML(n.name)}</a>`)];
  return `<nav class="crumbs" aria-label="Breadcrumb">${items.join('<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>')}</nav>`;
}

// "3 groups · 9 tissue types · 30 images", "3 tissue types · 11 images" or "4 images"
function countLine(node, types, pics) {
  const parts = [];
  const subgroups = (node.children || []).filter((k) => nodes[k].children).length;
  if (subgroups) parts.push(`${subgroups} ${subgroups === 1 ? "group" : "groups"}`);
  const organs = node.id === "organs" || node.id.startsWith("sys-");
  if (node.children) parts.push(organs ? `${types} ${types === 1 ? "organ" : "organs"}` : `${types} tissue ${types === 1 ? "type" : "types"}`);
  parts.push(`${pics} ${pics === 1 ? "image" : "images"}`);
  return parts.join(" · ");
}

/* ---------- group view: cards for the children ---------- */
function groupView(id) {
  const n = id ? nodes[id] : null;
  const kids = n ? n.children : roots;
  return `
    ${n ? breadcrumb(id) : ""}
    <header class="atlas-head">
      <h2>${n ? escapeHTML(n.name) : "Browse by tissue"}</h2>
      <p class="lead">${n ? escapeHTML(n.description || "") : "Start with a group, then narrow down to a specific tissue type to see several annotated micrographs of it."}</p>
    </header>
    <div class="atlas-grid">
      ${kids.map((k) => {
        const c = nodes[k], img = cover(k), types = leaves(k).length, pics = imageCount(k);
        return `
          <a class="atlas-card" href="#t=${c.id}">
            <div class="atlas-card__img">${img ? `<img src="${escapeHTML(thumb(img.src))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<div class="img-fallback"><i class="fa-solid fa-microscope"></i></div>'}</div>
            <div class="atlas-card__body">
              <h3>${escapeHTML(c.name)}</h3>
              <p>${countLine(c, types, pics)}</p>
            </div>
            <i class="fa-solid fa-arrow-right atlas-card__go" aria-hidden="true"></i>
          </a>`;
      }).join("")}
    </div>`;
}

/* ---------- leaf view: gallery with pointers ---------- */
function leafView(id, index) {
  const n = nodes[id];
  const images = n.images || [];
  const i = Math.min(Math.max(index, 0), Math.max(images.length - 1, 0));
  const img = images[i];
  const siblings = parentOf[id] ? nodes[parentOf[id]].children : [];
  const pos = siblings.indexOf(id);
  const prev = nodes[siblings[pos - 1]], next = nodes[siblings[pos + 1]];
  const notes = img?.annotations || [];
  const c = img?.credit || {};

  return `
    ${breadcrumb(id)}
    <div class="leaf">
      <header class="atlas-head">
        <h2>${escapeHTML(n.name)}</h2>
        <p class="lead">${escapeHTML(n.description || "")}</p>
      </header>

      ${img ? `
      <div class="viewer">
        <div class="viewer__stage">
          <div class="viewer__toolbar">
            <span class="muted small">Image ${i + 1} of ${images.length}${img.stain ? ` · ${escapeHTML(stainName[img.stain] || img.stain)}` : ""}${img.magnification ? ` · ${escapeHTML(img.magnification)}` : ""}</span>
            <div class="seg seg--sm" role="group" aria-label="Pointer labels">
              <button type="button" data-mode="labels" aria-pressed="true">Labels</button>
              <button type="button" data-mode="test" aria-pressed="false">Test yourself</button>
              <button type="button" data-mode="off" aria-pressed="false">Clean image</button>
            </div>
          </div>
          <figure class="viewer__figure" data-mode="labels">
            <div class="viewer__frame">
              <img src="${escapeHTML(img.src)}" alt="${escapeHTML(n.name)}: ${escapeHTML(img.caption || "micrograph")}" referrerpolicy="no-referrer">
              ${notes.map((a, k) => `
                <button type="button" class="pin" data-k="${k}" style="left:${a.x}%;top:${a.y}%" aria-label="${k + 1}: ${escapeHTML(a.label)}">
                  <span class="pin__dot">${k + 1}</span><span class="pin__label">${escapeHTML(a.label)}</span>
                </button>`).join("")}
            </div>
            <figcaption>
              ${img.caption ? `<p>${escapeHTML(img.caption)}</p>` : ""}
              <p class="muted small">Image: ${c.author ? `${escapeHTML(c.author)}, ` : ""}${c.url ? `<a href="${escapeHTML(c.url)}" target="_blank" rel="noopener">${escapeHTML(c.source || "source")}</a>` : escapeHTML(c.source || "")}${c.license ? ` (${escapeHTML(c.license)})` : ""}</p>
            </figcaption>
          </figure>
          ${images.length > 1 ? `
          <div class="viewer__thumbs" role="list">
            ${images.map((im, k) => `
              <a role="listitem" href="#t=${id}${k ? `&i=${k}` : ""}" class="viewer__thumb" ${k === i ? 'aria-current="true"' : ""} aria-label="Image ${k + 1}">
                <img src="${escapeHTML(thumb(im.src, 240))}" alt="" loading="lazy" referrerpolicy="no-referrer">
              </a>`).join("")}
          </div>` : ""}
        </div>

        <aside class="viewer__legend">
          <h3><i class="fa-solid fa-location-dot" aria-hidden="true"></i> What you see</h3>
          ${notes.length ? `<ol class="legend">${notes.map((a, k) => `
            <li data-k="${k}" tabindex="0">
              <span class="legend__n">${k + 1}</span>
              <div><strong class="legend__label">${escapeHTML(a.label)}</strong><span class="legend__text">${escapeHTML(a.text || "")}</span></div>
            </li>`).join("")}</ol>` : `<p class="muted">No pointers on this image yet; see the key features below.</p>`}
        </aside>
      </div>` : `<p class="muted">Images for this tissue are coming soon.</p>`}

      ${n.features?.length ? `
      <section class="leaf__block">
        <h3><i class="fa-solid fa-list-check" aria-hidden="true"></i> How to recognise it</h3>
        <ul class="key-points">${n.features.map((f) => `<li>${escapeHTML(f)}</li>`).join("")}</ul>
      </section>` : ""}
      ${n.where ? `<p class="leaf__where"><strong>Where it is found:</strong> ${escapeHTML(n.where)}</p>` : ""}
      ${n.differentiate?.length ? `
      <section class="leaf__block">
        <h3><i class="fa-solid fa-code-compare" aria-hidden="true"></i> How to tell it apart</h3>
        <div class="diff-grid">${n.differentiate.map((d) => `
          <div class="diff-card"><h4>vs. ${escapeHTML(d.vs)}</h4><p>${escapeHTML(d.how)}</p></div>`).join("")}
        </div>
      </section>` : ""}

      <nav class="chapter__pager" aria-label="Neighbouring tissues">
        ${prev ? `<a class="btn btn--ghost" href="#t=${prev.id}"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> ${escapeHTML(prev.name)}</a>` : "<span></span>"}
        ${next ? `<a class="btn btn--ghost" href="#t=${next.id}">${escapeHTML(next.name)} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>` : ""}
      </nav>
    </div>`;
}

/* ---------- interaction ---------- */
function wireLeaf() {
  const fig = root.querySelector(".viewer__figure");
  if (!fig) return;
  const img = fig.querySelector("img");
  attachImageFallback(img, "Image unavailable");

  const setActive = (k) => {
    root.querySelectorAll(".pin, .legend li").forEach((el) => el.classList.toggle("is-active", el.dataset.k === String(k)));
  };
  root.querySelectorAll(".pin").forEach((pin) => {
    pin.addEventListener("click", () => {
      if (fig.dataset.mode === "test") pin.classList.toggle("is-revealed");
      setActive(pin.dataset.k);
      root.querySelector(`.legend li[data-k="${pin.dataset.k}"]`)?.scrollIntoView({ block: "nearest" });
    });
    pin.addEventListener("mouseenter", () => setActive(pin.dataset.k));
  });
  root.querySelectorAll(".legend li").forEach((li) => {
    const act = () => setActive(li.dataset.k);
    li.addEventListener("mouseenter", act);
    li.addEventListener("focus", act);
    li.addEventListener("click", act);
  });
  root.querySelectorAll("[data-mode]").forEach((btn) => {
    if (btn.tagName !== "BUTTON") return;
    btn.addEventListener("click", () => {
      fig.dataset.mode = btn.dataset.mode;
      root.querySelector(".viewer").dataset.mode = btn.dataset.mode;
      root.querySelectorAll("button[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      root.querySelectorAll(".pin").forEach((p) => p.classList.remove("is-revealed"));
    });
  });
}

function render() {
  const { t, i } = readHash();
  const node = t && nodes[t];
  root.innerHTML = node && !node.children ? leafView(t, i) : groupView(node ? t : null);
  wireLeaf();
}

/* ---------- start ---------- */
try {
  const [atlas, stains] = await Promise.all([loadData("atlas"), loadStains().catch(() => [])]);
  stainName = Object.fromEntries(stains.map((s) => [s.id, s.name.replace(/\s*\(.*\)$/, "")]));
  nodes = Object.fromEntries(atlas.nodes.map((n) => [n.id, n]));
  roots = atlas.roots;
  for (const n of atlas.nodes) for (const c of n.children || []) parentOf[c] = n.id;

  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#t=") || location.hash === "#browse") {
      render();
      root.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  });
  render();
} catch (err) {
  console.error(err);
  root.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
    <h2>Couldn't load the tissue browser</h2><p>Open the site through the server (npm start).</p></div>`;
}

export { go };
