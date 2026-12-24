import { apiFetch } from "./api.js";

let appointmentItems = [];
let reminderItems = [];
let busy = false;
let failedSources = [];

const byId = id => document.getElementById(id);

async function allItems(path) {
  let cursor = null;
  const items = [];

  do {
    const separator = path.includes("?") ? "&" : "?";

    const data = await apiFetch(
      path + separator + "limit=100" +
      (cursor ? "&cursor=" + encodeURIComponent(cursor) : "")
    );

    if (Array.isArray(data)) return data;

    if (!Array.isArray(data?.items)) {
      throw new Error("Invalid notification response.");
    }

    items.push(...data.items);
    cursor = data.next_cursor;
  } while (cursor);

  return items;
}

function formatDate(value) {
  if (!value) return "";

  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);

  const date = new Date(
    dateOnly ? value + "T00:00:00" : value
  );

  if (Number.isNaN(date.getTime())) return "";

  const options = {
    day: "numeric",
    month: "short",
    year: "numeric"
  };

  if (!dateOnly) {
    options.hour = "2-digit";
    options.minute = "2-digit";
  }

  return date.toLocaleString("en-GB", options);
}

function formatLabel(value) {
  return String(value || "")
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, text => text.toUpperCase());
}

function setStatus(message) {
  byId("notification-status").textContent = message;
}

function setBusy(value) {
  busy = value;

  byId("refresh-notifications").disabled = value;

  document.querySelectorAll(".notification-read-btn")
    .forEach(button => button.disabled = value);
}

function createNotification(item, type) {
  const row = document.createElement("article");
  row.className = "notification-row";

  const content = document.createElement("div");
  content.className = "notification-content";

  const title = document.createElement("h4");
  const description = document.createElement("p");
  const date = document.createElement("small");

  if (type === "appointment") {
    title.textContent = item.kind === "CANCELLED"
      ? "Appointment cancelled"
      : "Appointment updated";

    description.textContent = item.kind === "CANCELLED"
      ? "Your clinic appointment was cancelled."
      : "Your clinic appointment details have changed.";

    date.textContent = formatDate(item.starts_at);
  } else {
    title.textContent = "Vaccination reminder";

    description.textContent =
      `${item.pet_name} - ${item.vaccine_name}`;

    date.textContent =
      `Due: ${formatDate(item.due_date)} | ${formatLabel(item.status)}`;
  }

  content.append(title, description, date);

  const actions = document.createElement("div");
  actions.className = "notification-actions";

  if (item.read_at) {
    const label = document.createElement("span");
    label.className = "badge badge-success";
    label.textContent = "Read";

    actions.appendChild(label);
  } else {
    row.classList.add("notification-unread");

    const label = document.createElement("span");
    label.className = "badge badge-warning";
    label.textContent = "New";

    const button = document.createElement("button");

    button.type = "button";
    button.className =
      "btn btn-secondary notification-read-btn";

    button.textContent = "Mark as read";
    button.disabled = busy;

    button.addEventListener("click", () => {
      markAsRead(item, type);
    });

    actions.append(label, button);
  }

  row.append(content, actions);

  return row;
}

function renderNotifications() {
  const count = byId("notification-count");
  const appointments = byId("appointment-notifications");
  const reminders = byId("reminder-notifications");

  const unread = [
    ...appointmentItems,
    ...reminderItems
  ].filter(item => !item.read_at).length;

  count.textContent = failedSources.length
    ? `${unread} unread (partial)`
    : `${unread} unread`;

  appointments.replaceChildren();
  reminders.replaceChildren();

  if (!appointmentItems.length) {
    appointments.textContent = failedSources.includes("appointments")
      ? "Appointment notifications could not be loaded."
      : "No appointment notifications.";
  }

  if (!reminderItems.length) {
    reminders.textContent = failedSources.includes("reminders")
      ? "Vaccination notifications could not be loaded."
      : "No active vaccination reminders.";
  }

  appointmentItems.forEach(item => {
    appointments.appendChild(
      createNotification(item, "appointment")
    );
  });

  reminderItems.forEach(item => {
    reminders.appendChild(
      createNotification(item, "reminder")
    );
  });
}

async function markAsRead(item, type) {
  if (busy) return;

  const id = encodeURIComponent(item.id);

  const path = type === "appointment"
    ? `/me/appointment-notifications/${id}`
    : `/vaccination-reminders/${id}/read`;

  setBusy(true);
  setStatus("Saving...");

  try {
    const result = await apiFetch(path, {
      method: "PATCH",
      body: { read: true }
    });

    item.read_at = result.read_at;

    renderNotifications();
    setStatus("Notification marked as read.");
  } catch {
    setStatus("Could not mark notification as read. Please try again.");
  } finally {
    setBusy(false);
  }
}

export async function refreshOwnerNotifications() {
  if (busy || !byId("owner-notification-panel")) return;

  setBusy(true);
  setStatus("Loading notifications...");

  try {
    const [appointments, reminders] = await Promise.allSettled([
      allItems("/me/appointment-notifications"),
      allItems("/vaccination-reminders")
    ]);

    failedSources = [];

    if (appointments.status === "fulfilled") {
      appointmentItems = appointments.value;
    } else {
      appointmentItems = [];
      failedSources.push("appointments");
    }

    if (reminders.status === "fulfilled") {
      reminderItems = reminders.value;
    } else {
      reminderItems = [];
      failedSources.push("reminders");
    }

    appointmentItems.sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at))
    );

    reminderItems.sort((a, b) =>
      String(a.due_date).localeCompare(String(b.due_date))
    );

    renderNotifications();

    setStatus(failedSources.length
      ? "Some notifications could not be loaded. Please refresh."
      : "");
  } finally {
    setBusy(false);
  }
}

export function initOwnerNotifications() {
  const panel = byId("owner-notification-panel");

  if (!panel) return;

  byId("refresh-notifications").addEventListener(
    "click",
    refreshOwnerNotifications
  );

  panel.addEventListener("toggle", () => {
    if (panel.open) void refreshOwnerNotifications();
  });

  void refreshOwnerNotifications();
}
