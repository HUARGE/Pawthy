import { apiFetch } from "./api.js";

const notesForm = document.getElementById("personal-details-form");
const notes = document.getElementById("personal_notes");
const saveButton = notesForm.querySelector('[type="submit"]');

const addButton = document.getElementById("add-pet-photo-btn");
const photoInput = document.getElementById("pet-photo-input");
const grid = document.getElementById("pet-photos-grid");

const notesStatus = document.getElementById("private-notes-status");
const photoStatus = document.getElementById("private-photos-status");

let currentPet = null;
let generation = 0;
let photoBusy = false;
let objectUrls = [];

function message(element, text, error = false) {
  element.textContent = text;
  element.classList.toggle("private-error", error);
}

function clearPhotos() {
  objectUrls.forEach(url => URL.revokeObjectURL(url));
  objectUrls = [];
  grid.replaceChildren();
}

function emptyGallery(text) {
  clearPhotos();

  const empty = document.createElement("div");
  empty.className = "gallery-empty";
  empty.textContent = text;

  grid.appendChild(empty);
}

function setPhotoBusy(busy) {
  photoBusy = busy;
  addButton.disabled = busy || !currentPet;
  photoInput.disabled = busy || !currentPet;

  grid.querySelectorAll(".photo-del-btn").forEach(button => {
    button.disabled = busy;
  });
}

function isCurrent(petId, version) {
  return currentPet === petId && generation === version;
}

function endpoint(petId, suffix) {
  return `/pets/${encodeURIComponent(petId)}/${suffix}`;
}

export function clearPrivatePet() {
  generation++;
  currentPet = null;

  notes.value = "";
  notes.disabled = true;
  saveButton.disabled = true;

  addButton.disabled = true;
  photoInput.disabled = true;
  photoInput.value = "";
  photoBusy = false;

  message(notesStatus, "");
  message(photoStatus, "");

  emptyGallery("Select a pet to view personal photos.");
}

async function loadNotes(petId, version) {
  try {
    const data = await apiFetch(
      endpoint(petId, "personal-details")
    );

    if (!isCurrent(petId, version)) return;

    notes.value = data.personal_notes || "";
    notes.disabled = false;
    saveButton.disabled = false;

    message(notesStatus, "");
  } catch {
    if (!isCurrent(petId, version)) return;

    message(notesStatus, "Could not load private notes.", true);
  }
}

notesForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentPet || saveButton.disabled) return;

  const petId = currentPet;
  const version = generation;
  const value = notes.value;

  notes.disabled = true;
  saveButton.disabled = true;

  message(notesStatus, "Saving...");

  try {
    await apiFetch(
      endpoint(petId, "personal-details"),
      {
        method: "PATCH",
        body: { personal_notes: value }
      }
    );

    if (isCurrent(petId, version)) {
      message(notesStatus, "Notes saved successfully.");
    }
  } catch {
    if (isCurrent(petId, version)) {
      message(notesStatus, "Could not save notes. Please try again.", true);
    }
  } finally {
    if (isCurrent(petId, version)) {
      notes.disabled = false;
      saveButton.disabled = false;
    }
  }
});

async function loadGallery(petId, version) {
  if (!isCurrent(petId, version)) return;

  setPhotoBusy(true);
  emptyGallery("Loading photos...");

  try {
    const data = await apiFetch(endpoint(petId, "photos"));

    if (!isCurrent(petId, version)) return;

    const photos = Array.isArray(data)
      ? data
      : data?.items || data?.results || [];

    clearPhotos();

    if (photos.length === 0) {
      emptyGallery("No personal photos yet.");
      return;
    }

    for (const photo of photos) {
      if (!isCurrent(petId, version)) return;

      const card = document.createElement("div");
      card.className = "photo-card";

      const image = document.createElement("img");
      image.alt = "Personal pet photo";

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "photo-del-btn";
      remove.textContent = "Delete";
      remove.setAttribute("aria-label", "Delete personal photo");
      remove.disabled = true;

      remove.addEventListener("click", () => {
        deletePhoto(photo.id);
      });

      card.append(image, remove);
      grid.appendChild(card);

      try {
        const blob = await apiFetch(
          endpoint(petId, `photos/${encodeURIComponent(photo.id)}`),
          { responseType: "blob" }
        );

        if (!isCurrent(petId, version)) return;

        const url = URL.createObjectURL(blob);
        objectUrls.push(url);
        image.src = url;
      } catch {
        if (!isCurrent(petId, version)) return;

        const fallback = document.createElement("p");
        fallback.textContent = "Photo unavailable.";
        image.replaceWith(fallback);
      }
    }
  } catch {
    if (!isCurrent(petId, version)) return;

    emptyGallery("Could not load personal photos.");
    message(photoStatus, "Please try again.", true);
  } finally {
    if (isCurrent(petId, version)) {
      setPhotoBusy(false);
    }
  }
}

addButton.addEventListener("click", () => {
  if (currentPet && !photoBusy) photoInput.click();
});

photoInput.addEventListener("change", async () => {
  const file = photoInput.files[0];
  photoInput.value = "";

  if (!file || !currentPet || photoBusy) return;

  const allowed = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!allowed.includes(file.type)) {
    message(photoStatus, "Select a JPEG, PNG or WebP image.", true);
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    message(photoStatus, "The photo must be smaller than 5 MB.", true);
    return;
  }

  const petId = currentPet;
  const version = generation;

  const body = new FormData();
  body.append("image", file);

  setPhotoBusy(true);
  message(photoStatus, "Uploading photo...");

  try {
    await apiFetch(endpoint(petId, "photos"), {
      method: "POST",
      body
    });

    if (!isCurrent(petId, version)) return;

    await loadGallery(petId, version);

    if (isCurrent(petId, version)) {
      message(photoStatus, "Photo uploaded successfully.");
    }
  } catch {
    if (isCurrent(petId, version)) {
      message(photoStatus, "Photo upload failed. Check the image and try again.", true);
    }
  } finally {
    if (isCurrent(petId, version)) setPhotoBusy(false);
  }
});

async function deletePhoto(photoId) {
  if (!currentPet || photoBusy) return;

  if (!window.confirm("Delete this personal photo?")) return;

  const petId = currentPet;
  const version = generation;

  setPhotoBusy(true);

  try {
    await apiFetch(
      endpoint(petId, `photos/${encodeURIComponent(photoId)}`),
      { method: "DELETE" }
    );

    if (!isCurrent(petId, version)) return;

    await loadGallery(petId, version);

    if (isCurrent(petId, version)) {
      message(photoStatus, "Photo deleted.");
    }
  } catch {
    if (isCurrent(petId, version)) {
      message(photoStatus, "Could not delete photo.", true);
    }
  } finally {
    if (isCurrent(petId, version)) setPhotoBusy(false);
  }
}

export async function loadPrivatePet(petId) {
  clearPrivatePet();

  if (!petId) return;

  currentPet = String(petId);
  const version = generation;

  message(notesStatus, "Loading notes...");

  await Promise.all([
    loadNotes(currentPet, version),
    loadGallery(currentPet, version)
  ]);
}

window.addEventListener("pagehide", () => {
  generation++;
  clearPhotos();
});
