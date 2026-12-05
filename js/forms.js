// Reusable form validation used by the log-in and register pages.
// Each field gets: an error message under it, aria-invalid for screen readers,
// and live feedback once the user has interacted with it.
import { toast } from "./ui.js";

export const PATTERNS = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  username: /^[A-Za-z0-9._-]{3,20}$/,
};

export const PASSWORD_RULES = {
  length: (v) => v.length >= 8,
  case: (v) => /[a-z]/.test(v) && /[A-Z]/.test(v),
  digit: (v) => /\d/.test(v),
  symbol: (v) => /[^A-Za-z0-9]/.test(v),
};

export function passwordScore(value) {
  return Object.values(PASSWORD_RULES).filter((rule) => rule(value)).length;
}

/**
 * @param {HTMLFormElement} form
 * @param {Record<string, (value: string, form: HTMLFormElement) => string>} rules
 *        field id -> function returning an error message ("" when valid)
 * @param {(data: FormData) => void} onSuccess
 */
export function setupForm(form, rules, onSuccess) {
  const touched = new Set();

  function check(id) {
    const input = form.querySelector(`#${id}`);
    const msg = form.querySelector(`#${id}-msg`);
    const value = input.type === "checkbox" ? (input.checked ? "on" : "") : input.value.trim();
    const error = rules[id](value, form);
    input.setAttribute("aria-invalid", String(Boolean(error)));
    input.classList.toggle("is-valid", !error && value !== "" && input.type !== "checkbox");
    if (msg) msg.textContent = error;
    return !error;
  }

  Object.keys(rules).forEach((id) => {
    const input = form.querySelector(`#${id}`);
    input.addEventListener("blur", () => { touched.add(id); check(id); });
    input.addEventListener(input.type === "checkbox" ? "change" : "input", () => {
      if (touched.has(id)) check(id);
      // Re-check a dependent field (e.g. "repeat password") when its partner changes.
      form.querySelectorAll(`[data-depends="${id}"]`).forEach((dep) => { if (touched.has(dep.id)) check(dep.id); });
    });
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    Object.keys(rules).forEach((id) => touched.add(id));
    const results = Object.keys(rules).map(check);
    if (results.every(Boolean)) {
      onSuccess(new FormData(form));
    } else {
      form.querySelector('[aria-invalid="true"]')?.focus();
    }
  });

  return { check };
}

/** Show / hide password buttons */
export function setupPasswordToggles(root = document) {
  root.querySelectorAll(".toggle-password").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.getAttribute("aria-controls"));
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.innerHTML = `<i class="fa-solid ${show ? "fa-eye-slash" : "fa-eye"}" aria-hidden="true"></i>`;
    });
  });
}

/** Links that are not implemented in this demo show a toast instead of reloading the page. */
export function setupDemoLinks(root = document) {
  root.querySelectorAll("[data-demo]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      toast(a.dataset.demo, "fa-circle-info");
    });
  });
}

/** Message above the submit button for errors that aren't about one field (wrong password, server down…). */
export function showFormError(form, message) {
  const box = form.querySelector(".form-error");
  if (!box) return;
  box.textContent = message;
  box.hidden = !message;
}

/** Show an error from the server under a specific field. */
export function setFieldError(form, id, message) {
  const input = form.querySelector(`#${id}`);
  const msg = form.querySelector(`#${id}-msg`);
  if (!input) return;
  input.setAttribute("aria-invalid", "true");
  input.classList.remove("is-valid");
  if (msg) msg.textContent = message;
}

/** Disable the submit button while a request is running. */
export function setBusy(form, busy, label = "Please wait…") {
  const btn = form.querySelector('[type="submit"]');
  if (!btn) return;
  if (busy) {
    btn.dataset.label = btn.textContent;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> ${label}`;
  } else if (btn.dataset.label) {
    btn.textContent = btn.dataset.label;
  }
  btn.disabled = busy;
  form.setAttribute("aria-busy", String(busy));
}
