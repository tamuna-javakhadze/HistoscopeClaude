// Log-in page: step 1 = email/username + password, step 2 (if 2FA is on) = authenticator or recovery code.
import { setupForm, setupPasswordToggles, setupDemoLinks, showFormError, setBusy } from "./forms.js";
import { api, getMe } from "./api.js";
import { toast } from "./ui.js";

const form = document.getElementById("login-form");
const card = form.closest(".auth__card");
const next = safeNext(new URLSearchParams(location.search).get("next"));

// Only allow redirects to our own pages
function safeNext(value) {
  return value && /^[a-z-]+\.html(\?[^#]*)?$/i.test(value) ? value : "account.html";
}

setupPasswordToggles();
setupDemoLinks();

// Already logged in? Skip the form.
getMe().then(({ user }) => { if (user) location.replace(next); });

setupForm(form, {
  identifier: (v) => (v ? "" : "Please enter your email or username."),
  password: (v) => (v ? "" : "Please enter your password."),
}, async (data) => {
  showFormError(form, "");
  setBusy(form, true, "Logging in…");
  try {
    const result = await api("/login", {
      method: "POST",
      body: {
        identifier: data.get("identifier"),
        password: data.get("password"),
        remember: data.get("remember") === "on",
      },
    });
    if (result.twoFactorRequired) return showCodeStep(result.challenge);
    location.href = next;
  } catch (err) {
    showFormError(form, err.message);
    setBusy(form, false);
  }
});

/* ---------- Step 2: two-factor code ---------- */
function showCodeStep(challenge) {
  const original = card.innerHTML;
  let useRecovery = false;

  card.innerHTML = `
    <div class="twofa-icon" aria-hidden="true"><i class="fa-solid fa-shield-halved"></i></div>
    <h1>Two-step verification</h1>
    <p id="code-help"></p>
    <form id="code-form" novalidate>
      <div class="field">
        <label for="code" id="code-label"></label>
        <input class="input code-input" id="code" name="code" required aria-describedby="code-help">
      </div>
      <p class="form-error" role="alert" hidden></p>
      <button class="btn btn--primary btn--block btn--lg" type="submit">Verify</button>
    </form>
    <p class="auth__switch">
      <button type="button" class="link-btn" id="switch-method"></button>
      · <button type="button" class="link-btn" id="start-over">Start over</button>
    </p>`;

  const codeForm = card.querySelector("#code-form");
  const input = card.querySelector("#code");

  function applyMode() {
    card.querySelector("#code-help").textContent = useRecovery
      ? "Enter one of the recovery codes you saved when you turned on two-step verification. Each code works once."
      : "Open your authenticator app and enter the 6-digit code for HistoScope.";
    card.querySelector("#code-label").textContent = useRecovery ? "Recovery code" : "6-digit code";
    card.querySelector("#switch-method").textContent = useRecovery ? "Use authenticator app" : "Use a recovery code";
    Object.assign(input, {
      value: "",
      placeholder: useRecovery ? "XXXX-XXXX-XXXX" : "123 456",
      inputMode: useRecovery ? "text" : "numeric",
      autocomplete: useRecovery ? "off" : "one-time-code",
      maxLength: useRecovery ? 14 : 7,
    });
    input.classList.toggle("code-input--recovery", useRecovery);
    showFormError(codeForm, "");
    input.focus();
  }

  card.querySelector("#switch-method").addEventListener("click", () => { useRecovery = !useRecovery; applyMode(); });
  card.querySelector("#start-over").addEventListener("click", () => location.reload());

  // Submit automatically once 6 digits are typed or pasted
  input.addEventListener("input", () => {
    if (!useRecovery && input.value.replace(/\D/g, "").length === 6) codeForm.requestSubmit();
  });

  let sending = false;
  codeForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (sending) return;
    const code = input.value.trim();
    if (!code) return showFormError(codeForm, "Please enter your code.");
    sending = true;
    showFormError(codeForm, "");
    setBusy(codeForm, true, "Checking…");
    try {
      const result = await api("/login/2fa", { method: "POST", body: { challenge, code } });
      if (result.usedRecoveryCode) {
        sessionStorage.setItem("flash", `You used a recovery code. ${result.recoveryCodesLeft} left. Consider generating new ones.`);
      }
      location.href = next;
    } catch (err) {
      showFormError(codeForm, err.message);
      setBusy(codeForm, false);
      input.select();
      sending = false;
      if (err.restart) {
        toast(err.message, "fa-triangle-exclamation", 5000);
        setTimeout(() => { card.innerHTML = original; location.reload(); }, 1500);
      }
    }
  });

  applyMode();
}
