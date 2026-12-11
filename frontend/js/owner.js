import { apiFetch, API_BASE_URL, getToken } from "./api.js";
import { requireRole, logout, initTheme } from "./auth.js";

const session = requireRole("PET_OWNER");
initTheme("theme-toggle");

if (session?.user?.full_name) {
  document.getElementById("owner-name-label").textContent = session.user.full_name;
}

document.getElementById("logout-btn").addEventListener("click", logout);

const alertBox = document.getElementById("dash-alert");
let pets = [];
let selectedPet = null;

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
    <p>${text}</p>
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

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    clearAlert();
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.remove("hidden");
  });
});

async function loadPets() {
  const includeArchived = document.getElementById("include-archived-toggle").checked;
  const pillsContainer = document.getElementById("pet-pills");

  try {
    const data = await apiFetch(`/pets?include_archived=${includeArchived}`);
    pets = Array.isArray(data) ? data : data.items || data.pets || [];

    if (pets.length === 0) {
      pillsContainer.innerHTML = "";
      document.getElementById("no-pet-msg").classList.remove("hidden");
      document.getElementById("pet-profile-content").classList.add("hidden");
      selectedPet = null;
      return;
    }

    document.getElementById("no-pet-msg").classList.add("hidden");
    document.getElementById("pet-profile-content").classList.remove("hidden");

    if (!selectedPet || !pets.some((p) => p.id === selectedPet.id)) {
      selectedPet = pets[0];
    }

    renderPetPills();
    await loadAllSelectedPetData();
  } catch (err) {
    showAlert(err?.detail || "Could not load your pets.");
  }
}

function renderPetPills() {
  const pillsContainer = document.getElementById("pet-pills");
  pillsContainer.innerHTML = pets
    .map((pet) => {
      const isActive = selectedPet && pet.id === selectedPet.id;
      const isArchived = pet.status === "ARCHIVED" || pet.is_archived;
      return `
        <button type="button"
          class="pet-pill ${isActive ? "active" : ""} ${isArchived ? "archived" : ""}"
          data-pet-id="${pet.id}">
          <span class="pet-avatar-sm">${getSpeciesAvatarSvg(pet.species_code, 16)}</span><span>${pet.name} ${isArchived ? "(Archived)" : ""}</span>
        </button>
      `;
    })
    .join("");

  pillsContainer.querySelectorAll(".pet-pill").forEach((btn) => {
    btn.addEventListener("click", async () => {
      selectedPet = pets.find((p) => String(p.id) === btn.dataset.petId);
      renderPetPills();
      await loadAllSelectedPetData();
    });
  });
}

document.getElementById("include-archived-toggle").addEventListener("change", loadPets);

async function loadAllSelectedPetData() {
  if (!selectedPet) return;
  renderPetProfile();
  await Promise.all([
    loadPersonalDetails(),
    loadPetPhotos(),
    loadObservations(),
    loadMedicalRecords(),
    loadVaccinations(),
  ]);
}

function renderPetProfile() {
  const p = selectedPet;
  const isArchived = p.status === "ARCHIVED" || p.is_archived;

  document.getElementById("pet-title-name").textContent = p.name;
  const avatarLg = document.getElementById("pet-avatar-lg");
  if (avatarLg) avatarLg.innerHTML = getSpeciesAvatarSvg(p.species_code, 26);
  const subBreed = document.getElementById("pet-subtitle-breed");
  if (subBreed) subBreed.textContent = [p.species_code, p.breed].filter(Boolean).join(" ? ");
  const badge = document.getElementById("pet-status-badge");
  badge.textContent = isArchived ? "ARCHIVED" : "ACTIVE";
  badge.className = `badge ${isArchived ? "badge-warning" : "badge-success"}`;

  document.getElementById("pet-species").textContent =
    p.species_code === "OTHER" && p.other_species_name
      ? `OTHER (${p.other_species_name})`
      : p.species_code || "—";
  document.getElementById("pet-breed").textContent = p.breed || "—";
  document.getElementById("pet-sex").textContent = p.sex || "—";

  const accuracyTag = p.birth_date_accuracy === "ESTIMATED" ? " (Estimated)" : "";
  document.getElementById("pet-birth").textContent = p.birth_date
    ? `${p.birth_date}${accuracyTag}`
    : "—";

  document.getElementById("pet-lifestage").textContent = p.life_stage || "—";
  document.getElementById("pet-microchip").textContent =
    p.microchip_status === "YES" ? p.microchip_number || "Yes" : "No";

  document.getElementById("toggle-archive-btn").textContent = isArchived
    ? "Restore Pet from Archive"
    : "Archive Pet";
}

