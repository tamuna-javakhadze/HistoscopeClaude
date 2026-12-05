// Account page → Security panel: turn two-step verification on/off and manage recovery codes.
import { api, getMe } from "./api.js";
import { escapeHTML, toast } from "./ui.js";

export function renderSecurity(panel, user) {
  const tf = user.twoFactor;

  panel.innerHTML = `
    <div class="security-head">
      <div>
        <h2>Two-step verification</h2>
        <p class="muted">Protect your account with a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…) in addition to your password.</p>
      </div>
      <span class="status ${tf.enabled ? "status--on" : "status--off"}">
        <i class="fa-solid ${tf.enabled ? "fa-shield-halved" : "fa-shield"}" aria-hidden="true"></i> ${tf.enabled ? "On" : "Off"}
      </span>
    </div>
    <div class="security-body"></div>`;

  const body = panel.querySelector(".security-body");

  if (!tf.enabled) {
    body.innerHTML = `<button type="button" class="btn btn--primary" data-action="setup"><i class="fa-solid fa-lock" aria-hidden="true"></i> Turn on two-step verification</button>`;
    body.querySelector("[data-action=setup]").addEventListener("click", () => startSetup(panel, body));
    return;
  }

  const low = tf.recoveryCodesLeft <= 3;
  body.innerHTML = `
    <p class="${low ? "warn" : "muted"}">
      <i class="fa-solid ${low ? "fa-triangle-exclamation" : "fa-key"}" aria-hidden="true"></i>
      ${tf.recoveryCodesLeft} of 10 recovery codes left${low ? ". Generate new ones soon." : "."}
    </p>
    <div class="security-actions">
      <button type="button" class="btn btn--outline" data-action="codes"><i class="fa-solid fa-rotate" aria-hidden="true"></i> New recovery codes</button>
      <button type="button" class="btn btn--ghost danger" data-action="disable">Turn off</button>
    </div>
    <div class="security-form"></div>`;

  const formBox = body.querySelector(".security-form");
  body.querySelector("[data-action=codes]").addEventListener("click", () => regenerate(panel, formBox));
  body.querySelector("[data-action=disable]").addEventListener("click", () => disable(panel, formBox));
}

/* ---------- Turning it on ---------- */
async function startSetup(panel, body) {
  body.innerHTML = `<p class="muted"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Preparing…</p>`;
  let setup;
  try {
    setup = await api("/2fa/setup", { method: "POST", body: {} });
  } catch (err) {
    body.innerHTML = `<p class="form-error">${escapeHTML(err.message)}</p>`;
    return;
  }

  body.innerHTML = `
    <ol class="setup-steps">
      <li>
        <strong>Scan this QR code</strong> with your authenticator app.
        <div class="qr-row">
          <img src="${setup.qr}" alt="QR code for setting up two-step verification" width="200" height="200" class="qr">
          <div>
            <p class="muted">Can't scan it? Enter this key manually:</p>
            <code class="secret">${escapeHTML(setup.secret)}</code>
            <button type="button" class="btn btn--ghost btn--sm" data-copy="${escapeHTML(setup.secret.replace(/ /g, ""))}"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy key</button>
            <p class="muted small">On your phone? <a class="link" href="${escapeHTML(setup.otpauthUrl)}">Open in authenticator app</a></p>
          </div>
        </div>
      </li>
      <li>
        <strong>Enter the 6-digit code</strong> the app shows to confirm.
        <form class="inline-form" novalidate>
          <label for="setup-code" class="visually-hidden">6-digit code</label>
          <input class="input code-input" id="setup-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" required>
          <button type="submit" class="btn btn--primary">Turn on</button>
          <button type="button" class="btn btn--ghost" data-action="cancel">Cancel</button>
        </form>
        <p class="form-error" role="alert" hidden></p>
      </li>
    </ol>`;

  wireCopy(body);
  body.querySelector("[data-action=cancel]").addEventListener("click", async () => {
    renderSecurity(panel, (await getMe({ refresh: true })).user);
  });

  const form = body.querySelector("form");
  const input = form.querySelector("input");
  const error = body.querySelector(".form-error");
  input.focus();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    try {
      const { recoveryCodes, user } = await api("/2fa/enable", { method: "POST", body: { code: input.value } });
      toast("Two-step verification is on. Other devices were signed out.", "fa-shield-halved", 5000);
      showRecoveryCodes(panel, recoveryCodes, user, true);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      input.select();
    }
  });
}

