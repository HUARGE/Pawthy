import { apiFetch, getToken, getRole } from "./api.js";

function saveSession(data) {
  const token = data.access_token || data.token;
  if (token) sessionStorage.setItem("pawthy_token", token);
  if (data.role) sessionStorage.setItem("pawthy_role", data.role);
  if (data.user) sessionStorage.setItem("pawthy_user", JSON.stringify(data.user));
}

export function clearSession() {
  sessionStorage.removeItem("pawthy_token");
  sessionStorage.removeItem("pawthy_role");
  sessionStorage.removeItem("pawthy_user");
}

export async function loginOwner(ownerId, password) {
  const data = await apiFetch("/auth/login", {
    method: "POST",
    auth: false,
    body: { owner_id: ownerId.trim(), password },
  });
  saveSession(data);
  return data;
}

export async function loginVeterinarian(email, password) {
  const data = await apiFetch("/auth/login", {
    method: "POST",
    auth: false,
    body: { email: email.trim(), password },
  });
  saveSession(data);
  return data;
}

export async function changePassword(currentPassword, newPassword, newPasswordConfirmation) {
  await apiFetch("/auth/change-password", {
    method: "POST",
    body: {
      current_password: currentPassword,
      new_password: newPassword,
      new_password_confirmation: newPasswordConfirmation,
    },
  });
  clearSession();
}

export async function logout() {
  try {
    await apiFetch("/auth/logout", { method: "POST" });
  } catch {
    // Ignore logout errors
  } finally {
    clearSession();
    window.location.href = "login.html";
  }
}

export function requireRole(expectedRole) {
  const token = getToken();
  const role = getRole();

  if (!token || !role) {
    window.location.href = "login.html";
    return null;
  }

  if (expectedRole && role !== expectedRole) {
    window.location.href =
      role === "VETERINARIAN" ? "vet-dashboard.html" : "owner-dashboard.html";
    return null;
  }

  let user = null;
  try {
    user = JSON.parse(sessionStorage.getItem("pawthy_user") || "null");
  } catch {
    user = null;
  }

  return { token, role, user };
}

export function initTheme(toggleBtnId = "theme-toggle") {
  const saved = localStorage.getItem("pawthy_theme") || "light";
  document.documentElement.setAttribute("data-theme", saved);

  const btn = document.getElementById(toggleBtnId);
  if (!btn) return;

  btn.textContent = saved === "dark" ? "☀️ Light" : "🌙 Dark";

  btn.addEventListener("click", async () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("pawthy_theme", next);
    btn.textContent = next === "dark" ? "☀️ Light" : "🌙 Dark";

    if (getToken()) {
      try {
        await apiFetch("/me/theme", {
          method: "PATCH",
          body: { theme: next.toUpperCase() },
        });
      } catch {
        // Optional backend persistence
      }
    }
  });
}