// Behaviour shared by every page: navigation, theme, scroll effects, cookie banner.
import { toast } from "./ui.js";
import { getMe, logout } from "./api.js";

/* ---------- Mobile navigation ---------- */
const burger = document.querySelector(".burger");
const nav = document.getElementById("site-nav");

function setNav(open) {
  burger.setAttribute("aria-expanded", String(open));
  burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  nav.classList.toggle("is-open", open);
  document.body.classList.toggle("nav-open", open);
}

if (burger && nav) {
  burger.addEventListener("click", () => setNav(burger.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setNav(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setNav(false); });
  window.matchMedia("(min-width: 901px)").addEventListener("change", (e) => { if (e.matches) setNav(false); });
}

/* ---------- Highlight the current page in the menu ---------- */
const page = location.pathname.split("/").pop() || "index.html";
document.querySelectorAll(".nav__link").forEach((link) => {
  if (link.getAttribute("href") === page) link.setAttribute("aria-current", "page");
});

/* ---------- Light / dark theme ---------- */
// The saved theme is applied by a tiny inline script in <head> so the page never flashes.
document.querySelectorAll(".theme-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
  });
});

/* ---------- Header shadow + back-to-top button ---------- */
const header = document.querySelector(".header");
const scrollTop = document.createElement("button");
scrollTop.className = "scroll-top";
scrollTop.type = "button";
scrollTop.setAttribute("aria-label", "Back to top");
scrollTop.innerHTML = '<i class="fa-solid fa-arrow-up" aria-hidden="true"></i>';
scrollTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
document.body.append(scrollTop);

function onScroll() {
  const y = window.scrollY;
  header?.classList.toggle("is-scrolled", y > 10);
  scrollTop.classList.toggle("is-visible", y > 600);
}
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

/* ---------- Reveal sections as they scroll into view ---------- */
const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });

export function observeReveal(root = document) {
  root.querySelectorAll(".reveal:not(.is-visible)").forEach((el) => revealObserver.observe(el));
}
observeReveal();

/* ---------- Cookie banner ---------- */
if (!localStorage.getItem("cookieConsent")) {
  const banner = document.createElement("section");
  banner.className = "cookie";
  banner.setAttribute("aria-label", "Cookie consent");
  banner.innerHTML = `
    <h2>🍪 Cookies?</h2>
    <p>We only store your theme and cookie choice in your browser. Nothing is tracked.</p>
    <div class="cookie__actions">
      <button type="button" class="btn btn--primary" data-consent="accepted">Accept</button>
      <button type="button" class="btn btn--ghost" data-consent="declined">Decline</button>
    </div>`;
  banner.addEventListener("click", (e) => {
    const choice = e.target.closest("[data-consent]")?.dataset.consent;
    if (!choice) return;
    localStorage.setItem("cookieConsent", choice);
    banner.remove();
    toast(choice === "accepted" ? "Thanks! Preference saved." : "No problem, preference saved.");
  });
  document.body.append(banner);
}

/* ---------- Logged-in header ---------- */
getMe().then(({ user }) => {
  if (!user) return;
  document.querySelectorAll(".nav__actions").forEach((box) => {
    box.innerHTML = `
      <a class="btn btn--outline" href="account.html"><i class="fa-solid fa-circle-user" aria-hidden="true"></i> <span></span></a>
      <button type="button" class="btn btn--ghost" data-logout>Log out</button>`;
    box.querySelector("span").textContent = user.firstName;
    box.querySelector("[data-logout]").addEventListener("click", async () => {
      try { await logout(); } catch { /* the cookie is cleared server-side; reload anyway */ }
      location.href = "index.html";
    });
  });
  // Signed-in users don't need "create account" calls to action
  document.querySelectorAll('a.btn[href="register.html"]').forEach((a) => {
    if (a.closest(".nav__actions")) return;
    a.href = "account.html";
    a.textContent = "Go to my account";
  });
});

/* ---------- Footer year ---------- */
document.querySelectorAll("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });
