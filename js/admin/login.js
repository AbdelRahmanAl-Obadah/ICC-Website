import {
  signInUser,
  getProfile,
  signInWithGoogle,
  sendAdminPasswordReset,
  onAuthStateChanged,
  getCurrentUser,
  friendlyAuthError,
  AuthNotConfiguredError,
} from "../auth.js";
import { hasAnyPermission, landingPage } from "../permissions.js";

function lang() {
  return (window.ICC_I18N && window.ICC_I18N.getStoredLang()) || "en";
}

function showError(message) {
  const el = document.querySelector("[data-login-error]");
  if (!el) return;
  el.textContent = message;
  el.classList.add("is-visible");
}

function clearError() {
  const el = document.querySelector("[data-login-error]");
  if (!el) return;
  el.textContent = "";
  el.classList.remove("is-visible");
}

const params = new URLSearchParams(window.location.search);
const siteSignIn = params.get("site") === "1";
const reason = params.get("reason");
let signingIn = false;

async function afterSignIn(user) {
  const profile = await getProfile(user);
  if (getCurrentUser()?.uid !== user.uid) return;
  if (hasAnyPermission(profile)) {
    window.location.replace(siteSignIn ? "../index.html" : landingPage(profile));
  } else {
    window.location.replace("../signup.html");
  }
}

async function submitSignIn(signIn) {
  if (signingIn) return;
  clearError();
  signingIn = true;
  const buttons = document.querySelectorAll("[data-login-submit], [data-google-signin]");
  buttons.forEach((button) => { button.disabled = true; });
  try {
    await afterSignIn(await signIn());
  } catch (error) {
    handleAuthError(error);
  } finally {
    signingIn = false;
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function handleAuthError(err) {
  console.error("[ICC Admin] Auth error:", err);
  if (err instanceof AuthNotConfiguredError) {
    showError(window.ICC_I18N.t("admin_error_not_configured", lang()));
    return;
  }
  const msg = friendlyAuthError(err);
  showError(msg[lang()] || msg.en);
}

function initEmailForm() {
  const form = document.querySelector("[data-login-form]");
  if (!form) return;

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    submitSignIn(() => signInUser(email, password));
  });
}

function initGoogleButton() {
  document.querySelector("[data-google-signin]")?.addEventListener("click", () => {
    submitSignIn(signInWithGoogle);
  });
}

function initForgotPassword() {
  const trigger = document.querySelector("[data-forgot-password]");
  if (!trigger) return;

  trigger.addEventListener("click", () => {
    clearError();
    const body = document.createElement("div");
    const t = window.ICC_I18N.t;
    body.innerHTML = `
      <p>${t("admin_reset_lede", lang())}</p>
      <form data-reset-form class="admin-form">
        <div class="form-field">
          <label for="resetEmail">${t("admin_field_email", lang())}</label>
          <input type="email" id="resetEmail" name="email" required>
        </div>
        <div class="admin-login__error" data-reset-error role="alert"></div>
        <div class="admin-form__actions">
          <button type="submit" class="btn btn--primary" data-reset-submit>${t("admin_reset_send", lang())}</button>
        </div>
      </form>
    `;
    body.querySelector("[data-reset-form]").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = e.target.elements.email.value.trim();
      if (!email) return;
      const submitBtn = body.querySelector("[data-reset-submit]");
      if (submitBtn.disabled) return;
      const errorBox = body.querySelector("[data-reset-error]");
      errorBox.classList.remove("is-visible");
      submitBtn.disabled = true;
      try {
        await sendAdminPasswordReset(email);
        window.ICC_ADMIN_UI.successToast(t("admin_reset_sent", lang()));
        window.ICC_ADMIN_UI.closeModal();
      } catch (err) {
        if (err.code === "auth/user-not-found") {
          window.ICC_ADMIN_UI.successToast(t("admin_reset_sent", lang()));
          window.ICC_ADMIN_UI.closeModal();
        } else {
          errorBox.textContent = err instanceof AuthNotConfiguredError
            ? t("admin_error_not_configured", lang())
            : friendlyAuthError(err)[lang()];
          errorBox.classList.add("is-visible");
        }
      } finally {
        submitBtn.disabled = false;
      }
    });
    window.ICC_ADMIN_UI.openModal({ title: t("admin_reset_title", lang()), bodyEl: body, small: true });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const stopWatching = onAuthStateChanged((user) => {
    stopWatching();
    if (user && !signingIn && !reason) afterSignIn(user).catch(handleAuthError);
  });
  initEmailForm();
  initGoogleButton();
  initForgotPassword();

  // Accept reason links from older versions of the panel.
  const REASONS = {
    "not-admin": "admin_not_admin_error",
    pending: "admin_login_pending",
    disabled: "admin_login_disabled",
    rejected: "admin_login_rejected",
    "no-permissions": "admin_login_no_permissions",
  };
  if (reason && REASONS[reason]) {
    showError(window.ICC_I18N.t(REASONS[reason], lang()));
  }
});
