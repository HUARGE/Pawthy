import { apiFetch, getToken, getRole } from "./api.js";

function saveSession(data) {
  const token = data.access_token || data.token;

  if (token) sessionStorage.setItem("pawthy_token", token);
  if (data.role) sessionStorage.setItem("pawthy_role", data.role);
  if (data.user) {
    sessionStorage.setItem("pawthy_user", JSON.stringify(data.user));
  }
}

export function clearSession() {
  sessionStorage.removeItem("pawthy_token");
  sessionStorage.removeItem("pawthy_role");
  sessionStorage.removeItem("pawthy_user");
  sessionStorage.removeItem("pawthy_owner_id");
  sessionStorage.removeItem("pawthy_owner_tour_eligible");
}

export async function loginOwner(ownerId, password) {
  const data = await apiFetch("/auth/login", {
    method: "POST",
    auth: false,
    body: {
      owner_id: ownerId.trim(),
      password,
    },
  });

  clearSession();
  saveSession(data);

  sessionStorage.setItem("pawthy_owner_id", ownerId.trim());

  // Start on Pet Profile after a new sign-in.
  sessionStorage.removeItem(
    `pawthy_active_tab_${ownerId.trim()}`
  );


  // First login tutorial eligibility
  if (data.must_change_password) {
    sessionStorage.setItem("pawthy_owner_tour_eligible", "1");
  } else {
    sessionStorage.removeItem("pawthy_owner_tour_eligible");
  }

  return data;
}

export async function loginVeterinarian(email, password) {
  const data = await apiFetch("/auth/login", {
    method: "POST",
    auth: false,
    body: {
      email: email.trim(),
      password,
    },
  });

  clearSession();
  saveSession(data);

  return data;
}

export async function changePassword(
  currentPassword,
  newPassword,
  newPasswordConfirmation
) {
  await apiFetch("/auth/change-password", {
    method: "POST",
    body: {
      current_password: currentPassword,
      new_password: newPassword,
      new_password_confirmation: newPasswordConfirmation,
    },
  });

  // Enable tutorial after the mandatory password change
  const ownerId = sessionStorage.getItem("pawthy_owner_id");

  if (
    getRole() === "PET_OWNER" &&
    ownerId &&
    sessionStorage.getItem("pawthy_owner_tour_eligible") === "1"
  ) {
    const tourKey = `pawthy_owner_tour_${ownerId}`;

    try {
      if (!localStorage.getItem(tourKey)) {
        localStorage.setItem(tourKey, "NOT_STARTED");
      }
    } catch (err) {
      console.warn("Could not save tutorial status.", err);
    }
  }

  clearSession();
}

export async function logout() {
  // apiFetch captures the current token before its first await. Retire it
  // locally before late dashboard responses can trigger an expiry alert.
  const request = apiFetch("/auth/logout", { method: "POST" });
  clearSession();
  try {
    await request;
  } catch {
    // Ignore logout errors
  } finally {
    if (!getToken()) window.location.href = "login.html";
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
      role === "VETERINARIAN"
        ? "vet-dashboard.html"
        : "owner-dashboard.html";

    return null;
  }

  let user = null;

  try {
    user = JSON.parse(
      sessionStorage.getItem("pawthy_user") || "null"
    );
  } catch {
    user = null;
  }

  return { token, role, user };
}

export function initTheme(toggleBtnId = "theme-toggle") {
  const saved =
    localStorage.getItem("pawthy_theme") || "light";

  document.documentElement.setAttribute("data-theme", saved);

  const btn = document.getElementById(toggleBtnId);

  if (!btn) return;

  btn.textContent =
    saved === "dark" ? "☀️ Light" : "🌙 Dark";

  btn.addEventListener("click", async () => {
    const current =
      document.documentElement.getAttribute("data-theme") ||
      "light";

    const next = current === "dark" ? "light" : "dark";

    document.documentElement.setAttribute("data-theme", next);

    localStorage.setItem("pawthy_theme", next);

    btn.textContent =
      next === "dark" ? "☀️ Light" : "🌙 Dark";
  });
}