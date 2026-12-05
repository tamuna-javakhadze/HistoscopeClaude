// Register page
import {
  setupForm, setupPasswordToggles, setupDemoLinks, showFormError, setBusy, setFieldError,
  PATTERNS, PASSWORD_RULES, passwordScore,
} from "./forms.js";
import { api, getMe } from "./api.js";

const form = document.getElementById("register-form");
const password = document.getElementById("password");
const strength = document.getElementById("strength");

setupPasswordToggles();
setupDemoLinks();

// Plan chosen on the pricing page (register.html?plan=premium&billing=yearly)
const params = new URLSearchParams(location.search);
const planId = ["free", "basic", "premium"].includes(params.get("plan")) ? params.get("plan") : "free";
const billing = params.get("billing") === "yearly" && planId !== "free" ? "yearly" : "monthly";
if (params.get("plan")) {
  const note = document.getElementById("plan-note");
  note.textContent = `Selected plan: ${planId[0].toUpperCase() + planId.slice(1)}${billing === "yearly" ? " (yearly)" : ""}`;
  note.hidden = false;
}

// Already logged in? Go to the account page.
getMe().then(({ user }) => { if (user) location.replace("account.html"); });

// Live password-strength meter
password.addEventListener("input", () => {
  const value = password.value;
  strength.dataset.score = value ? passwordScore(value) : 0;
  strength.querySelectorAll("[data-rule]").forEach((li) => {
    li.classList.toggle("ok", PASSWORD_RULES[li.dataset.rule](value));
  });
});

document.getElementById("password2").dataset.depends = "password";

const required = (label) => (v) => (v ? "" : `Please enter your ${label}.`);

// Server field names -> input ids
const FIELD_IDS = { firstName: "first-name", lastName: "last-name", email: "email", username: "username", password: "password", terms: "terms" };

setupForm(form, {
  "first-name": required("first name"),
  "last-name": required("last name"),
  email: (v) => (!v ? "Please enter your email." : PATTERNS.email.test(v) ? "" : "That doesn't look like a valid email address."),
  username: (v) => (!v ? "Please choose a username." :
    PATTERNS.username.test(v) ? "" : "3–20 characters: letters, numbers, dots, dashes or underscores (no spaces)."),
  password: (v) => (!v ? "Please choose a password." :
    passwordScore(v) === 4 ? "" : "Your password needs to meet all four requirements above."),
  password2: (v, f) => (!v ? "Please repeat your password." :
    v === f.password.value.trim() ? "" : "Passwords don't match."),
  terms: (v) => (v ? "" : "Please accept the terms to continue."),
}, async (data) => {
  showFormError(form, "");
  setBusy(form, true, "Creating your account…");
  try {
    await api("/register", {
      method: "POST",
      body: {
        firstName: data.get("first-name"),
        lastName: data.get("last-name"),
        email: data.get("email"),
        username: data.get("username"),
        password: data.get("password"),
        terms: data.get("terms") === "on",
        plan: planId,
        billing,
      },
    });
    location.href = "account.html?welcome=1";
  } catch (err) {
    // e.g. "email already exists": show it under the right field
    const fields = Object.entries(err.fields || {});
    fields.forEach(([name, message]) => setFieldError(form, FIELD_IDS[name], message));
    showFormError(form, err.message);
    setBusy(form, false);
    if (fields.length) document.getElementById(FIELD_IDS[fields[0][0]])?.focus();
  }
});
