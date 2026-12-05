// Slide Lab tabs: "Browse by tissue" (atlas) and "All slides" (searchable grid).
const tabs = { browse: document.getElementById("tab-browse"), all: document.getElementById("tab-all") };
const panels = { browse: document.getElementById("panel-browse"), all: document.getElementById("panel-all") };

function show(which, updateUrl = true) {
  for (const k of Object.keys(tabs)) {
    tabs[k].setAttribute("aria-selected", String(k === which));
    panels[k].hidden = k !== which;
  }
  if (updateUrl && which === "all" && location.hash) history.replaceState(null, "", location.pathname + location.search);
  if (updateUrl && which === "browse" && !location.hash) history.replaceState(null, "", location.pathname + "#browse");
}

tabs.browse.addEventListener("click", () => show("browse"));
tabs.all.addEventListener("click", () => show("all"));
tabs.browse.parentElement.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const next = document.activeElement === tabs.browse ? "all" : "browse";
  show(next);
  tabs[next].focus();
});
window.addEventListener("hashchange", () => { if (location.hash.startsWith("#t=") || location.hash === "#browse") show("browse", false); });

// Search, filters or a linked slide in the URL mean the user wants the grid.
const q = new URLSearchParams(location.search);
show(["q", "system", "year", "sort", "slide"].some((k) => q.has(k)) && !location.hash ? "all" : "browse", false);
