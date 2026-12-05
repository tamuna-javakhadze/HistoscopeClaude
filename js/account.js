// Account page: profile, plan and quiz progress, all from the database.
import { getMe, logout } from "./api.js";
import { escapeHTML, toast } from "./ui.js";
import { renderSecurity } from "./security.js";

const root = document.getElementById("account");
const { user, quiz, offline } = await getMe();

if (!user) {
  if (offline) {
    root.innerHTML = `<div class="empty-state"><i class="fa-solid fa-server" aria-hidden="true"></i>
      <h2>The server isn't running</h2><p>Accounts are stored in the database. Start the site with <code>npm start</code>.</p></div>`;
  } else {
    location.replace("login.html?next=account.html");
  }
} else {
  const flash = sessionStorage.getItem("flash");
  if (flash) {
    sessionStorage.removeItem("flash");
    toast(flash, "fa-key", 7000);
  }
  if (new URLSearchParams(location.search).has("welcome")) {
    toast(`Welcome to HistoScope, ${user.firstName}! Your account is ready.`, "fa-champagne-glasses", 5000);
    history.replaceState(null, "", "account.html");
  }

  const planName = user.plan[0].toUpperCase() + user.plan.slice(1);
  const joined = new Date(user.createdAt.replace(" ", "T") + "Z").toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  const fmt = (d) => new Date(d.replace(" ", "T") + "Z").toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  const historyHtml = quiz.recent.length
    ? `<ul class="history">${quiz.recent.map((r) => {
        const pct = Math.round((r.score / r.total) * 100);
        return `<li><span>${fmt(r.created_at)}${r.label ? `<small>${escapeHTML(r.label)}</small>` : ""}</span><span class="history__bar"><span style="width:${pct}%"></span></span><strong>${r.score}/${r.total}</strong></li>`;
      }).join("")}</ul>`
    : `<p class="muted">No quizzes yet. <a href="quiz.html" class="link">Take your first one →</a></p>`;

  root.innerHTML = `
    <div class="account-grid">
      <section class="panel">
        <div class="profile">
          <div class="avatar" aria-hidden="true">${escapeHTML(user.firstName[0] + user.lastName[0])}</div>
          <div>
            <h2>${escapeHTML(user.firstName)} ${escapeHTML(user.lastName)}</h2>
            <p class="muted">@${escapeHTML(user.username)} · ${escapeHTML(user.email)}</p>
            <p class="muted">Member since ${joined}</p>
          </div>
        </div>
        <div class="plan-box">
          <div><span class="muted">Current plan</span><strong>${planName}${user.plan !== "free" ? ` <small>(${user.billing})</small>` : ""}</strong></div>
          <a href="pricing.html" class="btn btn--outline">Change plan</a>
        </div>
        <button type="button" class="btn btn--ghost" id="logout"><i class="fa-solid fa-arrow-right-from-bracket" aria-hidden="true"></i> Log out</button>
      </section>

      <section class="panel">
        <h2>Quiz progress</h2>
        <div class="stats">
          <div><strong>${quiz.attempts}</strong><span>quizzes taken</span></div>
          <div><strong>${quiz.best}%</strong><span>best score</span></div>
          <div><strong>${quiz.average}%</strong><span>average</span></div>
        </div>
        <h3>Recent results</h3>
        ${historyHtml}
        <a href="quiz.html" class="btn btn--primary">Take a quiz</a>
      </section>

      <section class="panel panel--wide" id="security" aria-labelledby="security-title"></section>
    </div>`;
  renderSecurity(document.getElementById("security"), user);
  document.querySelector("#security h2")?.setAttribute("id", "security-title");

  document.getElementById("logout").addEventListener("click", async () => {
    try { await logout(); } finally { location.href = "index.html"; }
  });
}
