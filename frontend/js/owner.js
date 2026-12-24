
import { initOwnerTheme } from "./owner-preferences.js";
import {
  initOwnerNotifications,
  refreshOwnerNotifications
} from "./owner-notifications.js";

import { loadPrivatePet, clearPrivatePet } from "./owner-private.js";
import { apiFetch } from "./api.js";
import { requireRole, logout } from "./auth.js";

const session = requireRole("PET_OWNER");
// Owner backend preference integration
if (session) {
  void initOwnerTheme(message => showAlert(message));
}

if (session?.user?.full_name) {
  document.getElementById("owner-name-label").textContent = session.user.full_name;
}

document.getElementById("logout-btn").addEventListener("click", () => {
  const currentOwner = sessionStorage.getItem("pawthy_owner_id");

  if (currentOwner) {
    sessionStorage.removeItem(
      `pawthy_active_tab_${currentOwner}`
    );
  }

  void logout();
});

const alertBox = document.getElementById("dash-alert");
let pets = [];
let selectedPet = null;
let editingObservationId = null;
let reminderRequestId = 0;
let appointmentRequestId = 0;
const ownerId = sessionStorage.getItem("pawthy_owner_id");
const activeTabKey = ownerId
  ? `pawthy_active_tab_${ownerId}`
  : null;
  const selectedPetKey = ownerId
  ? `pawthy_selected_pet_${ownerId}`
  : null;


const draftKey = ownerId
  ? `pawthy_health_draft_${ownerId}`
  : null;

function saveObservationDraft() {
  if (!draftKey || !selectedPet) return;

  const symptoms = Array.from(
    document.querySelectorAll(".symptom-checkbox:checked")
  ).map((cb) => ({
    code: cb.value,
    description:
      document.querySelector(
        `.other-desc-input[data-for-code="${CSS.escape(cb.value)}"]`
      )?.value || "",
  }));

  const draft = {
    petId: selectedPet.id,
    editingObservationId: editingObservationId,
    observedAt: document.getElementById("observed_at").value,
    normalNoConcerns: document.getElementById("normal_no_concerns").checked,
    notes: document.getElementById("obs_notes").value,
    symptoms: symptoms,
  };

  sessionStorage.setItem(draftKey, JSON.stringify(draft));
  const cancelBtn = document.getElementById("obs-cancel-edit-btn");

cancelBtn.textContent = editingObservationId
  ? "Cancel Edit"
  : "Discard Draft";

cancelBtn.classList.remove("hidden");
}

function clearObservationDraft() {
  if (draftKey) {
    sessionStorage.removeItem(draftKey);
  }
}
async function restoreObservationDraft() {
  if (!draftKey) return;

  const rawDraft = sessionStorage.getItem(draftKey);
  if (!rawDraft) return;

  try {
    const draft = JSON.parse(rawDraft);

    const pet = pets.find(
      (p) => String(p.id) === String(draft.petId)
    );

    if (!pet) return;

    selectedPet = pet;
    renderPetPills();

    populateObservationForEdit({
      id: draft.editingObservationId,
      observed_at: draft.observedAt,
      normal_no_concerns: draft.normalNoConcerns,
      notes: draft.notes,
      observations: draft.symptoms.map((symptom) => ({
        symptom_code: symptom.code,
        custom_description: symptom.description,
      })),
    });

    if (!draft.editingObservationId) {
      editingObservationId = null;

      document.getElementById("obs-submit-btn").textContent =
        "Save Entry";

   document.getElementById("obs-cancel-edit-btn")
  .classList.remove("hidden");

document.getElementById("obs-cancel-edit-btn").textContent =
  "Discard Draft";

      document.getElementById("obs-form-title").textContent =
        "Log Daily Health Observation";
    }

    document.getElementById("observed_at").value =
      draft.observedAt;

    await loadAllSelectedPetData();




showAlert(
  "Your unsaved health entry has been restored.",
  "success"
);

  } catch (err) {
    console.error("Could not restore draft.", err);
  }
}