document.getElementById("toggle-archive-btn").addEventListener("click", async () => {
  if (!selectedPet) return;
  const isArchived = selectedPet.status === "ARCHIVED" || selectedPet.is_archived;
  try {
    await apiFetch(`/pets/${selectedPet.id}/archive`, {
      method: "PATCH",
      body: { archived: !isArchived },
    });
    showAlert(isArchived ? "Pet restored." : "Pet archived.", "success");
    await loadPets();
  } catch (err) {
    showAlert(err?.detail || "Could not update archive status.");
  }
});

async function loadPersonalDetails() {
  try {
    const data = await apiFetch(`/pets/${selectedPet.id}/personal-details`);
    document.getElementById("personal_notes").value = data.notes || data.personal_notes || "";
  } catch {
    document.getElementById("personal_notes").value = "";
  }
}

document.getElementById("personal-details-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch(`/pets/${selectedPet.id}/personal-details`, {
      method: "PATCH",
      body: { notes: document.getElementById("personal_notes").value },
    });
    showAlert("Personal notes saved.", "success");
  } catch (err) {
    showAlert(err?.detail || "Could not save personal notes.");
  }
});

async function loadPetPhotos() {
  const grid = document.getElementById("pet-photos-grid");
  try {
    const data = await apiFetch(`/pets/${selectedPet.id}/photos`);
    const photos = Array.isArray(data) ? data : data.items || data.photos || [];
    if (photos.length === 0) {
      grid.innerHTML = emptyStateHtml("No personal photos uploaded yet.");
      return;
    }
    grid.innerHTML = photos
      .map(
        (ph) => `
        <div class="photo-card">
          <img src="${ph.image_url || ph.url}" alt="Pet photo" />
          <button type="button" class="photo-del-btn" data-photo-id="${ph.id}">✕</button>
        </div>
      `
      )
      .join("");

    grid.querySelectorAll(".photo-del-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiFetch(`/pets/${selectedPet.id}/photos/${btn.dataset.photoId}`, {
            method: "DELETE",
          });
          await loadPetPhotos();
        } catch (err) {
          showAlert(err?.detail || "Could not delete photo.");
        }
      });
    });
  } catch {
    grid.innerHTML = "";
  }
}

document.getElementById("photo-upload-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fileInput = document.getElementById("pet-photo-input");
  if (!fileInput.files[0]) return;

  const formData = new FormData();
  formData.append("image", fileInput.files[0]);

  try {
    const res = await fetch(`${API_BASE_URL}/pets/${selectedPet.id}/photos`, {
      method: "POST",
      headers: { Authorization: `Bearer ${getToken()}` },
      body: formData,
    });
    if (!res.ok) throw await res.json();
    fileInput.value = "";
    showAlert("Photo uploaded.", "success");
    await loadPetPhotos();
  } catch (err) {
    showAlert(err?.detail || "Photo upload failed.");
  }
});

