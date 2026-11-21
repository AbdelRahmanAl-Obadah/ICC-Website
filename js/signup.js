import {
  signUpUser,
  getCurrentUser,
  signOutAdmin,
  onAuthStateChanged,
  getProfile,
  friendlyAuthError,
  AuthNotConfiguredError,
} from "./auth.js";
import { STATUS, hasAnyPermission, landingPage } from "./permissions.js";
import { icon } from "./icons.js";

function lang() {
  return (window.ICC_I18N && window.ICC_I18N.getStoredLang()) || "en";
}
const T = (key) => window.ICC_I18N.t(key, lang());

const MIN_PASSWORD_LENGTH = 8;

function showError(message) {
  const el = document.querySelector("[data-signup-error]");
  if (!el) return;
  el.textContent = message;
  el.classList.add("is-visible");
}

function clearError() {
  const el = document.querySelector("[data-signup-error]");
  if (!el) return;
  el.textContent = "";
  el.classList.remove("is-visible");
}

function handleAuthError(err) {
  console.error("[ICC] Sign-up error:", err);
  if (err instanceof AuthNotConfiguredError) {
    showError(T("admin_error_not_configured"));
    return;
  }
  const msg = friendlyAuthError(err);
  showError(msg[lang()] || msg.en);
}

/* ------------------------------------------------------------------ */
/* Status view                                                         */
/* ------------------------------------------------------------------ */

// `icon` is a name from js/icons.js. These four are the only thing a
// signed-up student sees while they wait, so they carry real meaning:
// approved / rejected / on hold are not interchangeable, and the glyphs
// they used to be ("✓", "✕", "⏸") were the least reliably rendered
// characters on the site.
const STATUS_VIEW = {
  [STATUS.PENDING]: { icon: "clock", tone: "pending", titleKey: "signup_status_pending_title", bodyKey: "signup_status_pending_body" },
  [STATUS.ACTIVE]: { icon: "check-circle", tone: "active", titleKey: "signup_status_active_title", bodyKey: "signup_status_active_body" },
  [STATUS.REJECTED]: { icon: "x-circle", tone: "rejected", titleKey: "signup_status_rejected_title", bodyKey: "signup_status_rejected_body" },
  [STATUS.DISABLED]: { icon: "ban", tone: "disabled", titleKey: "signup_status_disabled_title", bodyKey: "signup_status_disabled_body" },
};

function showStatus(profile) {
  const formPanel = document.querySelector("[data-signup-panel]");
  const statusPanel = document.querySelector("[data-status-panel]");
  if (!formPanel || !statusPanel) return;

  const view = STATUS_VIEW[profile.status] || STATUS_VIEW[STATUS.PENDING];
  formPanel.hidden = true;
  document.querySelector("[data-signin-switch]").hidden = true;
  statusPanel.hidden = false;

  const iconMount = statusPanel.querySelector("[data-status-icon]");
  iconMount.innerHTML = icon(view.icon);
  // The colour carries the same information as the shape, for anyone who
  // reads the badge before the sentence under it.
  iconMount.setAttribute("data-status-tone", view.tone);
  statusPanel.querySelector("[data-status-title]").textContent = T(view.titleKey);
  statusPanel.querySelector("[data-status-body]").textContent = T(view.bodyKey);
  statusPanel.querySelector("[data-status-email]").textContent = profile.email || "";

  // An approved administrator gets a direct route into the panel rather
  // than being told to go and find it.
  const panelLink = statusPanel.querySelector("[data-status-panel-link]");
  panelLink.hidden = !hasAnyPermission(profile);
  if (panelLink.hidden) {
    panelLink.removeAttribute("href");
  } else {
    panelLink.href = `admin/${landingPage(profile)}`;
  }
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

function validate(form) {
  const name = form.displayName.value.trim();
  const email = form.email.value.trim();
  const password = form.password.value;
  const confirm = form.confirmPassword.value;

  if (!name) return T("signup_error_name");
  if (!email || form.email.validity.typeMismatch) return T("signup_error_email");
  if (password.length < MIN_PASSWORD_LENGTH) return T("signup_error_password_short");
  if (password !== confirm) return T("signup_error_password_match");
  if (!form.terms.checked) return T("signup_error_terms");
  return null;
}

let submitting = false;
let displayedProfile = null;

function resetStatus() {
  displayedProfile = null;
  document.querySelector("[data-status-panel]").hidden = true;
  document.querySelector("[data-signup-panel]").hidden = false;
  document.querySelector("[data-signin-switch]").hidden = false;
}

async function refreshStatus(user) {
  if (displayedProfile?.uid !== user.uid) resetStatus();
  const profile = await getProfile(user);
  if (getCurrentUser()?.uid !== user.uid) return;
  displayedProfile = profile;
  if (profile) {
    clearError();
    showStatus(profile);
  } else {
    resetStatus();
    const usesPassword = user.providerData.some((provider) => provider.providerId === "password");
    showError(T(usesPassword ? "signup_resume_registration" : "signup_error_no_profile"));
  }
}

function initForm() {
  const form = document.querySelector("[data-signup-form]");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return;
    clearError();

    const problem = validate(form);
    if (problem) {
      showError(problem);
      return;
    }

    const submitBtn = form.querySelector("[data-signup-submit]");
    submitting = true;
    submitBtn.disabled = true;
    try {
      const user = await signUpUser({
        email: form.email.value.trim(),
        password: form.password.value,
        displayName: form.displayName.value.trim(),
      });
      await refreshStatus(user);
      form.reset();
    } catch (err) {
      handleAuthError(err);
    } finally {
      submitting = false;
      submitBtn.disabled = false;
    }
  });
}

function initSignOut() {
  const btn = document.querySelector("[data-status-signout]");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      await signOutAdmin();
    } catch (error) {
      console.error("[ICC] Sign out failed:", error);
      showError(T("auth_signout_failed"));
    } finally {
      btn.disabled = false;
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initForm();
  initSignOut();

  onAuthStateChanged((user) => {
    if (submitting) return;
    if (user) {
      refreshStatus(user).catch(handleAuthError);
    } else {
      resetStatus();
      clearError();
    }
  });

  document.addEventListener("icc:languagechange", () => {
    if (displayedProfile) showStatus(displayedProfile);
  });
});
