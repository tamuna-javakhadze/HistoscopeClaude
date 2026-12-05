// Server-side validation. Same rules as the browser (js/forms.js), but never trust the browser.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME = /^[A-Za-z0-9._-]{3,20}$/;
const PLANS = ["free", "basic", "premium"];
const BILLING = ["monthly", "yearly"];

export const clean = (v, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function passwordProblems(pw) {
  if (pw.length < 8) return "Password must be at least 8 characters.";
  if (pw.length > 128) return "Password is too long (max 128 characters).";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) return "Password needs upper- and lower-case letters.";
  if (!/\d/.test(pw)) return "Password needs a number.";
  if (!/[^A-Za-z0-9]/.test(pw)) return "Password needs a symbol.";
  return "";
}

export function validateRegistration(body) {
  const data = {
    firstName: clean(body.firstName, 50),
    lastName: clean(body.lastName, 50),
    email: clean(body.email, 254).toLowerCase(),
    username: clean(body.username, 20),
    password: typeof body.password === "string" ? body.password : "",
    plan: PLANS.includes(body.plan) ? body.plan : "free",
    billing: BILLING.includes(body.billing) ? body.billing : "monthly",
  };
  if (data.plan === "free") data.billing = "monthly";

  const errors = {};
  if (!data.firstName) errors.firstName = "Please enter your first name.";
  if (!data.lastName) errors.lastName = "Please enter your last name.";
  if (!EMAIL.test(data.email)) errors.email = "Please enter a valid email address.";
  if (!USERNAME.test(data.username)) errors.username = "3–20 characters: letters, numbers, dots, dashes or underscores.";
  const pw = passwordProblems(data.password);
  if (pw) errors.password = pw;
  if (body.terms !== true) errors.terms = "Please accept the terms to continue.";
  return { data, errors };
}

export function validatePlan(body) {
  if (!PLANS.includes(body.plan)) return { error: "Unknown plan." };
  const billing = body.plan === "free" ? "monthly" : BILLING.includes(body.billing) ? body.billing : "monthly";
  return { plan: body.plan, billing };
}
