// Home page: hero slideshow + "Our experts" team grid.
import { prefersReducedMotion } from "./ui.js";
import { observeReveal } from "./main.js";

/* =========================================================
   Hero slideshow
   - all slides are in the HTML; we only switch the active class
   - autoplay pauses on hover/focus, when the tab is hidden,
     and is off for people who prefer reduced motion
   ========================================================= */
const hero = document.querySelector(".hero");
const slides = [...document.querySelectorAll(".hero__slide")];
const dotsBox = document.querySelector(".slider-dots");
const toggleBtn = document.querySelector('[data-slider="toggle"]');
const INTERVAL = 6000;

let current = 0;
let timer = null;
let userPaused = prefersReducedMotion();

const dots = slides.map((_, i) => {
  const dot = document.createElement("button");
  dot.type = "button";
  dot.className = "slider-dot";
  dot.setAttribute("aria-label", `Show image ${i + 1} of ${slides.length}`);
  dot.addEventListener("click", () => { goTo(i); restart(); });
  dotsBox.append(dot);
  return dot;
});

function goTo(index) {
  current = (index + slides.length) % slides.length;
  slides.forEach((s, i) => s.classList.toggle("is-active", i === current));
  dots.forEach((d, i) => d.setAttribute("aria-current", String(i === current)));
}

function play() {
  stop();
  if (!userPaused) timer = setInterval(() => goTo(current + 1), INTERVAL);
}
function stop() { clearInterval(timer); timer = null; }
function restart() { if (timer) play(); }

function updateToggle() {
  toggleBtn.setAttribute("aria-label", userPaused ? "Play slideshow" : "Pause slideshow");
  toggleBtn.innerHTML = `<i class="fa-solid ${userPaused ? "fa-play" : "fa-pause"}" aria-hidden="true"></i>`;
}

document.querySelector('[data-slider="prev"]').addEventListener("click", () => { goTo(current - 1); restart(); });
document.querySelector('[data-slider="next"]').addEventListener("click", () => { goTo(current + 1); restart(); });
toggleBtn.addEventListener("click", () => {
  userPaused = !userPaused;
  updateToggle();
  userPaused ? stop() : play();
});

hero.addEventListener("mouseenter", stop);
hero.addEventListener("mouseleave", play);
hero.addEventListener("focusin", stop);
hero.addEventListener("focusout", (e) => { if (!hero.contains(e.relatedTarget)) play(); });
document.addEventListener("visibilitychange", () => (document.hidden ? stop() : play()));

hero.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") { goTo(current - 1); }
  if (e.key === "ArrowRight") { goTo(current + 1); }
});

// Swipe on touch screens
let touchX = null;
hero.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
hero.addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 50) { goTo(current + (dx < 0 ? 1 : -1)); restart(); }
  touchX = null;
});

goTo(0);
updateToggle();
play();

/* =========================================================
   Team
   ========================================================= */
const TEAM = [
  { name: "Dr. Nino Beridze", role: "Head of Content", bio: "Epithelia & glands. 12 years teaching histology.", colors: ["#6200ff", "#00e69a"] },
  { name: "Dr. Giorgi Kapanadze", role: "Connective Tissue", bio: "Bone, cartilage and the extracellular matrix.", colors: ["#ff4fa0", "#6200ff"] },
  { name: "Dr. Ana Lomidze", role: "Neurohistology", bio: "Turns neurons and glia into something you can recognise.", colors: ["#00b37a", "#3a00a8"] },
  { name: "Dr. Luka Tsiklauri", role: "Digestive System", bio: "Gastroenterologist who loves a good intestinal villus.", colors: ["#ff8a00", "#ff4fa0"] },
  { name: "Dr. Mariam Gelashvili", role: "Blood & Immunity", bio: "Haematopathologist, author of our blood-smear series.", colors: ["#d6264f", "#6200ff"] },
  { name: "Dr. Sandro Abashidze", role: "Cardio & Respiratory", bio: "Pathologist focused on vessels, heart and lungs.", colors: ["#0077ff", "#00e69a"] },
  { name: "Elene Chikovani", role: "Medical Illustrator", bio: "Draws the diagrams that make slides make sense.", colors: ["#9a6bff", "#ff4fa0"] },
  { name: "Davit Meladze", role: "Assessment Design", bio: "Writes the quizzes that get you exam-ready.", colors: ["#00a3a3", "#6200ff"] },
];
const VISIBLE = 4;

const grid = document.getElementById("team-grid");
const teamToggle = document.getElementById("team-toggle");

const initials = (name) => name.replace(/^Dr\.\s*/, "").split(" ").map((p) => p[0]).join("").slice(0, 2);

function memberCard({ name, role, bio, colors }) {
  const card = document.createElement("article");
  card.className = "member reveal";
  card.innerHTML = `
    <div class="avatar" style="--a:${colors[0]};--b:${colors[1]}" aria-hidden="true">${initials(name)}</div>
    <h3></h3>
    <p class="member__role"></p>
    <p class="member__bio"></p>`;
  card.querySelector("h3").textContent = name;
  card.querySelector(".member__role").textContent = role;
  card.querySelector(".member__bio").textContent = bio;
  return card;
}

function renderTeam(showAll) {
  grid.replaceChildren(...TEAM.slice(0, showAll ? TEAM.length : VISIBLE).map(memberCard));
  teamToggle.setAttribute("aria-expanded", String(showAll));
  teamToggle.textContent = showAll ? "Show fewer" : "Meet the whole team";
  observeReveal(grid);
}

teamToggle.addEventListener("click", () => {
  renderTeam(teamToggle.getAttribute("aria-expanded") !== "true");
});
renderTeam(false);