/* ---------- Recovery codes (shown once) ---------- */
function showRecoveryCodes(panel, codes, user, firstTime = false) {
  const body = panel.querySelector(".security-body");
  panel.querySelector(".status").outerHTML =
    `<span class="status status--on"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> On</span>`;

  body.innerHTML = `
    <div class="codes-box">
      <h3><i class="fa-solid fa-key" aria-hidden="true"></i> ${firstTime ? "Save your recovery codes" : "Your new recovery codes"}</h3>
      <p>If you lose your phone, each of these codes lets you log in <strong>once</strong>. Store them somewhere safe, like a password manager.
      ${firstTime ? "" : "Your old codes no longer work."} <strong>You won't see them again.</strong></p>
      <ul class="codes">${codes.map((c) => `<li><code>${escapeHTML(c)}</code></li>`).join("")}</ul>
      <div class="security-actions">
        <button type="button" class="btn btn--outline btn--sm" data-copy="${escapeHTML(codes.join("\n"))}"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy</button>
        <button type="button" class="btn btn--outline btn--sm" data-action="download"><i class="fa-solid fa-download" aria-hidden="true"></i> Download .txt</button>
      </div>
      <label class="checkbox"><input type="checkbox" id="saved-codes"> I've saved my recovery codes</label>
      <button type="button" class="btn btn--primary" data-action="done" disabled>Done</button>
    </div>`;

  wireCopy(body);
  body.querySelector("[data-action=download]").addEventListener("click", () => {
    const text = `HistoScope recovery codes for ${user.email}\nGenerated ${new Date().toLocaleString()}\nEach code can be used once.\n\n${codes.join("\n")}\n`;
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([text], { type: "text/plain" })),
      download: "histoscope-recovery-codes.txt",
    });
    a.click();
    URL.revokeObjectURL(a.href);
  });
  const done = body.querySelector("[data-action=done]");
  body.querySelector("#saved-codes").addEventListener("change", (e) => { done.disabled = !e.target.checked; });
  done.addEventListener("click", () => renderSecurity(panel, user));
}

/* ---------- New recovery codes ---------- */
function regenerate(panel, box) {
  box.innerHTML = `
    <form class="inline-form" novalidate>
      <label for="regen-code">Enter a code from your authenticator app to create new recovery codes:</label>
      <input class="input code-input" id="regen-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" required>
      <button type="submit" class="btn btn--primary">Create new codes</button>
    </form>
    <p class="form-error" role="alert" hidden></p>`;
  const input = box.querySelector("input");
  const error = box.querySelector(".form-error");
  input.focus();
  box.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    try {
      const { recoveryCodes, user } = await api("/2fa/recovery-codes", { method: "POST", body: { code: input.value } });
      showRecoveryCodes(panel, recoveryCodes, user);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      input.select();
    }
  });
}

/* ---------- Turning it off ---------- */
function disable(panel, box) {
  box.innerHTML = `
    <form class="stack-form" novalidate>
      <p class="warn"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Turning this off makes your account easier to break into.</p>
      <div class="field">
        <label for="off-password">Your password</label>
        <input class="input" type="password" id="off-password" autocomplete="current-password" required>
      </div>
      <div class="field">
        <label for="off-code">Authenticator or recovery code</label>
        <input class="input" id="off-code" autocomplete="one-time-code" placeholder="123 456" required>
      </div>
      <p class="form-error" role="alert" hidden></p>
      <button type="submit" class="btn btn--primary danger-bg">Turn off two-step verification</button>
    </form>`;
  const form = box.querySelector("form");
  const error = form.querySelector(".form-error");
  form.querySelector("#off-password").focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    try {
      const { user } = await api("/2fa/disable", {
        method: "POST",
        body: { password: form.querySelector("#off-password").value, code: form.querySelector("#off-code").value },
      });
      toast("Two-step verification is off.", "fa-shield");
      renderSecurity(panel, user);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      form.querySelector(err.field === "password" ? "#off-password" : "#off-code").select();
    }
  });
}

function wireCopy(root) {
  root.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        toast("Copied to clipboard.", "fa-copy");
      } catch {
        toast("Couldn't copy. Please select the text instead.", "fa-triangle-exclamation");
      }
    });
  });
}