function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function allItems(path) {
  let cursor = null;
  const items = [];
  do {
    const separator = path.includes("?") ? "&" : "?";
    const page = await apiFetch(path + separator + "limit=100" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    if (Array.isArray(page)) return page;
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return items;
}


function getSpeciesAvatarSvg(speciesCode, size = 18) {
  const code = (speciesCode || "").toUpperCase();
  if (code === "CAT") {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5Z"/><path d="M8 14v.5"/><path d="M16 14v.5"/><path d="M11.25 16.25h1.5L12 17l-.75-.75Z"/></svg>`;
  }
  if (code === "DOG") {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5.172C10 3.782 8.423 2.679 6.5 3c-2.823.47-4.113 6.006-4 7 .08.703 1.725 1.722 3.656 1 1.261-.472 1.96-1.45 2.344-2.5"/><path d="M14.267 5.172c0-1.39 1.577-2.493 3.5-2.172 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5"/><path d="M8 14v.5"/><path d="M16 14v.5"/><path d="M11.25 16.25h1.5L12 17l-.75-.75Z"/><path d="M4.42 11.247A13.152 13.152 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444c0-1.061-.162-2.2-.493-3.309m-9.243-6.082A8.801 8.801 0 0 1 12 5c.78 0 1.5.108 2.161.306"/></svg>`;
  }
  if (code === "BIRD") {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 7h.01"/><path d="M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20"/><path d="m20 7 2 .5-2 .5"/><path d="M10 18v3"/><path d="M14 17.75V21"/><path d="M7 18a6 6 0 0 0 3.84-10.61"/></svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/></svg>`;
}

function emptyStateHtml(text) {
  return `<div class="empty-state-box">
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/></svg>
    <p>${escapeHtml(text)}</p>
  </div>`;
}

function errorStateHtml(text) {
  return `<div class="empty-state-box" style="border-color: var(--danger); color: var(--danger);">
    <p>${escapeHtml(text)}</p>
  </div>`;
}

function showAlert(msg, type = "error") {
  alertBox.textContent = msg;
  alertBox.className = `alert alert-${type} show`;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function clearAlert() {
  alertBox.className = "alert";
}

function toIsoWithLocalOffset(localDateTimeValue) {
  if (!localDateTimeValue) return null;
  const dateObj = new Date(localDateTimeValue);
  if (Number.isNaN(dateObj.getTime())) return null;

  const tzOffsetMinutes = -dateObj.getTimezoneOffset();
  const sign = tzOffsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(tzOffsetMinutes);
  const pad = (n) => String(n).padStart(2, "0");

  const year = dateObj.getFullYear();
  const month = pad(dateObj.getMonth() + 1);
  const day = pad(dateObj.getDate());
  const hours = pad(dateObj.getHours());
  const minutes = pad(dateObj.getMinutes());
  const seconds = pad(dateObj.getSeconds());
  const offsetHours = pad(Math.floor(absOffset / 60));
  const offsetMins = pad(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMins}`;
}

function toDatetimeLocalValue(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

async function fetchAllPaginated(basePath, queryParams = {}) {
  const allItems = [];
  let cursor = null;

  do {
    const params = new URLSearchParams();
    Object.entries(queryParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        params.set(k, String(v));
      }
    });
    if (cursor) {
      params.set("cursor", cursor);
    }
    const qs = params.toString();
    const url = qs ? `${basePath}?${qs}` : basePath;
    const data = await apiFetch(url);

    if (Array.isArray(data)) {
      allItems.push(...data);
      break;
    }

    const pageItems = data?.items || [];
    allItems.push(...pageItems);
    cursor = data?.next_cursor || null;
  } while (cursor);

  return allItems;
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    clearAlert();
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
    btn.classList.add("active");
    if (activeTabKey) {
  sessionStorage.setItem(activeTabKey, btn.dataset.tab);
}
    document.getElementById(btn.dataset.tab).classList.remove("hidden");

    if (btn.dataset.tab === "tab-vaccines") {
      void loadVaccinationReminders();
    }

    if (btn.dataset.tab === "tab-appointments") {
      void loadAppointments();
    }
  });
});


// Pet birthday celebration
let birthdayDismissed = false;

function renderPetBirthday(petList) {
  const banner = document.getElementById("pet-birthday-banner");
  const title = document.getElementById("pet-birthday-title");

  if (!banner || !title) return;

  const today = new Date();

  const birthdayPets = petList.filter(pet => {
    if (
      pet.archived_by_owner ||
      pet.clinical_status !== "ACTIVE" ||
      !pet.date_of_birth
    ) return false;

    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
      pet.date_of_birth
    );

    if (!match) return false;

    return (
      Number(match[1]) <= today.getFullYear() &&
      Number(match[2]) === today.getMonth() + 1 &&
      Number(match[3]) === today.getDate()
    );
  });

  if (!birthdayPets.length || birthdayDismissed) {
    banner.classList.add("hidden");
    return;
  }

  const names = new Intl.ListFormat("en", {
    style: "long",
    type: "conjunction"
  }).format(birthdayPets.map(pet => pet.name));

  title.textContent = `Happy Birthday, ${names}!`;
  banner.classList.remove("hidden");
}

document.getElementById("birthday-close-btn")
  ?.addEventListener("click", () => {
    birthdayDismissed = true;

    document.getElementById("pet-birthday-banner")
      .classList.add("hidden");
  });

async function loadPets() {
  const includeArchived = document.getElementById("include-archived-toggle").checked;
  const pillsContainer = document.getElementById("pet-pills");

  try {
    pets = await allItems(`/pets?include_archived=${includeArchived}`);
    renderPetBirthday(pets);

    if (pets.length === 0) {
      pillsContainer.innerHTML = "";
      document.getElementById("no-pet-msg").classList.remove("hidden");
      document.getElementById("pet-profile-content").classList.add("hidden");
      selectedPet = null;
      clearPrivatePet();

      document.getElementById("owner-care-summary")
        ?.classList.add("hidden");
      await loadVaccinationReminders();
      document.getElementById("vaccine-history-list").innerHTML =
        emptyStateHtml("Select a pet to view vaccination records.");
      return;
    }

    document.getElementById("no-pet-msg").classList.add("hidden");
    document.getElementById("pet-profile-content").classList.remove("hidden");

    if (!selectedPet || !pets.some((p) => String(p.id) === String(selectedPet.id))) {
      const savedPetId = selectedPetKey
  ? sessionStorage.getItem(selectedPetKey)
  : null;

selectedPet = pets.find(
  p => String(p.id) === savedPetId
) || pets[0];
    } else {
      selectedPet = pets.find((p) => String(p.id) === String(selectedPet.id));
    }

    renderPetPills();
    await loadAllSelectedPetData();
  } catch (err) {
    pillsContainer.innerHTML = "";
    clearPrivatePet();
    document.getElementById("pet-profile-content").classList.add("hidden");
    showAlert(err?.detail || "Could not load your pets from the server.");
  }
}

function renderPetPills() {
  const pillsContainer = document.getElementById("pet-pills");
  pillsContainer.innerHTML = pets
    .map((pet) => {
      const isActive = selectedPet && pet.id === selectedPet.id;
      const isArchived = pet.archived_by_owner;
      return `
        <button type="button"
          class="pet-pill ${isActive ? "active" : ""} ${isArchived ? "archived" : ""}"
          data-pet-id="${pet.id}">
          <span class="pet-avatar-sm">${getSpeciesAvatarSvg(pet.species_code, 16)}</span><span>${escapeHtml(pet.name)} ${isArchived ? "(Archived)" : ""}</span>
        </button>
      `;
    })
    .join("");

  pillsContainer.querySelectorAll(".pet-pill").forEach((btn) => {
  btn.addEventListener("click", async () => {
  if (String(selectedPet?.id) === btn.dataset.petId) return;

  if (draftKey && sessionStorage.getItem(draftKey)) {
    const confirmed = window.confirm(
      "You have an unsaved health entry. " +
      "Switching pets will discard this draft. Continue?"
    );

    if (!confirmed) return;

    clearObservationDraft();
  }

  selectedPet = pets.find(
    (p) => String(p.id) === btn.dataset.petId
  );

  resetObservationForm();
  renderPetPills();
  await loadAllSelectedPetData();
});
  });
}

document.getElementById("include-archived-toggle")
  .addEventListener("change", async (e) => {
    if (!e.target.checked && selectedPet?.archived_by_owner) {
      if (draftKey && sessionStorage.getItem(draftKey)) {
        const confirmed = window.confirm(
          "You have an unsaved health entry. Discard this draft?"
        );

        if (!confirmed) {
          e.target.checked = true;
          return;
        }

        clearObservationDraft();
      }

      resetObservationForm();
    }

    await loadPets();
  });

function updateCareSummary(id, value) {
  const element = document.getElementById(id);

  if (element) {
    element.textContent = String(value);
  }
}

document.querySelectorAll("[data-care-tab]").forEach(button => {
  button.addEventListener("click", () => {
    const tab = Array.from(
      document.querySelectorAll(".tab-btn")
    ).find(item => item.dataset.tab === button.dataset.careTab);

    tab?.click();
  });
});

async function loadAllSelectedPetData() {
  if (!selectedPet) return;

  document.getElementById("owner-care-summary")
    ?.classList.remove("hidden");
  if (selectedPetKey) {
  sessionStorage.setItem(
    selectedPetKey,
    String(selectedPet.id)
  );
}
  renderPetProfile();
  await Promise.all([
    loadPrivatePet(selectedPet.id),
    loadObservations(),
    loadMedicalRecords(),
    loadVaccinations(),
    loadVaccinationReminders(),
  ]);
}

function renderPetProfile() {
  const p = selectedPet;
  const isArchived = p.archived_by_owner;

  document.getElementById("pet-title-name").textContent = p.name || "Pet Details";
  const avatarLg = document.getElementById("pet-avatar-lg");
  if (avatarLg) avatarLg.innerHTML = getSpeciesAvatarSvg(p.species_code, 26);

  const subBreed = document.getElementById("pet-subtitle-breed");
  if (subBreed) {
    const speciesLabel =
      p.species_code === "OTHER" && p.other_species_name
        ? `OTHER (${p.other_species_name})`
        : p.species_code;
    subBreed.textContent = [
  p.species_code === "OTHER" && p.other_species_name
    ? `Other (${p.other_species_name})`
    : formatOwnerLabel(p.species_code),
  p.breed
].filter(Boolean).join(" • ");
  }

  const badge = document.getElementById("pet-status-badge");
  badge.textContent = isArchived ? "Archived" : formatOwnerLabel(p.clinical_status);
  badge.className = `badge ${isArchived ? "badge-warning" : "badge-success"}`;

  document.getElementById("pet-species").textContent =
    p.species_code === "OTHER" && p.other_species_name
      ? `OTHER (${p.other_species_name})`
      : formatOwnerLabel(p.species_code);
  document.getElementById("pet-breed").textContent = p.breed || "—";
  document.getElementById("pet-sex").textContent = formatOwnerLabel(p.sex);

  const accuracyTag = p.birth_date_accuracy === "ESTIMATED" ? " (Estimated)" : "";
  document.getElementById("pet-birth").textContent = p.date_of_birth
    ? `${formatOwnerDate(p.date_of_birth)}${accuracyTag}`
    : "—";

  document.getElementById("pet-lifestage").textContent = formatOwnerLabel(p.life_stage);
  document.getElementById("pet-microchip").textContent =
    p.microchip_status === "YES" ? p.microchip_number || "Yes" : "No";

  document.getElementById("toggle-archive-btn").disabled = false;
  document.getElementById("toggle-archive-btn").removeAttribute("title");
  document.getElementById("toggle-archive-btn").textContent = isArchived
    ? "Restore Pet from Archive"
    : "Archive Pet";
}

document.getElementById("toggle-archive-btn").addEventListener("click", async () => {
  if (!selectedPet) return;
  const isArchived = selectedPet.archived_by_owner;
  if (!isArchived && !window.confirm("Archive this pet? You can restore it later.")) return;
  const willHidePet =
  !isArchived &&
  !document.getElementById("include-archived-toggle").checked;

if (willHidePet && draftKey && sessionStorage.getItem(draftKey)) {
  if (!window.confirm("Archive this pet and discard its unsaved draft?")) {
    return;
  }
}
  try {
    await apiFetch(`/pets/${selectedPet.id}/archive`, {
      method: "PATCH",
      body: { archived: !isArchived },
    });
    if (willHidePet) {
  clearObservationDraft();
  resetObservationForm();
}
    showAlert(isArchived ? "Pet restored." : "Pet archived.", "success");
    await loadPets();
    void refreshOwnerNotifications();
  } catch (err) {
    showAlert(err?.detail || "Could not update archive status.");
  }
});

async function loadSymptoms() {
  const container = document.getElementById("symptoms-container");
  try {
    const data = await apiFetch("/symptoms");
    const catalog = Array.isArray(data) ? data : data?.items || [];

    if (catalog.length === 0) {
      container.innerHTML = emptyStateHtml("No symptom categories returned by server.");
      return;
    }

    const grouped = catalog.reduce((acc, item) => {
      const cat = item.category || "OTHER";
      acc[cat] = acc[cat] || [];
      acc[cat].push(item);
      return acc;
    }, {});

    container.innerHTML = Object.entries(grouped)
      .map(([category, items]) => {
        const safeCat = escapeHtml(category);
        return `
        <details class="symptom-category" >
  <summary>${escapeHtml(formatOwnerLabel(category))}</summary>
  <div class="symptom-options">
            ${items
              .map((s) => {
                const safeCode = escapeHtml(s.code);
                const isOther = String(s.code || "").endsWith("_OTHER");
                const displayName = escapeHtml(s.display_name || s.label || s.name || s.code);
                return `
                  <div>
                    <label class="symptom-check">
                      <input type="checkbox" class="symptom-checkbox" value="${s.code}" data-category="${category}" data-is-other="${isOther}" />
                      <span>${escapeHtml(s.display_name || s.code)}</span>
                    </label>
                    ${
                      isOther
                        ? `<input type="text" class="form-control other-desc-input hidden" data-for-code="${safeCode}" placeholder="Describe symptom..." style="margin-top:6px; font-size:0.85rem;" />`
                        : ""
                    }
                  </div>
                `;
              })
                       .join("")}
          </div>
        </details>
      `;
      })
      .join("");

    container.querySelectorAll(".symptom-checkbox").forEach((cb) => {
      cb.addEventListener("change", () => {
        if (cb.dataset.isOther === "true") {
          const input = container.querySelector(
            `.other-desc-input[data-for-code="${CSS.escape(cb.value)}"]`
          );
          if (input) {
            input.classList.toggle("hidden", !cb.checked);
            if (!cb.checked) input.value = "";
          }
        }
      });
    });
  } catch (err) {
    container.innerHTML = errorStateHtml(
      err?.detail || "Could not load symptom catalog from server."
    );
  }
}

document.getElementById("normal_no_concerns").addEventListener("change", (e) => {
  const checked = e.target.checked;
  document.querySelectorAll(".symptom-checkbox").forEach((cb) => {
    if (checked) cb.checked = false;
    cb.disabled = checked;
  });
  document.querySelectorAll(".other-desc-input").forEach((inp) => {
    if (checked) {
      inp.value = "";
      inp.classList.add("hidden");
    }
  });
});
const observationForm = document.getElementById("observation-form");

observationForm.addEventListener("input", saveObservationDraft);
observationForm.addEventListener("change", saveObservationDraft);

function setDefaultObservedAt() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  document.getElementById("observed_at").value = now.toISOString().slice(0, 16);
}

function resetObservationForm() {
  editingObservationId = null;
  const submitBtn = document.getElementById("obs-submit-btn");
  const cancelBtn = document.getElementById("obs-cancel-edit-btn");
  const formTitle = document.getElementById("obs-form-title");
  if (submitBtn) submitBtn.textContent = "Save Entry";
  if (cancelBtn) cancelBtn.classList.add("hidden");
  if (formTitle) formTitle.textContent = "Log Daily Health Observation";

  document.getElementById("normal_no_concerns").checked = false;
  document.getElementById("obs_notes").value = "";
  document.querySelectorAll(".symptom-checkbox").forEach((cb) => {
    cb.checked = false;
    cb.disabled = false;
  });
  document.querySelectorAll(".other-desc-input").forEach((inp) => {
    inp.value = "";
    inp.classList.add("hidden");
  });
  setDefaultObservedAt();
}

const cancelEditBtn = document.getElementById("obs-cancel-edit-btn");
if (cancelEditBtn) {
  cancelEditBtn.addEventListener("click", () => {
    clearAlert();
    clearObservationDraft();
    resetObservationForm();
  });
}

function populateObservationForEdit(obs) {
  resetObservationForm();
  editingObservationId = obs.id;

  const submitBtn = document.getElementById("obs-submit-btn");
  const cancelBtn = document.getElementById("obs-cancel-edit-btn");
  const formTitle = document.getElementById("obs-form-title");
  if (submitBtn) submitBtn.textContent = "Update Entry";
  if (cancelBtn) cancelBtn.classList.remove("hidden");
  if (formTitle) formTitle.textContent = "Edit Health Observation";

  document.getElementById("observed_at").value = toDatetimeLocalValue(obs.observed_at);
  document.getElementById("obs_notes").value = obs.notes || "";

  if (obs.normal_no_concerns) {
    const normalCb = document.getElementById("normal_no_concerns");
    normalCb.checked = true;
    normalCb.dispatchEvent(new Event("change"));
  } else {
    (obs.observations || []).forEach((item) => {
      const cb = document.querySelector(
        `.symptom-checkbox[value="${CSS.escape(item.symptom_code)}"]`
      );
      if (cb) {
        cb.checked = true;
        cb.closest("details")?.setAttribute("open", "");
        cb.dispatchEvent(new Event("change"));
        if (cb.dataset.isOther === "true" && item.custom_description) {
          const inp = document.querySelector(
            `.other-desc-input[data-for-code="${CSS.escape(item.symptom_code)}"]`
          );
          if (inp) inp.value = item.custom_description;
        }
      }
    });
  }
  saveObservationDraft();

  document.getElementById("observation-form").scrollIntoView({ behavior: "smooth" });
}

document.getElementById("observation-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  if (!selectedPet) {
    showAlert("Please select a pet first.");
    return;
  }

  const rawDate = document.getElementById("observed_at").value.trim();
  const normalNoConcerns = document.getElementById("normal_no_concerns").checked;
  const notes = document.getElementById("obs_notes").value.trim();

  const observations = [];
 if (!normalNoConcerns) {
  for (const cb of document.querySelectorAll(".symptom-checkbox:checked")) {
    const entry = {
      category: cb.dataset.category,
      symptom_code: cb.value
    };

    if (cb.dataset.isOther === "true") {
      const descInput = document.querySelector(
        `.other-desc-input[data-for-code="${CSS.escape(cb.value)}"]`
      );

      const customDesc = descInput ? descInput.value.trim() : "";

      if (!customDesc) {
        showAlert("Please enter a custom description for selected 'Other' symptom.");
        descInput?.focus();
        return;
      }

      entry.custom_description = customDesc;
    }

    observations.push(entry);
  }
}

  if (!normalNoConcerns && observations.length === 0 && !notes) {
    showAlert("Please select a symptom, check 'Normal / No Concerns', or enter a note.");
    return;
  }
  if (!rawDate || Number.isNaN(new Date(rawDate).getTime())) {
  showAlert("Please select a valid date and time.");
  return;
}

if (new Date(rawDate).getTime() > Date.now()) {
  showAlert("Observation time cannot be in the future.");
  return;
}

  const isoObservedAt = toIsoWithLocalOffset(rawDate);
  const payload = {
    ...(isoObservedAt ? { observed_at: isoObservedAt } : {}),
    normal_no_concerns: normalNoConcerns,
    observations,
    ...(notes ? { notes } : editingObservationId ? { notes: "" } : {}),
  };

  try {
    if (!selectedPet) return;
   const isEditing = Boolean(editingObservationId);

const endpoint = isEditing
  ? `/pets/${selectedPet.id}/observations/${editingObservationId}`
  : `/pets/${selectedPet.id}/observations`;

await apiFetch(endpoint, {
  method: isEditing ? "PATCH" : "POST",
  body: payload,
});
clearObservationDraft();
    showAlert(
  isEditing
    ? "Daily health entry updated."
    : "Daily health entry saved.",
  "success"
);

resetObservationForm();
await loadObservations();
  } catch (err) {
    showAlert(
  err?.errors?.[0]?.message ||
  err?.detail ||
  "Could not save observation."
);
  }
});
function getLocalDateKey(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return null;

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function renderHealthAnalytics(items) {
  const period = Number(
    document.getElementById("analytics-period").value
  ) || 7;

  const days = new Map();
  const today = new Date();

  for (let i = period - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);

    days.set(getLocalDateKey(date), {
      logged: false,
      normal: false,
      concern: false,
      symptoms: new Set(),
    });
  }

  items.forEach((obs) => {
    const dateKey = getLocalDateKey(obs.observed_at);
    const day = days.get(dateKey);

    if (!day) return;

    day.logged = true;

    if (obs.normal_no_concerns) {
      day.normal = true;
    }

    const symptoms = obs.observations || [];

    if (symptoms.length > 0) {
      day.concern = true;

      symptoms.forEach((symptom) => {
        if (symptom.symptom_code) {
          day.symptoms.add(symptom.symptom_code);
        }
      });
    }
  });

  const dailyData = Array.from(days.values());

  const loggedDays = dailyData.filter(
    (day) => day.logged
  ).length;

  const normalDays = dailyData.filter(
    (day) => day.normal && !day.concern
  ).length;

  const concernDays = dailyData.filter(
    (day) => day.concern
  ).length;

  const noDataDays = period - loggedDays;

  document.getElementById("stat-logged-days").textContent =
    loggedDays;

  document.getElementById("stat-normal-days").textContent =
    normalDays;

  document.getElementById("stat-concern-days").textContent =
    concernDays;

  document.getElementById("stat-no-data-days").textContent =
    noDataDays;
    const symptomCounts = new Map();

days.forEach((day) => {
  day.symptoms.forEach((code) => {
    symptomCounts.set(
      code,
      (symptomCounts.get(code) || 0) + 1
    );
  });
});

const frequencyEl = document.getElementById(
  "symptom-frequency"
);

const sortedSymptoms = Array.from(
  symptomCounts.entries()
).sort((a, b) => b[1] - a[1]);

if (sortedSymptoms.length === 0) {
  frequencyEl.innerHTML = `
    <p>No symptoms reported in this period.</p>
  `;
} else {
  frequencyEl.innerHTML = sortedSymptoms
    .map(([code, count]) => {
      const label = code
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/^./, (char) => char.toUpperCase());

      const percentage = (count / period) * 100;

      return `
        <div class="symptom-frequency-item">
          <div class="symptom-frequency-header">
            <span>${escapeHtml(label)}</span>
            <strong>
              ${count} / ${period} days
            </strong>
          </div>

          <div class="symptom-frequency-track">
            <div class="symptom-frequency-bar"
                 style="width:${percentage}%;">
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}
    const trendEl = document.getElementById("observation-trend");

trendEl.innerHTML = `
  <div class="health-trend-grid">
    ${Array.from(days.entries()).map(([date, day]) => {
      let status = "no-data";
      let label = "No data";

      if (day.concern) {
        status = "concern";
        label = "Concerns";
      } else if (day.normal) {
        status = "normal";
        label = "Normal";
      } else if (day.logged) {
        status = "notes";
        label = "Notes only";
      }

      const dateLabel = new Date(
        date + "T00:00:00"
      ).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
      });

      return `
        <div class="health-trend-day"
             title="${escapeHtml(dateLabel + ": " + label)}">
          <div class="trend-indicator trend-${status}"
               role="img"
               aria-label="${escapeHtml(dateLabel + ": " + label)}">
          </div>
          <span>${escapeHtml(dateLabel)}</span>
        </div>
      `;
    }).join("")}
  </div>

  <div class="health-trend-legend">
    <span><i class="trend-normal"></i> Normal</span>
    <span><i class="trend-concern"></i> Concerns</span>
    <span><i class="trend-notes"></i> Notes only</span>
    <span><i class="trend-no-data"></i> No data</span>
  </div>
`;
}
document.getElementById("analytics-period")
  .addEventListener("change", async () => {
    if (!selectedPet) return;

    await loadObservations();
  });
function filterObservationHistory(items) {
  const period = document.getElementById("history-period").value;

  const sorted = [...items].sort(
    (a, b) => new Date(b.observed_at) - new Date(a.observed_at)
  );

  if (period === "all") return sorted;

  let startDate;
  let endDate;

  if (period === "custom") {
    startDate = document.getElementById("history-start-date").value;
    endDate = document.getElementById("history-end-date").value;

    if (!startDate || !endDate) return null;
    if (startDate > endDate) return null;
  } else {
    const today = new Date();
    const start = new Date(today);

    start.setDate(today.getDate() - Number(period) + 1);

    startDate = getLocalDateKey(start);
    endDate = getLocalDateKey(today);
  }

  return sorted.filter((obs) => {
    const date = getLocalDateKey(obs.observed_at);

    return date && date >= startDate && date <= endDate;
  });
}

document.getElementById("history-period")
  .addEventListener("change", async (e) => {
    document.getElementById("history-custom-range")
      .classList.toggle("hidden", e.target.value !== "custom");

    if (selectedPet) await loadObservations();
  });

["history-start-date", "history-end-date"].forEach((id) => {
  document.getElementById(id).addEventListener("change", async () => {
    if (selectedPet) await loadObservations();
  });
});
async function loadObservations() {
  const listEl = document.getElementById("observations-list");
  try {
    const petId = selectedPet.id;
    const items = await allItems(`/pets/${petId}/observations`);
    if (selectedPet?.id !== petId) return;
   renderHealthAnalytics(items);

const filteredItems = filterObservationHistory(items);

if (filteredItems === null) {
  listEl.innerHTML = emptyStateHtml(
    "Please select a valid start and end date."
  );
  return;
}

if (filteredItems.length === 0) {
  listEl.innerHTML = emptyStateHtml(
    "No health observations found for this period."
  );
  return;
}

listEl.innerHTML = filteredItems
      .map((obs) => {
        const tags = obs.normal_no_concerns
          ? `<span class="badge badge-success">Normal / No Concerns</span>`
          : (obs.observations || [])
              .map(
                (o) =>
                  `<span class="badge badge-warning">${escapeHtml(formatOwnerLabel(o.symptom_code))}${
                    o.custom_description ? `: ${escapeHtml(o.custom_description)}` : ""
                  }</span>`
              )
              .join(" ");

        return `
          <div class="record-item">
            <div class="record-header">
              <strong>${escapeHtml(formatAppointmentTime(obs.observed_at))}</strong>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-secondary edit-obs-btn" data-obs-id="${escapeHtml(obs.id)}" style="padding:4px 10px; font-size:0.8rem;">Edit</button>
                <button type="button" class="btn btn-danger del-obs-btn" data-obs-id="${escapeHtml(obs.id)}" style="padding:4px 10px; font-size:0.8rem;">Delete</button>
              </div>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px;">${tags}</div>
            ${obs.notes ? `<p style="font-size:0.88rem; color:var(--muted);">${escapeHtml(obs.notes)}</p>` : ""}
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll(".edit-obs-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = items.find((item) => String(item.id) === btn.dataset.obsId);
        if (target) populateObservationForEdit(target);
      });
    });
listEl.querySelectorAll(".del-obs-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {

    const confirmed = window.confirm(
      "Are you sure you want to delete this health observation? This action cannot be undone."
    );

    if (!confirmed) return;

    try {
      await apiFetch(
        `/pets/${selectedPet.id}/observations/${btn.dataset.obsId}`,
        {
          method: "DELETE",
        }
      );

      if (String(editingObservationId) === btn.dataset.obsId) {
        clearObservationDraft();
        resetObservationForm();
      }

      showAlert("Observation entry deleted.", "success");
      await loadObservations();

    } catch (err) {
      showAlert(err?.detail || "Could not delete entry.");
    }
  });
});
  } catch (err) {
    listEl.innerHTML = errorStateHtml(
      err?.detail || "Failed to load health observations from server."
    );
  }
}

async function loadMedicalRecords() {
  const listEl = document.getElementById("medical-records-list");
  try {
    const petId = selectedPet.id;
    const records = await allItems(`/pets/${petId}/medical-records`);
    if (selectedPet?.id !== petId) return;

    listEl.innerHTML =
      records.length === 0
        ? emptyStateHtml("No clinical medical records available for this pet.")
        : records
            .map(
              (r) => `
              <div class="record-item">
                <div class="record-header">
                  <strong>${escapeHtml(formatOwnerDate(r.visit_date))}</strong>
                  <span class="badge badge-info">${escapeHtml(formatOwnerLabel(r.visit_type))}</span>
                </div>
                ${r.reason_for_visit ? `<p><strong>Reason:</strong> ${escapeHtml(r.reason_for_visit)}</p>` : ""}
                ${r.clinical_findings ? `<p><strong>Findings:</strong> ${escapeHtml(r.clinical_findings)}</p>` : ""}
                ${r.diagnosis ? `<p><strong>Diagnosis:</strong> ${escapeHtml(r.diagnosis)}</p>` : ""}
                ${r.treatment ? `<p><strong>Treatment:</strong> ${escapeHtml(r.treatment)}</p>` : ""}
                ${r.prescribed_medication ? `<p><strong>Medication:</strong> ${escapeHtml(r.prescribed_medication)}</p>` : ""}
                ${r.additional_clinical_notes ? `<p><strong>Notes:</strong> ${escapeHtml(r.additional_clinical_notes)}</p>` : ""}
              </div>
            `
            )
            .join("");
  } catch {
    listEl.innerHTML = `<p style="color:var(--muted);">Could not load medical records.</p>`;
  }
}

async function loadVaccinations() {
  const histEl = document.getElementById("vaccine-history-list");
  try {
    const petId = selectedPet.id;
    const list = await allItems(`/pets/${petId}/vaccinations`);
    if (selectedPet?.id !== petId) return;

    histEl.innerHTML =
      list.length === 0
        ? emptyStateHtml("No vaccination records yet.")
        : list
            .map(
              (v) => `
              <div class="record-item">
                <div class="record-header">
                  <strong>${escapeHtml(v.vaccine_name)}</strong>
                  <span class="badge badge-success">${escapeHtml(formatOwnerDate(v.administration_date))}</span>
                </div>
                ${v.next_due_date ? `<p style="font-size:0.86rem;">Next Due: <strong>${escapeHtml(formatOwnerDate(v.next_due_date))}</strong></p>` : ""}
                ${v.additional_notes ? `<p style="font-size:0.85rem; color:var(--muted);">${escapeHtml(v.additional_notes)}</p>` : ""}
              </div>
            `
            )
            .join("");
  } catch {
    histEl.textContent = "Could not load vaccination records.";
  }
}

function formatOwnerLabel(value) {
  if (!value) return "—";

  return String(value)
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

function formatOwnerDate(value) {
  if (!value) return "—";

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (dateOnly) {
    const [, year, month, day] = dateOnly;

    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC"
    }).format(
      new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
    );
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      });
}

function formatAppointmentTime(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

function ensureReminderHistory() {
  let history = document.getElementById(
    "vaccine-reminder-history-list"
  );

  if (history) return history;

  const active = document.getElementById(
    "vaccine-reminders-list"
  );

  const parent = active.closest(".card");
  const section = document.createElement("div");

  section.className = "card";

  section.innerHTML = `
    <h3 style="color:var(--primary); margin-bottom:12px;">
      Reminder History
    </h3>
    <div id="vaccine-reminder-history-list"
         aria-live="polite"></div>
  `;

  parent.insertAdjacentElement("afterend", section);

  return section.querySelector(
    "#vaccine-reminder-history-list"
  );
}

function reminderRows(reminders, emptyMessage) {
  if (!reminders.length) {
    return emptyStateHtml(emptyMessage);
  }

  return reminders.map(rem => {
    const badgeClasses = {
      OVERDUE: "badge-danger",
      DUE_TODAY: "badge-warning",
      UPCOMING: "badge-info",
      COMPLETED: "badge-success",
      DISCONTINUED: "badge-info"
    };

    const badgeCls =
      badgeClasses[rem.status] || "badge-info";

    return `
      <div class="record-item">
        <div class="record-header">
          <strong>
            ${escapeHtml(rem.pet_name || "")}
            — ${escapeHtml(rem.vaccine_name)}
          </strong>

          <span class="badge ${badgeCls}">
            ${escapeHtml(formatOwnerLabel(rem.status))}
          </span>
        </div>

        <p>
          Due Date:
          <strong>
            ${escapeHtml(formatOwnerDate(rem.due_date))}
          </strong>
        </p>
      </div>
    `;
  }).join("");
}

async function loadVaccinationReminders() {
  const remEl = document.getElementById(
    "vaccine-reminders-list"
  );

  const historyEl = ensureReminderHistory();
  const requestId = ++reminderRequestId;

  updateCareSummary("profile-reminder-count", "—");
  const petId = selectedPet?.id;

  if (!petId) {
    remEl.innerHTML = emptyStateHtml(
      "Select a pet to view vaccination reminders."
    );

    historyEl.innerHTML = emptyStateHtml(
      "Select a pet to view reminder history."
    );

    return;
  }

  remEl.innerHTML =
    '<p role="status">Loading vaccination reminders...</p>';

  historyEl.innerHTML =
    '<p role="status">Loading reminder history...</p>';

  const base = "/vaccination-reminders";
  const query = `pet_id=${encodeURIComponent(petId)}`;

  const [
    activeResult,
    completedResult,
    discontinuedResult
  ] = await Promise.allSettled([
    allItems(`${base}?${query}`),
    allItems(`${base}?${query}&status=COMPLETED`),
    allItems(`${base}?${query}&status=DISCONTINUED`)
  ]);

  if (
    requestId === reminderRequestId &&
    selectedPet?.id === petId
  ) {
    updateCareSummary(
      "profile-reminder-count",
      activeResult.status === "fulfilled"
        ? activeResult.value.length
        : "Unavailable"
    );
  }

  if (
    requestId !== reminderRequestId ||
    selectedPet?.id !== petId
  ) return;

  remEl.innerHTML =
    activeResult.status === "fulfilled"
      ? reminderRows(
          activeResult.value,
          "No upcoming or overdue vaccination reminders."
        )
      : errorStateHtml(
          "Could not load vaccination reminders."
        );

  if (
    completedResult.status !== "fulfilled" ||
    discontinuedResult.status !== "fulfilled"
  ) {
    historyEl.innerHTML = errorStateHtml(
      "Could not load reminder history."
    );
    return;
  }

  const history = [
    ...completedResult.value,
    ...discontinuedResult.value
  ].sort((a, b) =>
    String(b.due_date).localeCompare(String(a.due_date))
  );

  historyEl.innerHTML = reminderRows(
    history,
    "No completed or discontinued reminders."
  );
}

async function loadAppointments() {
  const appEl = document.getElementById(
    "appointments-list"
  );

  const requestId = ++appointmentRequestId;

  updateCareSummary("profile-appointment-count", "—");

  appEl.innerHTML =
    '<p role="status">Loading appointments...</p>';

  try {
    const apps = await allItems("/appointments");

    if (requestId !== appointmentRequestId) return;

    const upcoming = apps.filter(appointment =>
      appointment.status === "CONFIRMED" &&
      new Date(appointment.starts_at).getTime() >= Date.now()
    );

    updateCareSummary(
      "profile-appointment-count",
      upcoming.length
    );

    if (requestId !== appointmentRequestId) return;

    appEl.innerHTML = apps.length === 0

      ? emptyStateHtml("You have no appointments.")

      : apps.map(a => {
          const badgeCls =
            a.status === "CANCELLED"
              ? "badge-danger"
              : "badge-success";

          const petNames = (a.pets || [])
            .map(p => p.pet_name)
            .filter(Boolean)
            .join(", ");

          return `
            <div class="record-item">
              <div class="record-header">
                <strong>
                  ${escapeHtml(formatAppointmentTime(a.starts_at))}
                </strong>

                <span class="badge ${badgeCls}">
                  ${escapeHtml(formatOwnerLabel(a.status))}
                </span>
              </div>

              <p>
                <strong>Ends:</strong>
                ${escapeHtml(formatAppointmentTime(a.ends_at))}
              </p>

              ${petNames
                ? `<p><strong>Pets:</strong> ${escapeHtml(petNames)}</p>`
                : ""}

              ${a.visit_reason
                ? `<p><strong>Reason:</strong> ${escapeHtml(a.visit_reason)}</p>`
                : ""}
            </div>
          `;
        }).join("");

  } catch {
    if (requestId !== appointmentRequestId) return;

    appEl.innerHTML = errorStateHtml(
      "Could not load appointments."
    );
  }
}


setDefaultObservedAt();
await Promise.all([loadSymptoms(), loadPets(), loadAppointments()]);
const savedTab = activeTabKey
  ? sessionStorage.getItem(activeTabKey)
  : null;

if (savedTab) {
  const savedButton = Array.from(
    document.querySelectorAll(".tab-btn")
  ).find(btn => btn.dataset.tab === savedTab);

  savedButton?.click();
}
await restoreObservationDraft();
// First Login Owner Tutorial



const tourDialog = document.getElementById("owner-tour-dialog");

const tourSteps = [
  {
    title: "My Pets",
    description:
      "Welcome to Pawthy! Select your pets and view their profiles and photos.",
    tab: "tab-profile",
  },
  {
    title: "Daily Health Log",
    description:
      "Record daily symptoms, add notes and review your pet's health history and trends.",
    tab: "tab-journal",
  },
  {
    title: "Medical Records",
    description:
      "View your pet's medical records shared by your veterinarian.",
    tab: "tab-medical",
  },
  {
    title: "Vaccinations & Reminders",
    description:
      "Follow vaccination history and upcoming vaccination reminders.",
    tab: "tab-vaccines",
  },
  {
    title: "Appointments & Clinic Calendar",
    description:
      "Review your appointments and check clinic availability. Contact the clinic to arrange a visit.",
    tab: "tab-appointments",
  },
];

let currentTourStep = 0;
let isTourReplay = false;
let previousTourTab = null;

// Contextual guided tour

let highlightedTourTarget = null;

const tourArrow = document.createElement("div");

tourArrow.className = "tour-pointer-arrow hidden";
tourArrow.setAttribute("aria-hidden", "true");

document.body.appendChild(tourArrow);

function positionOwnerTour() {
  if (!tourDialog.open || !highlightedTourTarget) return;

  const target = highlightedTourTarget.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  const gap = 14;
  const margin = 16;

  const width = Math.min(350, viewportWidth - margin * 2);

  tourDialog.style.width = `${width}px`;
  tourDialog.style.maxHeight = `${viewportHeight - margin * 2}px`;

  const height = tourDialog.offsetHeight;

  let left = target.left;

  left = Math.max(
    margin,
    Math.min(left, viewportWidth - width - margin)
  );

  const below = viewportHeight - target.bottom - gap - margin;
  const above = target.top - gap - margin;

  let top;
  let arrowTop;

  if (below >= height || below >= above) {
    top = target.bottom + gap;

    tourDialog.style.maxHeight =
      `${Math.max(120, below)}px`;

    arrowTop = top;
  } else {
    const availableHeight = Math.max(120, above);

    tourDialog.style.maxHeight = `${availableHeight}px`;

    top = target.top - gap - tourDialog.offsetHeight;
    arrowTop = top + tourDialog.offsetHeight;
  }

  top = Math.max(
    margin,
    Math.min(top, viewportHeight - tourDialog.offsetHeight - margin)
  );

  tourDialog.style.left = `${left}px`;
  tourDialog.style.top = `${top}px`;

  const targetCenter = target.left + target.width / 2;

  const arrowLeft = Math.max(
    left + 18,
    Math.min(targetCenter, left + width - 18)
  );

  const targetVisible =
    target.bottom > 0 &&
    target.top < viewportHeight;

  tourArrow.classList.toggle("hidden", !targetVisible);

  tourArrow.style.left = `${arrowLeft}px`;
  tourArrow.style.top = `${arrowTop}px`;
}

function highlightTourTarget(tabId) {
  highlightedTourTarget?.classList.remove("tour-highlight");

  highlightedTourTarget = document.querySelector(
    `[data-tab="${tabId}"]`
  );

  if (!highlightedTourTarget) return;

  highlightedTourTarget.classList.add("tour-highlight");

  highlightedTourTarget.scrollIntoView({
    behavior: "auto",
    block: "center",
    inline: "nearest"
  });

  requestAnimationFrame(positionOwnerTour);
}

function clearTourHighlight() {
  highlightedTourTarget?.classList.remove("tour-highlight");

  highlightedTourTarget = null;

  tourArrow.classList.add("hidden");
}

window.addEventListener("resize", positionOwnerTour);

window.addEventListener("scroll", positionOwnerTour, {
  passive: true
});

tourDialog.addEventListener("close", () => {
  if (!tourDialog.open) clearTourHighlight();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && tourDialog.open) {
    event.preventDefault();
    finishOwnerTour("SKIPPED");
  }
});

document.querySelectorAll(".tab-btn").forEach(button => {
  button.addEventListener("click", () => {
    if (!tourDialog.open) return;

    const index = tourSteps.findIndex(
      step => step.tab === button.dataset.tab
    );

    if (index !== -1 && index !== currentTourStep) {
      currentTourStep = index;
      renderTourStep();
    }
  });
});



function renderTourStep() {
  const step = tourSteps[currentTourStep];

  document.getElementById("tour-progress").textContent =
    `Step ${currentTourStep + 1} of ${tourSteps.length}`;

  document.getElementById("tour-title").textContent =
    step.title;

  document.getElementById("tour-description").textContent =
    step.description;

  document.getElementById("tour-back").disabled =
    currentTourStep === 0;

  document.getElementById("tour-next").textContent =
    currentTourStep === tourSteps.length - 1
      ? "Finish"
      : "Next";

  document.getElementById("tour-skip").textContent =
    isTourReplay ? "Close" : "Skip";

  document.querySelector(
    `[data-tab="${step.tab}"]`
  )?.click();
  highlightTourTarget(step.tab);
}

function openOwnerTour(replay = false) {
  if (!session || tourDialog.open) return;

  previousTourTab = document.querySelector(
    ".tab-btn.active"
  )?.dataset.tab;

  isTourReplay = replay;
  currentTourStep = 0;

  renderTourStep();
  tourDialog.show();
  positionOwnerTour();
  requestAnimationFrame(positionOwnerTour);
  document.getElementById("tour-next")
    .focus({ preventScroll: true });
}

let savingTour = false;

async function finishOwnerTour(status) {
  if (savingTour) return;

  const statusElement = document.getElementById("tour-save-status");

  if (!isTourReplay) {
    savingTour = true;

    const buttons = [
      document.getElementById("tour-next"),
      document.getElementById("tour-back"),
      document.getElementById("tour-skip")
    ];

    buttons.forEach(button => button.disabled = true);

    statusElement.textContent = "Saving...";

    try {
      await apiFetch("/me/guided-tour", {
        method: "PATCH",
        body: { status }
      });

      statusElement.textContent = "";
    } catch {
      statusElement.textContent =
        "Could not save progress. Please try again.";

      return;
    } finally {
      savingTour = false;

      buttons.forEach(button => button.disabled = false);

      document.getElementById("tour-back").disabled =
        currentTourStep === 0;
    }
  }

  tourDialog.close();

  if (previousTourTab) {
    document.querySelector(
      `[data-tab="${previousTourTab}"]`
    )?.click();
  }
}

document.getElementById("tour-next")
  .addEventListener("click", () => {
    if (currentTourStep === tourSteps.length - 1) {
      finishOwnerTour("COMPLETED");
    } else {
      currentTourStep++;
      renderTourStep();
    }
  });

document.getElementById("tour-back")
  .addEventListener("click", () => {
    if (currentTourStep > 0) {
      currentTourStep--;
      renderTourStep();
    }
  });

document.getElementById("tour-skip")
  .addEventListener("click", () => {
    finishOwnerTour("SKIPPED");
  });

document.getElementById("owner-help-btn")
  .addEventListener("click", () => {
    openOwnerTour(true);
  });

tourDialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  finishOwnerTour("SKIPPED");
});


async function loadOwnerTourStatus() {
  if (!session) return;

  const help = document.getElementById("owner-help-btn");

  help.disabled = true;

  try {
    const data = await apiFetch("/me/guided-tour");

    if (data.status === "NOT_STARTED") {
      openOwnerTour();
    }
  } catch {
    showAlert("Could not load the saved tutorial status.");
  } finally {
    help.disabled = false;
  }
}

if (session) {
  initOwnerNotifications();
  void loadOwnerTourStatus();
}

