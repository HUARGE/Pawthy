import { apiFetch } from "./api.js";

const grid = document.getElementById("owner-availability-grid");
const weekLabel = document.getElementById("owner-week-label");
const phone = document.getElementById("owner-clinic-phone");

let weekStart = getMonday(new Date());
let requestId = 0;

function getMonday(date) {
  const d = new Date(date);
  const day = d.getDay();

  d.setDate(d.getDate() - ((day + 6) % 7));
  d.setHours(0, 0, 0, 0);

  return d;
}

function dateISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDateTime(value) {
  return new Date(value).toLocaleString("en-GB", {
    timeZone: "Europe/Istanbul",
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

async function loadClinicContact() {
  try {
    const data = await apiFetch("/clinic/contact", {
      auth: false
    });

    phone.textContent = data.phone_number || "Not configured";

  } catch {
    phone.textContent = "Unable to load clinic contact.";
  }
}

async function loadCalendar() {
  const currentRequest = ++requestId;

  const end = new Date(weekStart);
  end.setDate(end.getDate() + 7);

  const lastDay = new Date(end);
  lastDay.setDate(lastDay.getDate() - 1);

  weekLabel.textContent =
    `${dateISO(weekStart)} — ${dateISO(lastDay)}`;

  grid.textContent = "Loading clinic availability...";

  const params = new URLSearchParams({
    view: "week",
    from: `${dateISO(weekStart)}T00:00:00+03:00`,
    to: `${dateISO(end)}T00:00:00+03:00`
  });

  try {
    const data = await apiFetch(
      `/availability/calendar?${params}`,
      { auth: false }
    );

    if (currentRequest !== requestId) return;

    grid.replaceChildren();

    const intervals = data.intervals || [];

    if (!intervals.length) {
      grid.textContent = "No availability published for this week.";
      return;
    }

    for (const slot of intervals) {
      const card = document.createElement("div");
      card.className = "owner-calendar-slot";

      const badge = document.createElement("span");

      const badges = {
        AVAILABLE: ["badge-success", "Available"],
        BUSY: ["badge-danger", "Busy"],
        CLOSED: ["badge-warning", "Closed"]
      };

      const [className, label] =
        badges[slot.status] || ["badge-info", "Unavailable"];

      badge.className = `badge ${className}`;
      badge.textContent = label;

      const details = document.createElement("p");

      details.textContent =
        `${formatDateTime(slot.starts_at)} – ` +
        `${formatDateTime(slot.ends_at)}`;

      card.append(badge, details);
      grid.appendChild(card);
    }

  } catch {
    if (currentRequest !== requestId) return;

    grid.textContent =
      "Could not load clinic availability. Please try again.";
  }
}

document.getElementById("owner-prev-week")
  .addEventListener("click", () => {
    weekStart.setDate(weekStart.getDate() - 7);
    void loadCalendar();
  });

document.getElementById("owner-next-week")
  .addEventListener("click", () => {
    weekStart.setDate(weekStart.getDate() + 7);
    void loadCalendar();
  });

document.querySelector('[data-tab="tab-appointments"]')
  .addEventListener("click", () => {
    void loadCalendar();
    void loadClinicContact();
  });

if (!document.getElementById("tab-appointments")
  .classList.contains("hidden")) {
  void loadCalendar();
  void loadClinicContact();
}