async function loadSymptoms() {
  const container = document.getElementById("symptoms-container");
  try {
    const data = await apiFetch("/symptoms");
    const catalog = Array.isArray(data) ? data : data.items || data.symptoms || [];

    const grouped = catalog.reduce((acc, item) => {
      const cat = item.category || "OTHER";
      acc[cat] = acc[cat] || [];
      acc[cat].push(item);
      return acc;
    }, {});

    container.innerHTML = Object.entries(grouped)
      .map(
        ([category, items]) => `
        <div class="symptom-category">
          <h4>${category.replaceAll("_", " ")}</h4>
          <div class="symptom-options">
            ${items
              .map((s) => {
                const isOther = s.code.endsWith("_OTHER");
                return `
                  <div>
                    <label class="symptom-check">
                      <input type="checkbox" class="symptom-checkbox" value="${s.code}" data-is-other="${isOther}" />
                      <span>${s.label || s.name || s.code}</span>
                    </label>
                    ${
                      isOther
                        ? `<input type="text" class="form-control other-desc-input hidden" data-for-code="${s.code}" placeholder="Describe symptom..." style="margin-top:6px; font-size:0.85rem;" />`
                        : ""
                    }
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `
      )
      .join("");

    container.querySelectorAll(".symptom-checkbox").forEach((cb) => {
      cb.addEventListener("change", () => {
        if (cb.dataset.isOther === "true") {
          const input = container.querySelector(`.other-desc-input[data-for-code="${cb.value}"]`);
          if (input) input.classList.toggle("hidden", !cb.checked);
        }
      });
    });
  } catch {
    container.innerHTML = `<p style="color:var(--danger);">Could not load symptom catalog.</p>`;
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

function setDefaultObservedAt() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  document.getElementById("observed_at").value = now.toISOString().slice(0, 16);
}

document.getElementById("observation-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const rawDate = document.getElementById("observed_at").value;
  const normalNoConcerns = document.getElementById("normal_no_concerns").checked;
  const notes = document.getElementById("obs_notes").value.trim();

  const observations = [];
  if (!normalNoConcerns) {
    document.querySelectorAll(".symptom-checkbox:checked").forEach((cb) => {
      const entry = { symptom_code: cb.value };
      if (cb.dataset.isOther === "true") {
        const descInput = document.querySelector(`.other-desc-input[data-for-code="${cb.value}"]`);
        entry.custom_description = descInput ? descInput.value.trim() : "";
      }
      observations.push(entry);
    });
  }

  if (!normalNoConcerns && observations.length === 0 && !notes) {
    showAlert("Please select a symptom, check 'Normal / No Concerns', or enter a note.");
    return;
  }

  try {
    await apiFetch(`/pets/${selectedPet.id}/observations`, {
      method: "POST",
      body: {
        observed_at: `${rawDate}:00+03:00`,
        normal_no_concerns: normalNoConcerns,
        observations,
        ...(notes ? { notes } : {}),
      },
    });
    showAlert("Daily health entry saved.", "success");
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
    await loadObservations();
  } catch (err) {
    showAlert(err?.detail || err?.errors?.[0]?.message || "Could not save observation.");
  }
});

async function loadObservations() {
  const listEl = document.getElementById("observations-list");
  try {
    const data = await apiFetch(`/pets/${selectedPet.id}/observations`);
    const items = Array.isArray(data) ? data : data.items || data.observations || [];

    if (items.length === 0) {
      listEl.innerHTML = emptyStateHtml("No health observations logged yet.");
      return;
    }

    listEl.innerHTML = items
      .map((obs) => {
        const tags = obs.normal_no_concerns
          ? `<span class="badge badge-success">Normal / No Concerns</span>`
          : (obs.observations || [])
              .map(
                (o) =>
                  `<span class="badge badge-warning">${o.symptom_code}${
                    o.custom_description ? `: ${o.custom_description}` : ""
                  }</span>`
              )
              .join(" ");

        return `
          <div class="record-item">
            <div class="record-header">
              <strong>${new Date(obs.observed_at).toLocaleString("tr-TR")}</strong>
              <button type="button" class="btn btn-danger del-obs-btn" data-obs-id="${obs.id}" style="padding:4px 10px; font-size:0.8rem;">Delete</button>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px;">${tags}</div>
            ${obs.notes ? `<p style="font-size:0.88rem; color:var(--muted);">${obs.notes}</p>` : ""}
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll(".del-obs-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiFetch(`/pets/${selectedPet.id}/observations/${btn.dataset.obsId}`, {
            method: "DELETE",
          });
          await loadObservations();
        } catch (err) {
          showAlert(err?.detail || "Could not delete entry.");
        }
      });
    });
  } catch {
    listEl.innerHTML = `<p style="color:var(--muted);">Could not load observations.</p>`;
  }
}

