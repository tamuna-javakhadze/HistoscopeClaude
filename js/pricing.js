// Pricing page: monthly / yearly switch, and plan changes for logged-in users.
import { api, getMe } from "./api.js";
import { toast } from "./ui.js";

const buttons = document.querySelectorAll("[data-billing]");
let period = "monthly";

function setBilling(next) {
  period = next;
  buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.billing === period)));
  document.querySelectorAll("[data-monthly]").forEach((el) => { el.textContent = el.dataset[period]; });
  document.querySelectorAll("[data-note-monthly]").forEach((el) => {
    el.textContent = period === "yearly" ? el.dataset.noteYearly : el.dataset.noteMonthly;
  });
  document.querySelectorAll('.plan a[href^="register.html"]').forEach((a) => {
    const url = new URL(a.href);
    url.searchParams.set("billing", period);
    a.href = url.pathname.split("/").pop() + url.search;
  });
}

buttons.forEach((b) => b.addEventListener("click", () => setBilling(b.dataset.billing)));

// Logged in: the plan buttons switch your plan instead of going to sign-up.
getMe().then(({ user }) => {
  if (!user) return;
  document.querySelectorAll(".plan").forEach((card) => {
    const link = card.querySelector('a[href^="register.html"]');
    const plan = new URL(link.href).searchParams.get("plan");
    const isCurrent = () => user.plan === plan && (plan === "free" || user.billing === period);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = link.className;
    const refresh = () => {
      btn.textContent = isCurrent() ? "✓ Your current plan" : `Switch to ${plan[0].toUpperCase() + plan.slice(1)}`;
      btn.disabled = isCurrent();
    };
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        ({ user } = await api("/me/plan", { method: "PATCH", body: { plan, billing: period } }));
        toast(`You're now on the ${plan} plan. (Demo: no payment was taken.)`);
        document.querySelectorAll(".plan button.btn").forEach((b) => b.refresh());
      } catch (err) {
        toast(err.message, "fa-triangle-exclamation");
        refresh();
      }
    });
    btn.refresh = refresh;
    link.replaceWith(btn);
    refresh();
  });
  buttons.forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".plan button.btn").forEach((btn) => btn.refresh());
  }));
});
