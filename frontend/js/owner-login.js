import {
  loginOwner,
  loginVeterinarian,
  changePassword,
  initTheme
} from "./auth.js";

import { getToken, getRole } from "./api.js";

initTheme("theme-toggle");

const byId = id => document.getElementById(id);

const login = byId("login-section");
const change = byId("change-password-section");
const loginForm = byId("login-form");
const changeForm = byId("change-password-form");
const alertBox = byId("login-alert");

let role = "PET_OWNER";
let busy = false;

function showAlert(message, type = "error") {
  alertBox.textContent = message;
  alertBox.className = `alert alert-${type} show`;
}

function clearAlert() {
  alertBox.className = "alert";
  alertBox.textContent = "";
}

function fieldError(id, message) {
  const input = byId(id);
  let error = byId(id + "-feedback");

  if (!error) {
    error = document.createElement("small");
    error.id = id + "-feedback";
    error.className = "field-feedback";
    error.setAttribute("aria-live", "polite");

    const anchor =
      input.closest(".password-wrapper") || input;

    anchor.insertAdjacentElement("afterend", error);

    const old = input.getAttribute("aria-describedby");

    input.setAttribute(
      "aria-describedby",
      [old, error.id].filter(Boolean).join(" ")
    );
  }

  error.textContent = message;

  input.setAttribute(
    "aria-invalid",
    message ? "true" : "false"
  );
}

function clearFields(form) {
  form.querySelectorAll("input").forEach(input => {
    fieldError(input.id, "");
  });
}

function failField(id, message) {
  fieldError(id, message);
  byId(id).focus();
}

function selectRole(next) {
  role = next;

  const vet = role === "VETERINARIAN";

  byId("role-owner-btn").classList.toggle("active", !vet);
  byId("role-vet-btn").classList.toggle("active", vet);

  byId("owner-id-group").classList.toggle("hidden", vet);
  byId("vet-email-group").classList.toggle("hidden", !vet);

  byId("owner_id").required = !vet;
  byId("vet_email").required = vet;

  clearFields(loginForm);
  clearAlert();
}

function setBusy(form, value) {
  busy = value;

  form.querySelector(
    'button[type="submit"]'
  ).disabled = value;
}

function installToggle(input) {
  if (input.closest(".password-wrapper")) return;

  const wrapper = document.createElement("div");
  wrapper.className = "password-wrapper";

  input.before(wrapper);
  wrapper.append(input);

  const toggle = document.createElement("button");

  toggle.type = "button";
  toggle.className = "password-toggle";
  toggle.textContent = "Show";

  toggle.setAttribute("aria-controls", input.id);
  toggle.setAttribute("aria-label", "Show password");

  toggle.addEventListener("click", () => {
    const show = input.type === "password";

    input.type = show ? "text" : "password";
    toggle.textContent = show ? "Hide" : "Show";

    toggle.setAttribute(
      "aria-label",
      show ? "Hide password" : "Show password"
    );
  });

  wrapper.append(toggle);
}

document.querySelectorAll('input[type="password"]')
  .forEach(installToggle);

[loginForm, changeForm].forEach(form => {
  form.noValidate = true;

  form.querySelectorAll("input").forEach(input => {
    input.addEventListener("input", () => {
      fieldError(input.id, "");
    });
  });
});

byId("role-owner-btn").addEventListener("click", () => {
  selectRole("PET_OWNER");
});

byId("role-vet-btn").addEventListener("click", () => {
  selectRole("VETERINARIAN");
});

const force = new URLSearchParams(location.search)
  .get("forcePasswordChange") === "1";

if (force && getToken()) {
  selectRole(
    getRole() === "VETERINARIAN"
      ? "VETERINARIAN"
      : "PET_OWNER"
  );

  byId("owner_id").value =
    sessionStorage.getItem("pawthy_owner_id") || "";

  login.classList.add("hidden");
  change.classList.remove("hidden");

  showAlert(
    "You must change your temporary password before continuing."
  );

} else if (force) {
  history.replaceState(null, "", location.pathname);
  showAlert("Please sign in to continue.");
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (busy) return;

  clearAlert();
  clearFields(loginForm);

  const identifier =
    role === "PET_OWNER"
      ? byId("owner_id")
      : byId("vet_email");

  const value = identifier.value.trim();
  const password = byId("password").value;

  if (!value) {
    return failField(
      identifier.id,
      role === "PET_OWNER"
        ? "Enter your Owner ID."
        : "Enter your email address."
    );
  }

  if (
    role === "VETERINARIAN" &&
    identifier.validity.typeMismatch
  ) {
    return failField(
      identifier.id,
      "Enter a valid email address."
    );
  }

  if (!password) {
    return failField("password", "Enter your password.");
  }

  setBusy(loginForm, true);

  try {
    const result =
      role === "PET_OWNER"
        ? await loginOwner(value, password)
        : await loginVeterinarian(value, password);

    if (result.must_change_password) {
      byId("current_password").value = password;
      byId("password").value = "";

      login.classList.add("hidden");
      change.classList.remove("hidden");

      showAlert(
        "Please set a new password before continuing."
      );

      return;
    }

    location.href =
      result.role === "VETERINARIAN"
        ? "vet-dashboard.html"
        : "owner-dashboard.html";

  } catch (error) {
    showAlert(
      error?.code === "TOO_MANY_REQUESTS"
        ? "Too many attempts. Please try again later."
        : "Sign in failed. Check your credentials or try again later."
    );

  } finally {
    setBusy(loginForm, false);
  }
});

function validatePassword(value) {
  if (value.length < 8) {
    return "Password must be at least 8 characters.";
  }

  if (/^\d+$/.test(value)) {
    return "Password cannot consist entirely of numbers.";
  }

  return "";
}

byId("new_password").addEventListener("input", () => {
  const value = byId("new_password").value;

  fieldError(
    "new_password",
    value ? validatePassword(value) : ""
  );
});

changeForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (busy) return;

  clearAlert();
  clearFields(changeForm);

  const current = byId("current_password").value;
  const next = byId("new_password").value;
  const confirmation =
    byId("new_password_confirmation").value;

  if (!current) {
    return failField(
      "current_password",
      "Enter your current password."
    );
  }

  const error = validatePassword(next);

  if (error) {
    return failField("new_password", error);
  }

  if (next === current) {
    return failField(
      "new_password",
      "The new password must differ from the current password."
    );
  }

  if (next !== confirmation) {
    return failField(
      "new_password_confirmation",
      "New passwords do not match."
    );
  }

  setBusy(changeForm, true);

  try {
    const ownerId =
      sessionStorage.getItem("pawthy_owner_id");

    await changePassword(current, next, confirmation);

    changeForm.reset();

    change.classList.add("hidden");
    login.classList.remove("hidden");

    selectRole(role);

    if (ownerId) {
      byId("owner_id").value = ownerId;
    }

    byId("password").value = "";

    history.replaceState(null, "", location.pathname);

    showAlert(
      "Password updated successfully. Sign in with your new password.",
      "success"
    );

    byId("password").focus();

  } catch (error) {
    const messages = [];

    const fields = [
      "current_password",
      "new_password",
      "new_password_confirmation"
    ];

    for (const item of error?.errors || []) {
      if (
        item.message &&
        fields.includes(item.field)
      ) {
        fieldError(item.field, item.message);
      } else if (item.message) {
        messages.push(item.message);
      }
    }

    if (messages.length) {
      showAlert(messages.join(" "));
    } else if (!error?.errors?.length) {
      showAlert(
        error?.detail || "Could not update password."
      );
    }

  } finally {
    setBusy(changeForm, false);
  }
});
