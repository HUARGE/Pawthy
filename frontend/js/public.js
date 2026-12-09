import { apiFetch } from "./api.js";
import { initTheme } from "./auth.js";

initTheme("theme-toggle");

const alertBox = document.getElementById("public-alert");
let currentStartDate = getStartOfWeek(new Date());

function showAlert(message, type = "error") {
  alertBox.textContent = message;
  alertBox.className = `alert alert-${type} show`;
}

function getStartOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

function formatDayLabel(iso) {
  return new Date(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

async function loadClinicContact() {
  const msgEl = document.getElementById("clinic-message");
  const phoneEl = document.getElementById("clinic-phone");
  try {
    const data = await apiFetch("/clinic/contact", { auth: false });
    msgEl.textContent =
      data.display_message || "Call our clinic during open hours to book an appointment.";
    phoneEl.textContent = data.phone_number || "Not configured";
  } catch {
    msgEl.textContent = "Unable to load clinic contact details right now.";
    phoneEl.textContent = "—";
  }
}

async function loadAvailability() {
  const grid = document.getElementById("availability-grid");
  const label = document.getElementById("week-range-label");

  const fromDate = new Date(currentStartDate);
  const toDate = new Date(currentStartDate);
  toDate.setDate(toDate.getDate() + 6);

  const fromStr = formatDateISO(fromDate);
  const toStr = formatDateISO(toDate);
  label.textContent = `${fromStr} — ${toStr}`;

  try {
    const data = await apiFetch(
      `/availability/calendar?view=week&from=${fromStr}&to=${toStr}`,
      { auth: false }
    );
    const intervals = data.intervals || [];
    if (intervals.length === 0) {
      grid.innerHTML = `<p style="color: var(--muted);">No schedule intervals published for this week.</p>`;
      return;
    }

    grid.innerHTML = intervals
      .map((slot) => {
        const badgeClass =
          slot.status === "AVAILABLE"
            ? "badge-success"
            : slot.status === "BUSY"
            ? "badge-danger"
            : "badge-warning";
        return `
          <div class="slot-item status-${slot.status}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <strong>${formatDayLabel(slot.starts_at)}</strong>
              <span class="badge ${badgeClass}">${slot.status}</span>
            </div>
            <div style="font-size:0.88rem; color:var(--muted);">
              ${formatTime(slot.starts_at)} – ${formatTime(slot.ends_at)}
            </div>
          </div>
        `;
      })
      .join("");
  } catch (err) {
    grid.innerHTML = "";
    showAlert(err?.detail || "Could not load clinic availability calendar.");
  }
}

document.getElementById("prev-week-btn").addEventListener("click", () => {
  currentStartDate.setDate(currentStartDate.getDate() - 7);
  loadAvailability();
});

document.getElementById("next-week-btn").addEventListener("click", () => {
  currentStartDate.setDate(currentStartDate.getDate() + 7);
  loadAvailability();
});

loadClinicContact();
loadAvailability();