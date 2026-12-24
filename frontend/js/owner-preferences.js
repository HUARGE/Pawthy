import { apiFetch } from "./api.js";

export async function initOwnerTheme(onError) {
  const button = document.getElementById("theme-toggle");

  if (!button) return;

  const ownerId = sessionStorage.getItem("pawthy_owner_id");

  const key = ownerId
    ? `pawthy_theme_${ownerId}`
    : null;

  function applyTheme(theme) {
    const value = theme === "DARK" ? "dark" : "light";

    document.documentElement.setAttribute("data-theme", value);

    button.textContent = value === "dark"
      ? "\u2600\uFE0F Light"
      : "\uD83C\uDF19 Dark";

    button.setAttribute(
      "aria-pressed",
      String(value === "dark")
    );

    try {
      if (key) localStorage.setItem(key, value);
    } catch {
      // Storage is optional.
    }
  }

  let fallback = "LIGHT";

  try {
    if (key && localStorage.getItem(key) === "dark") {
      fallback = "DARK";
    }
  } catch {
    // Continue with light mode.
  }

  applyTheme(fallback);

  button.disabled = true;

  try {
    const data = await apiFetch("/me/theme");
    applyTheme(data.theme);
  } catch {
    onError?.("Could not load your saved theme preference.");
  } finally {
    button.disabled = false;
  }

  button.addEventListener("click", async () => {
    if (button.disabled) return;

    const current = document.documentElement
      .getAttribute("data-theme");

    const next = current === "dark" ? "LIGHT" : "DARK";

    button.disabled = true;

    try {
      const result = await apiFetch("/me/theme", {
        method: "PATCH",
        body: { theme: next }
      });

      applyTheme(result.theme);
    } catch {
      onError?.("Could not save your theme preference. Please try again.");
    } finally {
      button.disabled = false;
    }
  });
}