async function loadMedicalRecords() {
  const listEl = document.getElementById("medical-records-list");
  try {
    const data = await apiFetch(`/pets/${selectedPet.id}/medical-records`);
    const records = Array.isArray(data) ? data : data.items || data.medical_records || [];

    listEl.innerHTML =
      records.length === 0
        ? emptyStateHtml("No clinical medical records available for this pet.")
        : records
            .map(
              (r) => `
              <div class="record-item">
                <div class="record-header">
                  <strong>${r.visit_date}</strong>
                  <span class="badge badge-info">${r.visit_type}</span>
                </div>
                ${r.chief_complaint ? `<p><strong>Complaint:</strong> ${r.chief_complaint}</p>` : ""}
                ${r.diagnosis ? `<p><strong>Diagnosis:</strong> ${r.diagnosis}</p>` : ""}
                ${r.treatment ? `<p><strong>Treatment:</strong> ${r.treatment}</p>` : ""}
                ${r.notes ? `<p style="color:var(--muted); font-size:0.88rem;">${r.notes}</p>` : ""}
              </div>
            `
            )
            .join("");
  } catch {
    listEl.innerHTML = `<p style="color:var(--muted);">No medical records found.</p>`;
  }
}

async function loadVaccinations() {
  const histEl = document.getElementById("vaccine-history-list");
  try {
    const data = await apiFetch(`/pets/${selectedPet.id}/vaccinations`);
    const list = Array.isArray(data) ? data : data.items || data.vaccinations || [];

    histEl.innerHTML =
      list.length === 0
        ? emptyStateHtml("No vaccination records yet.")
        : list
            .map(
              (v) => `
              <div class="record-item">
                <div class="record-header">
                  <strong>${v.vaccine_name}</strong>
                  <span class="badge badge-success">${v.administration_date}</span>
                </div>
                ${v.next_due_date ? `<p style="font-size:0.86rem;">Next Due: <strong>${v.next_due_date}</strong></p>` : ""}
                ${v.notes ? `<p style="font-size:0.85rem; color:var(--muted);">${v.notes}</p>` : ""}
              </div>
            `
            )
            .join("");
  } catch {
    histEl.innerHTML = "";
  }
}

async function loadVaccinationReminders() {
  const remEl = document.getElementById("vaccine-reminders-list");
  try {
    const data = await apiFetch("/vaccination-reminders");
    const reminders = Array.isArray(data) ? data : data.items || data.reminders || [];

    remEl.innerHTML =
      reminders.length === 0
        ? emptyStateHtml("No upcoming or overdue vaccination reminders.")
        : reminders
            .map((rem) => {
              const badgeCls =
                rem.status === "OVERDUE"
                  ? "badge-danger"
                  : rem.status === "DUE_TODAY"
                  ? "badge-warning"
                  : "badge-info";
              return `
                <div class="record-item">
                  <div class="record-header">
                    <strong>${rem.pet_name || ""} — ${rem.vaccine_name}</strong>
                    <span class="badge ${badgeCls}">${rem.status}</span>
                  </div>
                  <p style="font-size:0.88rem;">Due Date: <strong>${rem.due_date || rem.next_due_date}</strong></p>
                </div>
              `;
            })
            .join("");
  } catch {
    remEl.innerHTML = `<p style="color:var(--muted);">Could not load reminders.</p>`;
  }
}

async function loadAppointments() {
  const appEl = document.getElementById("appointments-list");
  try {
    const data = await apiFetch("/appointments");
    const apps = Array.isArray(data) ? data : data.items || data.appointments || [];

    appEl.innerHTML =
      apps.length === 0
        ? emptyStateHtml("You have no scheduled appointments.")
        : apps
            .map((a) => {
              const badgeCls = a.status === "CANCELLED" ? "badge-danger" : "badge-success";
              const petNames = (a.pets || []).map((p) => p.name || p.id).join(", ");
              return `
                <div class="record-item">
                  <div class="record-header">
                    <strong>${new Date(a.starts_at).toLocaleString("tr-TR")}</strong>
                    <span class="badge ${badgeCls}">${a.status}</span>
                  </div>
                  ${petNames ? `<p style="font-size:0.88rem;">Pets: ${petNames}</p>` : ""}
                  ${a.reason ? `<p style="font-size:0.86rem; color:var(--muted);">${a.reason}</p>` : ""}
                </div>
              `;
            })
            .join("");
  } catch {
    appEl.innerHTML = `<p style="color:var(--muted);">Could not load appointments.</p>`;
  }
}

setDefaultObservedAt();
await Promise.all([
  loadSymptoms(),
  loadPets(),
  loadVaccinationReminders(),
  loadAppointments(),
]);