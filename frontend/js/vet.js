const API_BASE = "/api/v1";

const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const loginError = document.getElementById("loginError");

if (loginForm) {
    loginButton.disabled = false;

    const passwordInput = document.getElementById("password");
    const togglePassword = document.createElement("button");

    togglePassword.type = "button";
    togglePassword.className = "vet-password-toggle";
    togglePassword.textContent = "Show password";
    togglePassword.setAttribute("aria-controls", "password");
    togglePassword.setAttribute("aria-pressed", "false");

    passwordInput.after(togglePassword);

    togglePassword.addEventListener("click", () => {
        const visible = passwordInput.type === "password";
        passwordInput.type = visible ? "text" : "password";
        togglePassword.textContent = visible
            ? "Hide password" : "Show password";
        togglePassword.setAttribute("aria-pressed", String(visible));
    });

    const emailInput = document.getElementById("email");

    [emailInput, passwordInput].forEach(input => {
        input.addEventListener("input", () => {
            input.setCustomValidity("");
        });

        input.addEventListener("invalid", () => {
            input.setCustomValidity(
                input.validity.valueMissing
                    ? (input === emailInput
                        ? "Please enter your email address."
                        : "Please enter your password.")
                    : "Please enter a valid email address."
            );
        });
    });

    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        loginError.textContent = "";
        loginButton.disabled = true;
        loginButton.textContent = "Signing in...";

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        try {
            const response = await fetch(`${API_BASE}/auth/login`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ email, password })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    response.status === 429
                        ? "Too many login attempts. Please try again later."
                        : response.status >= 500
                            ? "Service unavailable. Please try again later."
                            : "Invalid email or password."
                );
            }

            if (data.role !== "VETERINARIAN" ||
                data.must_change_password) {

                await fetch(`${API_BASE}/auth/logout`, {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${data.access_token}`
                    }
                });

                throw new Error(
                    data.role !== "VETERINARIAN"
                        ? "Veterinarian access only."
                        : "Password change is required."
                );
            }

            sessionStorage.setItem("pawthy_token", data.access_token);
            sessionStorage.setItem("pawthy_role", data.role);

            window.location.href = "vet-dashboard.html";

        } catch (error) {
            loginError.textContent = error.message;
        } finally {
            loginButton.disabled = false;
            loginButton.textContent = "Sign In";
        }
    });
}

if (document.body.classList.contains("vet-page")) {
    const token = sessionStorage.getItem("pawthy_token");
    const role = sessionStorage.getItem("pawthy_role");

    if (!token || role !== "VETERINARIAN") {
        window.location.replace("login.html");
    }
}
/* VETERINARIAN NAVIGATION */

if (document.body.classList.contains("vet-page")) {
    const token = sessionStorage.getItem("pawthy_token");

    const ownersButton = document.querySelector(
        '[data-page="owners"]'
    );

    const createButton = document.querySelector(
        '[data-page="create-owner"]'
    );

    if (ownersButton && token) {
        ownersButton.disabled = false;
        ownersButton.onclick = () => {
            window.location.href = "vet-owners.html";
        };
    }

    if (createButton && token) {
        createButton.disabled = false;
        createButton.onclick = () => {
            window.location.href = "vet-owners.html?create=1";
        };
    }

    const logout = document.getElementById("logoutButton") ||
        document.getElementById("signOutButton");

    if (logout && token) {
        logout.disabled = false;

        logout.onclick = async () => {
            try {
                await fetch(`${API_BASE}/auth/logout`, {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                });
            } finally {
                sessionStorage.removeItem("pawthy_token");
                sessionStorage.removeItem("pawthy_role");
                window.location.replace("login.html");
            }
        };
    }
}

/* AUTHENTICATED API REQUESTS */

async function apiRequest(path, options = {}) {
    const token = sessionStorage.getItem("pawthy_token");

    const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
            ...(options.body instanceof FormData
                ? {}
                : {"Content-Type": "application/json"}),
            Authorization: `Bearer ${token}`,
            ...options.headers
        }
    });

    if (response.status === 401) {
        const data = await response.json().catch(() => null);
        const hadToken = Boolean(sessionStorage.getItem("pawthy_token"));

        sessionStorage.removeItem("pawthy_token");
        sessionStorage.removeItem("pawthy_role");
        sessionStorage.removeItem("pawthy_user");

        const message = data?.detail === "Token expired."
            ? "Your session has expired. Please log in again."
            : "Your session is no longer valid. Please log in again.";

        if (hadToken) alert(message);

        window.location.replace("vet-login.html");
        throw new Error(message);
    }

    if (response.ok && options.responseType === "blob") {
        return response.blob();
    }

    const data = response.status === 204
        ? null
        : await response.json();

    if (!response.ok) {
        const fieldErrors = Array.isArray(data?.errors)
            ? data.errors.map(item => {
                const field = String(item.field || "")
                    .replace(/_/g, " ");
                const label = field.charAt(0).toUpperCase()
                    + field.slice(1);
                return field === "non field errors"
                    ? item.message
                    : `${label}: ${item.message}`;
            }).join(" ")
            : "";

        throw new Error(
            data?.code === "EMAIL_ALREADY_EXISTS"
                ? "Email: An account with this email already exists."
                : fieldErrors || data?.detail
                    || "The request could not be completed."
        );
    }

    return data;
}

/* PET OWNER MANAGEMENT */

const ownersTable = document.getElementById("ownersTableBody");

if (
    ownersTable &&
    sessionStorage.getItem("pawthy_token") &&
    sessionStorage.getItem("pawthy_role") === "VETERINARIAN"
) {
    const search = document.getElementById("ownerSearch");
    const message = document.getElementById("ownersMessage");
    const loadMore = document.getElementById("loadMoreOwners");

    const createModal = document.getElementById("createOwnerModal");
    const passwordModal = document.getElementById("temporaryPasswordModal");
    const createForm = document.getElementById("createOwnerForm");

    const createOwner = document.getElementById("createOwnerButton");
    const saveOwner = document.getElementById("saveOwnerButton");
    const createError = document.getElementById("createOwnerError");

    // English validation for the Create Pet Owner form
    const ownerFields = [
        ["ownerFullName", "Please enter the owner's full name."],
        ["ownerPhone", "Please enter a phone number."],
        ["ownerEmail", "Please enter a valid email address."]
    ];

    ownerFields.forEach(([id, message]) => {
        const input = document.getElementById(id);

        input.addEventListener("input", () => {
            input.setCustomValidity("");
        });

        input.addEventListener("invalid", () => {
            input.setCustomValidity(message);
        });
    });

    createForm.addEventListener("reset", () => {
        ownerFields.forEach(([id]) => {
            document.getElementById(id).setCustomValidity("");
        });
    });


    let nextCursor = null;
    let searchTimer;
    let requestNumber = 0;

    function showPassword(data, created = false) {
        passwordModal.querySelector("h2").textContent = created
            ? "Owner Account Created Successfully"
            : "Temporary Password Reset Successfully";

        document.getElementById("generatedOwnerId").textContent =
            data.owner.id;

        document.getElementById("generatedPassword").textContent =
            data.temporary_password;

        passwordModal.showModal();
    }

    passwordModal.addEventListener("close", () => {
        document.getElementById("generatedOwnerId").textContent = "";
        document.getElementById("generatedPassword").textContent = "";
    });

    document.getElementById("closePasswordModal").onclick = () => {
        passwordModal.close();
    };

    function renderOwner(owner) {
        const row = document.createElement("tr");

        const values = [
            owner.full_name,
            owner.phone_number,
            owner.email || "—"
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const actionCell = document.createElement("td");
        const resetButton = document.createElement("button");

        resetButton.textContent = "Reset Password";

        resetButton.onclick = async () => {
            const confirmed = window.confirm(
                "Generate a new temporary password for this owner?"
            );

            if (!confirmed) return;

            resetButton.disabled = true;

            try {
                const data = await apiRequest(
                    `/pet-owners/${encodeURIComponent(owner.id)}/temporary-password`,
                    { method: "POST" }
                );

                showPassword(data);

            } catch (error) {
                message.textContent = error.message;
            } finally {
                resetButton.disabled = false;
            }
        };

        const viewButton = document.createElement("button");
        viewButton.type = "button";
        viewButton.textContent = "View Owner";

        viewButton.onclick = () => {
            const params = new URLSearchParams({
                ownerId: owner.id
            });
            window.location.href =
                `vet-pets.html?${params.toString()}`;
        };

        actionCell.appendChild(viewButton);
        actionCell.appendChild(resetButton);
        row.appendChild(actionCell);
        ownersTable.appendChild(row);
    }

    async function loadOwners(append = false) {
        const currentRequest = ++requestNumber;

        loadMore.disabled = true;
        message.textContent = "Loading pet owners...";

        if (!append) {
            ownersTable.replaceChildren();
            nextCursor = null;
        }

        const params = new URLSearchParams({
            limit: "20"
        });

        if (search.value.trim()) {
            params.set("q", search.value.trim());
        }

        if (append && nextCursor) {
            params.set("cursor", nextCursor);
        }

        try {
            const data = await apiRequest(
                `/pet-owners?${params.toString()}`
            );

            if (currentRequest !== requestNumber) return;

            data.items.forEach(renderOwner);

            nextCursor = data.next_cursor;
            loadMore.hidden = !nextCursor;

            message.textContent = ownersTable.children.length
                ? `${ownersTable.children.length} owner(s) displayed.`
                : "No pet owners found.";

        } catch (error) {
            if (currentRequest === requestNumber) {
                message.textContent = error.message;
            }
        } finally {
            if (currentRequest === requestNumber) {
                loadMore.disabled = false;
            }
        }
    }

    search.addEventListener("input", () => {
        clearTimeout(searchTimer);
        requestNumber++;
        loadMore.hidden = true;

        searchTimer = setTimeout(() => {
            loadOwners();
        }, 300);
    });

    loadMore.onclick = () => loadOwners(true);

    createOwner.disabled = false;

    createOwner.onclick = () => {
        createForm.reset();
        createError.textContent = "";
        createModal.showModal();
    };

    document.getElementById("cancelOwnerButton").onclick = () => {
        createModal.close();
    };

    createForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (saveOwner.disabled) return;
        createError.textContent = "";

        const fullName = document.getElementById("ownerFullName");
        const phone = document.getElementById("ownerPhone");
        const email = document.getElementById("ownerEmail");

        function showValidationError(field, message) {
            createError.textContent = message;
            field.focus();
        }

        if (!fullName.value.trim()) {
            showValidationError(fullName, "Full name is required.");
            return;
        }

        if (!phone.value.trim()) {
            showValidationError(phone, "Phone number is required.");
            return;
        }

        const normalizedPhone = phone.value.trim().replace(/[\s\-()]/g, "");

        if (!/^\+?[0-9]{7,15}$/.test(normalizedPhone)) {
            showValidationError(phone, "Enter 7-15 digits, optionally prefixed by +.");
            return;
        }

        if (!email.value.trim()) {
            showValidationError(email, "Email is required.");
            return;
        }

        if (email.validity.typeMismatch || email.value.trim().length > 254) {
            showValidationError(email, "Enter a valid email address.");
            return;
        }

        const payload = {
            full_name: fullName.value.trim(),
            phone_number: normalizedPhone,
            email: email.value.trim()
        };

        saveOwner.disabled = true;

        try {
            const data = await apiRequest("/pet-owners", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            createModal.close();
            createForm.reset();

            showPassword(data, true);
            loadOwners();

        } catch (error) {
            createError.textContent = error.message;
        } finally {
            saveOwner.disabled = false;
        }
    });

    loadOwners();

    if (new URLSearchParams(window.location.search).get("create") === "1") {
        createOwner.click();
        history.replaceState(null, "", "vet-owners.html");
    }
}
/* PET PROFILE REGISTRATION */

const petForm = document.getElementById("createPetForm");

if (
    petForm &&
    sessionStorage.getItem("pawthy_token") &&
    sessionStorage.getItem("pawthy_role") === "VETERINARIAN"
) {
    const petModal = document.getElementById("createPetModal");
    const petOwner = document.getElementById("petOwner");
    const species = document.getElementById("petSpecies");
    const otherSpecies = document.getElementById("otherSpecies");
    const otherGroup = document.getElementById("otherSpeciesGroup");
    const lifeStage = document.getElementById("petLifeStage");
    const birthDate = document.getElementById("petBirthDate");
    const microchipStatus = document.getElementById("microchipStatus");
    const microchipNumber = document.getElementById("microchipNumber");
    const microchipGroup = document.getElementById("microchipNumberGroup");
    const petError = document.getElementById("createPetError");

    /* Birth date validation */

    const today = new Date();

    birthDate.max = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    /* Load existing pet owners */

    async function loadPetOwners() {
        petOwner.replaceChildren(
            new Option("Loading owners...", "")
        );

        petOwner.disabled = true;

        const selectedOwnerId = new URLSearchParams(
            window.location.search
        ).get("ownerId");

        try {
            if (selectedOwnerId !== null) {
                if (!selectedOwnerId.trim()) {
                    throw new Error("Invalid owner ID.");
                }

                const owner = await apiRequest(
                    `/pet-owners/${encodeURIComponent(selectedOwnerId)}`
                );

                if (owner.id !== selectedOwnerId) {
                    throw new Error("Invalid owner account.");
                }

                petOwner.replaceChildren(
                    new Option(
                        `${displayOwner(owner)}`,
                        owner.id,
                        true,
                        true
                    )
                );

                return;
            }

            let cursor = null;
            const owners = [];

            do {
                const params = new URLSearchParams({
                    limit: "100"
                });

                if (cursor) {
                    params.set("cursor", cursor);
                }

                const data = await apiRequest(
                    `/pet-owners?${params.toString()}`
                );

                owners.push(...data.items);
                cursor = data.next_cursor;

            } while (cursor);

            petOwner.replaceChildren(
                new Option("Select pet owner", "")
            );

            owners.forEach(owner => {
                petOwner.add(
                    new Option(
                        `${displayOwner(owner)}`,
                        owner.id
                    )
                );
            });

            if (owners.length === 0) {
                petError.textContent =
                    "Create a pet owner account first.";
            }

        } catch (error) {
            petOwner.replaceChildren(
                new Option("Unable to load owners", "")
            );

            petError.textContent = error.message;

        } finally {
            petOwner.disabled = selectedOwnerId !== null;
        }
    }

    /* Species and life stage */

   const lifeStages = {
    cat: ["Kitten", "Young Adult", "Mature Adult", "Senior"],
    dog: ["Puppy", "Young Adult", "Mature Adult", "Senior"],
    other: ["Juvenile", "Young Adult", "Adult", "Senior"]
};

    function updateSpecies() {
        const isOther = species.value === "other";

        otherGroup.hidden = !isOther;
        otherSpecies.required = isOther;

        if (!isOther) {
            otherSpecies.value = "";
        }

        lifeStage.replaceChildren(
            new Option("Select life stage", "")
        );

        const stages = lifeStages[species.value] || [];

        stages.forEach(stage => {
            lifeStage.add(
                new Option(stage, stage.toUpperCase().replaceAll(" ", "_"))
            );
        });

        lifeStage.disabled = stages.length === 0;
    }

    species.addEventListener("change", updateSpecies);

    /* Conditional microchip number */

    function updateMicrochip() {
        const hasMicrochip = microchipStatus.value === "yes";

        microchipGroup.hidden = !hasMicrochip;
        microchipNumber.required = hasMicrochip;

        if (!hasMicrochip) {
            microchipNumber.value = "";
        }
    }

    microchipStatus.addEventListener(
        "change",
        updateMicrochip
    );

    /* Open registration form */

    document.getElementById("createPetButton").onclick = () => {
        petForm.reset();
        petError.textContent = "";

        updateSpecies();
        updateMicrochip();

        petModal.showModal();
        loadPetOwners();
    };

    /* Close registration form */

    document.getElementById("cancelPetButton").onclick = () => {
        petModal.close();
    };

    /* Pet Registration API */

const savePetButton = document.getElementById("savePetButton");

savePetButton.disabled = false;

petForm.addEventListener("submit", async event => {
    event.preventDefault();

    petError.textContent = "";
    const selectedOwnerId = new URLSearchParams(
        window.location.search
    ).get("ownerId");

    if (!petOwner.value ||
        (selectedOwnerId !== null &&
         petOwner.value !== selectedOwnerId)) {
        petError.textContent = "A valid pet owner is required.";
        return;
    }

    savePetButton.disabled = true;

    const payload = {
        name: document.getElementById("petName").value.trim(),
        species_code: species.value.toUpperCase(),
        sex: document.getElementById("petSex").value.toUpperCase(),
        date_of_birth: birthDate.value,
        birth_date_accuracy: document.getElementById("birthDateType").value.toUpperCase(),
        life_stage: lifeStage.value,
        microchip_status: microchipStatus.value.toUpperCase()
    };

    const breed = document.getElementById("petBreed").value.trim();

    if (breed) {
        payload.breed = breed;
    }

    if (payload.species_code === "OTHER") {
        payload.other_species_name = otherSpecies.value.trim();
    }

    if (payload.microchip_status === "YES") {
        payload.microchip_number = microchipNumber.value.trim();
    }

    try {
        await apiRequest(
            `/pet-owners/${encodeURIComponent(petOwner.value)}/pets`,
            {
                method: "POST",
                body: JSON.stringify(payload)
            }
        );

        petModal.close();
        petForm.reset();

        alert("Pet profile created successfully.");
        window.location.reload();
    } catch (error) {
        petError.textContent = error.message;
    } finally {
        savePetButton.disabled = false;
    }
});
}
/* CLINICAL RECORD MANAGEMENT */


// Issue #82 - Workspace loading lifecycle
let workspaceDataReady = false;
let workspaceNavigationReady = false;
let workspaceFailed = false;

function finishWorkspaceLoading(error = null, navigation = false) {
    const root = document.documentElement;
    const loading = document.getElementById("workspaceLoading");

    if (!loading || !root.classList.contains("workspace-pending")) return;

    if (workspaceFailed) return;

    if (error) {
        workspaceFailed = true;
        loading.textContent = "Unable to load workspace: " + error.message;
        loading.setAttribute("role", "alert");

        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "Retry";
        retry.addEventListener("click", () => location.reload());
        loading.append(document.createElement("br"), retry);
        return;
    }

    if (navigation) workspaceNavigationReady = true;
    else workspaceDataReady = true;

    if (!workspaceDataReady || !workspaceNavigationReady) return;

    loading.hidden = true;
    root.classList.remove("workspace-pending");
}

async function getClinicalPetContext() {
    const params = new URLSearchParams(window.location.search);
    const ownerId = params.get("ownerId");
    const petId = params.get("petId");

    if (ownerId === null && petId === null) return null;

    if (!ownerId?.trim() || !petId?.trim()) {
        throw new Error("Invalid owner or pet ID.");
    }

    const owner = await apiRequest(
        `/pet-owners/${encodeURIComponent(ownerId)}`
    );

    const pet = await apiRequest(
        `/pets/${encodeURIComponent(petId)}`
    );

    if (owner.id !== ownerId ||
        pet.id !== petId ||
        pet.owner_id !== ownerId) {
        throw new Error("Invalid owner-pet association.");
    }

    return { ownerId, petId, pet };
}

const clinicalForm = document.getElementById("createClinicalForm");

if (
    clinicalForm &&
    sessionStorage.getItem("pawthy_token") &&
    sessionStorage.getItem("pawthy_role") === "VETERINARIAN"
) {
    const clinicalModal = document.getElementById("createClinicalModal");
    const clinicalError = document.getElementById("createClinicalError");
    const visitDate = document.getElementById("visitDate");
    const clinicalDetails = document.getElementById("clinicalDetailsModal");

    function getLocalDate() {
        const today = new Date();

        return [
            today.getFullYear(),
            String(today.getMonth() + 1).padStart(2, "0"),
            String(today.getDate()).padStart(2, "0")
        ].join("-");
    }

    /* Open clinical record form */

    document.getElementById("createClinicalButton").onclick = () => {
        clinicalForm.reset();
        clinicalError.textContent = "";

        visitDate.value = getLocalDate();
        visitDate.max = getLocalDate();

        clinicalModal.showModal();
    };

    /* Close clinical record form */

    document.getElementById("cancelClinicalButton").onclick = () => {
        clinicalModal.close();
    };

    /* Close record details */

    document.getElementById("closeClinicalDetails").onclick = () => {
        clinicalDetails.close();
    };

/* Clinical Record API */

const clinicalPet = document.getElementById("clinicalPet");
const saveClinicalButton = document.getElementById("saveClinicalButton");

async function loadClinicalPets() {
    clinicalPet.disabled = true;
    saveClinicalButton.disabled = true;
    clinicalPet.replaceChildren(new Option("Select a pet", ""));

    try {
        const context = await getClinicalPetContext();

        if (context) {
            clinicalPet.replaceChildren(
                new Option(
                    context.pet.name,
                    context.petId,
                    true,
                    true
                )
            );

            clinicalPet.disabled = true;
            saveClinicalButton.disabled = false;
            return;
        }

        let cursor = null;

        do {
            const query = cursor
                ? `?limit=100&cursor=${encodeURIComponent(cursor)}`
                : "?limit=100";

            const data = await apiRequest(`/pets${query}`);

            for (const pet of data.items) {
                clinicalPet.add(
                    new Option(`${pet.name} (${pet.owner_id})`, pet.id)
                );
            }

            cursor = data.next_cursor;
        } while (cursor);

        clinicalPet.disabled = false;
        saveClinicalButton.disabled = clinicalPet.options.length <= 1;

    } catch (error) {
        clinicalError.textContent = error.message;
    }
}

document.getElementById("createClinicalButton")
    .addEventListener("click", loadClinicalPets);

clinicalForm.addEventListener("submit", async event => {
    event.preventDefault();
    clinicalError.textContent = "";

    if (saveClinicalButton.disabled) return;

    if (!clinicalPet.value) {
        clinicalError.textContent = "Please select a pet.";
        return;
    }

    try {
        const context = await getClinicalPetContext();

        if (context && clinicalPet.value !== context.petId) {
            throw new Error("Invalid pet selection.");
        }
    } catch (error) {
        clinicalError.textContent = error.message;
        return;
    }

    saveClinicalButton.disabled = true;

    const payload = {
        visit_date: visitDate.value,
        visit_type: document.getElementById("visitType").value.toUpperCase(),
        reason_for_visit: document.getElementById("clinicalReason").value.trim(),
        clinical_findings: document.getElementById("clinicalFindings").value.trim(),
        diagnosis: document.getElementById("clinicalDiagnosis").value.trim(),
        treatment: document.getElementById("clinicalTreatment").value.trim(),
        prescribed_medication: document.getElementById("clinicalMedication").value.trim(),
        additional_clinical_notes: document.getElementById("clinicalNotes").value.trim()
    };

    try {
        await apiRequest(
            `/pets/${encodeURIComponent(clinicalPet.value)}/medical-records`,
            {
                method: "POST",
                body: JSON.stringify(payload)
            }
        );

        clinicalModal.close();
        alert("Clinical record created successfully.");
        window.location.reload();

    } catch (error) {
        clinicalError.textContent = error.message;
    } finally {
        saveClinicalButton.disabled = false;
    }
});
   
}
// P1 API helpers: use DOM text rather than untrusted HTML.
async function p1All(path, filters = {}) {
    let cursor = null;
    const rows = [];
    do {
        const params = new URLSearchParams({ ...filters, limit: "100" });
        if (cursor) params.set("cursor", cursor);
        const page = await apiRequest(path + "?" + params);
        rows.push(...page.items);
        cursor = page.next_cursor;
    } while (cursor);
    return rows;
}
const p1Field = id => document.getElementById(id);
const p1Stamp = (date, clock) => date + "T" + clock + ":00+03:00";
const p1Date = stamp => {
    const parts = new Intl.DateTimeFormat("en-GB", {timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(stamp));
    const v = Object.fromEntries(parts.map(p=>[p.type,p.value]));
    return v.year+"-"+v.month+"-"+v.day;
};
const p1Time = stamp => new Date(stamp).toLocaleTimeString("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });

// Sprint 4 - Consistent display dates

// Sprint 4 - Human-readable enum labels

function displayOwner(owner) {
    return owner.phone_number
        ? `${owner.full_name} (${owner.phone_number})`
        : owner.full_name;
}

function displayLabel(value) {
    if (!value) return "—";
    return String(value)
        .toLowerCase()
        .replaceAll("_", " ")
        .replace(/\b[a-z]/g, letter => letter.toUpperCase());
}

function displayDate(value) {
    if (!value) return "—";
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        return text.split("-").reverse().join(".");
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return p1Date(date).split("-").reverse().join(".");
}

function displayDateTime(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return displayDate(date) + " " + p1Time(date);
}

function p1Cell(row, text) { row.insertCell().textContent = text ?? "—"; }
function p1Button(cell, label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", action);
    cell.appendChild(button);
    return button;
}
function p1Option(select, value, text, selected = false) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    option.selected = selected;
    select.appendChild(option);
}

const vaccinationForm = document.getElementById("createVaccinationForm");

if (vaccinationForm) {
    const field = id => document.getElementById(id);
    const modal = field("createVaccinationModal");
    const pet = field("vaccinationPet");
    const selection = field("vaccineSelection");
    const manual = field("manualVaccineName");
    const date = field("administrationDate");
    const due = field("nextDueDate");
    const error = field("createVaccinationError");
    const save = field("saveVaccinationButton");
    const search = field("vaccinationSearch");
    const table = field("vaccinationsTableBody");
    const message = field("vaccinationsMessage");

    let pets = [];
    let petContext = null;
    let contextReady = false;
    let records = [];
    let editing = null;
    let selectedRecord = null;

    const previous = field("previousVaccination");

    function loadPrevious() {
        previous.replaceChildren(
            new Option("No previous vaccination", "")
        );

        records.filter(r =>
            r.pet_id === pet.value &&
            (!editing || r.id !== editing.id)
        ).forEach(r => {
            previous.add(new Option(
                r.vaccine_name + " - " + displayDate(r.administration_date),
                r.id
            ));
        });
    }

    let catalogueRequest = 0;

    async function loadCatalogue() {
        const request = ++catalogueRequest;
        const currentPet = pets.find(p => p.id === pet.value);

        selection.replaceChildren(
            new Option("Enter vaccine manually", "manual")
        );
        selection.value = "manual";
        selection.dispatchEvent(new Event("change"));

        if (!currentPet) return;

        try {
            const names = await apiRequest(
                "/species/" +
                encodeURIComponent(currentPet.species_code) +
                "/vaccines"
            );

            if (request !== catalogueRequest ||
                pet.value !== currentPet.id) return;

            names.forEach(v => {
                selection.add(new Option(v.name, v.name));
            });
        } catch (err) {
            if (request === catalogueRequest) {
                error.textContent =
                    "Catalogue unavailable. Manual entry is allowed.";
            }
        }
    }

    pet.addEventListener("change", () => {
        loadPrevious();
        loadCatalogue();
    });

    async function fetchAll(path) {
        let items = [];
        let cursor = null;
        do {
            const result = await apiRequest(
                path + "?limit=100" +
                (cursor ? "&cursor=" + encodeURIComponent(cursor) : "")
            );
            items.push(...result.items);
            cursor = result.next_cursor;
        } while (cursor);
        return items;
    }

    function today() {
        return new Intl.DateTimeFormat("sv-SE", {
            timeZone: "Europe/Istanbul"
        }).format(new Date());
    }

    function updateDueDate() {
        if (!date.value) {
            due.removeAttribute("min");
            return;
        }
        const d = new Date(date.value + "T00:00:00Z");
        d.setUTCDate(d.getUTCDate() + 1);
        due.min = d.toISOString().split("T")[0];
        if (due.value && due.value < due.min) due.value = "";
    }

    date.addEventListener("change", updateDueDate);

    selection.addEventListener("change", () => {
        field("manualVaccineGroup").hidden =
            selection.value !== "manual";
        manual.required = selection.value === "manual";
    });

    field("createVaccinationButton").addEventListener("click", () => {
        editing = null;
        vaccinationForm.reset();
        modal.querySelector("h2").textContent = "Add Vaccination";
        save.textContent = "Save Vaccination";
        error.textContent = "";
        date.max = today();
        date.value = today();
        updateDueDate();

        pet.replaceChildren(new Option("Select a pet", ""));
        pets.forEach(p => {
            pet.add(new Option(p.name + " (" + p.owner_id + ")", p.id));
        });

        if (petContext) {
            pet.value = petContext.petId;
        }

        loadCatalogue();
        pet.disabled = Boolean(petContext) || !pets.length;
        selection.value = "manual";
        field("manualVaccineGroup").hidden = false;
        manual.required = true;
        save.disabled = !pets.length;
        loadPrevious();
        modal.showModal();
    });

    field("cancelVaccinationButton").addEventListener("click", () => {
        modal.close();
    });

    field("closeVaccinationDetails").addEventListener("click", () => {
        field("vaccinationDetailsModal").close();
    });

    field("editVaccinationButton").addEventListener("click", () => {
        const record = selectedRecord;
        if (!record) return;

        field("vaccinationDetailsModal").close();
        field("createVaccinationButton").click();

        editing = record;
        modal.querySelector("h2").textContent = "Edit Vaccination";
        save.textContent = "Save Changes";

        pet.value = record.pet_id;
        loadCatalogue();
        pet.disabled = true;
        manual.value = record.vaccine_name;
        date.value = record.administration_date;
        updateDueDate();
        due.value = record.next_due_date || "";
        field("vaccinationNotes").value =
            record.additional_notes || "";

        loadPrevious();
        previous.value = record.previous_vaccination_id || "";
    });

    vaccinationForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (save.disabled) return;

        error.textContent = "";

        if (!contextReady || !pet.value ||
            !pets.some(p => p.id === pet.value) ||
            (petContext && pet.value !== petContext.petId) ||
            (editing && editing.pet_id !== pet.value)) {
            error.textContent = "Invalid pet selection.";
            return;
        }

        save.disabled = true;

        const payload = {
            vaccine_name: selection.value === "manual"
                ? manual.value.trim() : selection.value,
            administration_date: date.value,
            next_due_date: due.value || null,
            additional_notes: field("vaccinationNotes").value.trim()
        };

        if (previous.value &&
            (!editing || previous.value !== editing.previous_vaccination_id)) {
            payload.previous_vaccination_id = previous.value;
        }

        if (editing &&
            payload.next_due_date === (editing.next_due_date || null)) {
            delete payload.next_due_date;
        }

        if (editing && editing.previous_vaccination_id &&
            !previous.value) {
            error.textContent = "Existing vaccination links cannot be removed.";
            save.disabled = false;
            return;
        }

        try {
            await apiRequest(
                "/pets/" + encodeURIComponent(pet.value) + "/vaccinations" +
                (editing ? "/" + encodeURIComponent(editing.id) : ""),
                {
                    method: editing ? "PATCH" : "POST",
                    body: JSON.stringify(payload)
                }
            );
            modal.close();
            alert("Vaccination saved successfully.");
            await initialize();
        } catch (err) {
            error.textContent = err.message;
        } finally {
            save.disabled = false;
        }
    });

    function showDetails(record) {
        selectedRecord = record;
        const details = {
            vaccinationDetailId: record.id,
            vaccinationDetailPet: record.petName,
            vaccinationDetailName: record.vaccine_name,
            vaccinationDetailDate: displayDate(record.administration_date),
            vaccinationDetailDue: displayDate(record.next_due_date),
            vaccinationDetailNotes: record.additional_notes
        };

        Object.entries(details).forEach(([id, value]) => {
            field(id).textContent = value || "—";
        });

        field("vaccinationDetailsModal").showModal();
    }

    function render() {
        table.replaceChildren();
        const query = search.value.trim().toLowerCase();

        const filtered = records.filter(r =>
            [r.id, r.petName, r.vaccine_name,
             r.administration_date, r.next_due_date,
             displayDate(r.administration_date),
             displayDate(r.next_due_date)]
                .some(v => String(v || "").toLowerCase().includes(query))
        );

        filtered.forEach(record => {
            const row = table.insertRow();

            (petContext
                ? [record.vaccine_name,
                   displayDate(record.administration_date),
                   displayDate(record.next_due_date)]
                : [record.petName, record.vaccine_name,
                   displayDate(record.administration_date),
                   displayDate(record.next_due_date)])
                .forEach(value => {
                    row.insertCell().textContent = value || "—";
                });

            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "View Details";
            button.addEventListener("click", () => showDetails(record));
            row.insertCell().appendChild(button);
        });

        message.textContent = filtered.length
            ? filtered.length + " vaccination record(s)."
            : "No vaccination records found.";
    }

    search.addEventListener("input", render);

    async function initialize() {
        message.textContent = "Loading vaccination records...";
        search.disabled = true;
        field("createVaccinationButton").disabled = true;

        try {
            contextReady = false;
            petContext = await getClinicalPetContext();

            pets = petContext
                ? [petContext.pet]
                : await fetchAll("/pets");

            if (petContext) {
                const header =
                    document.querySelector(".page-header");

                header.querySelector("h1").textContent =
                    `${petContext.pet.name} — Vaccinations`;

                header.classList.add("pet-vaccination-header");

                const panel = table.closest(".owners-panel");
                panel.classList.add("pet-vaccination-panel");

                table.closest("table")
                    .querySelector("thead th").hidden = true;

                if (!panel.querySelector(".pet-vaccination-title")) {
                    const title = document.createElement("h2");
                    title.className = "pet-vaccination-title";
                    title.textContent = "Vaccinations";
                    panel.prepend(title);
                }

                if (!header.querySelector(".pet-context-back")) {
                    const back = document.createElement("a");
                    back.className = "pet-context-back";

                    back.href = `vet-pets.html?${new URLSearchParams({
                        ownerId: petContext.ownerId,
                        petId: petContext.petId
                    })}`;

                    back.textContent = "← Back to Pet Overview";
                    header.querySelector("div").prepend(back);
                }
            }
            records = [];

            for (const p of pets) {
                const items = await fetchAll(
                    "/pets/" + encodeURIComponent(p.id) + "/vaccinations"
                );
                records.push(...items.map(r => ({
                    ...r, petName: p.name
                })));
            }

            records.sort((a, b) =>
                b.administration_date.localeCompare(a.administration_date)
            );

            contextReady = true;
            search.disabled = false;
            field("createVaccinationButton").disabled = false;
            render();

            const params = new URLSearchParams(window.location.search);
            const previousId = params.get("previous");

            if (previousId) {
                const record = records.find(r =>
                    r.id === previousId &&
                    r.pet_id === params.get("pet")
                );

                if (record) {
                    field("createVaccinationButton").click();
                    pet.value = record.pet_id;
                    loadCatalogue();
                    manual.value = record.vaccine_name;
                    loadPrevious();
                    previous.value = record.id;
                }

                params.delete("previous");
                params.delete("pet");
                history.replaceState(
                    null, "",
                    window.location.pathname +
                    (params.size ? "?" + params.toString() : "")
                );
            }
        } catch (err) {
            contextReady = false;
            pets = [];
            records = [];
            field("createVaccinationButton").disabled = true;
            table.replaceChildren();
            message.textContent = "Unable to load records: " + err.message;
        }
    }

    initialize();
}

const availabilityForm = document.getElementById("availabilityForm");

if (availabilityForm) {
    const calendar = document.getElementById("availabilityCalendar");
    const modal = document.getElementById("availabilityModal");
    const dateInput = document.getElementById("availabilityDate");
    const startInput = document.getElementById("availabilityStart");
    const endInput = document.getElementById("availabilityEnd");
    const error = document.getElementById("availabilityError");

    let selectedDate = new Date(p1Date(new Date()) + "T12:00:00");
    let calendarView = "week";

    function formatDate(date) {
        const local = new Date(
            date.getTime() - date.getTimezoneOffset() * 60000
        );
        return local.toISOString().split("T")[0];
    }

    function addDays(date, days) {
        const result = new Date(date);
        result.setDate(result.getDate() + days);
        return result;
    }

    function getMonday(date) {
        return addDays(date, -((date.getDay() + 6) % 7));
    }

    function openAvailabilityModal(date, hour, window = null) {
        availabilityForm.reset();
        editingBlock = null;
        p1Field("availabilityModalTitle").textContent = "Add Time Block";
        error.textContent = "";
        dateInput.value = formatDate(date);

        startInput.value = window?.start || String(hour).padStart(2, "0") + ":00";
        endInput.value = window?.end || (hour === 23 ? "23:59" : String(hour + 1).padStart(2, "0") + ":00");

        endInput.setCustomValidity("");
        modal.showModal();
    }


    // Sprint 4 - Independent time block list
    const blockedBody = p1Field("blockedTimeBody");
    const blockedMessage = p1Field("blockedTimeMessage");
    let blockedAscending = true;
    let savedBlocks = [];
    let blockedGeneration = 0;

    function renderBlockedTime() {
        blockedBody.replaceChildren();

        const records = [...savedBlocks].sort((a,b) =>
            (new Date(a.starts_at) - new Date(b.starts_at)) *
            (blockedAscending ? 1 : -1)
        );

        blockedMessage.textContent = records.length
            ? ""
            : "No saved time blocks.";

        records.forEach(item => {
            const row = blockedBody.insertRow();
            const first = p1Date(item.starts_at);
            const last = p1Date(item.ends_at);

            row.insertCell().textContent = displayDate(first) +
                (first !== last ? " – " + displayDate(last) : "");

            row.insertCell().textContent =
                p1Time(item.starts_at) + "–" + p1Time(item.ends_at);

            row.insertCell().textContent =
                item.status === "AVAILABLE" ? "Available" : "Blocked";

            const actions = row.insertCell();

            if (!item.legacy && first === last) {
                p1Button(actions, "Edit", () => {
                    openAvailabilityModal(new Date(item.starts_at),9);
                    editingBlock = item;
                    p1Field("availabilityModalTitle").textContent = "Edit Time Block";
                    dateInput.value = first;
                    startInput.value = p1Time(item.starts_at);
                    endInput.value = p1Time(item.ends_at);
                    p1Field("availabilityStatus").value = item.status.toLowerCase();
                });
            }

            p1Button(actions, "Remove", async () => {
                if (!confirm("Remove this time block? Existing appointments are preserved.")) return;

                try {
                    await apiRequest(
                        (item.legacy ? "/busy-times/" : "/availability/blocks/") + item.id,
                        {method:"DELETE"}
                    );
                    await loadBlockedTime();
                    await renderCalendar();
                } catch(err) {
                    blockedMessage.textContent = err.message;
                }
            });
        });
    }

    async function loadBlockedTime() {
        const generation = ++blockedGeneration;
        blockedMessage.textContent = "Loading time blocks...";
        blockedBody.replaceChildren();

        try {
            const [blocks, legacy] = await Promise.all([
                p1All("/availability/blocks", {}),
                p1All("/busy-times", {})
            ]);

            if (generation !== blockedGeneration) return;

            savedBlocks = [
                ...blocks.map(b => ({...b, legacy:false})),
                ...legacy.map(b => ({...b, legacy:true, status:"BUSY"}))
            ];

            renderBlockedTime();
        } catch(err) {
            if (generation === blockedGeneration) {
                blockedMessage.textContent = "Unable to load time blocks: " + err.message;
            }
        }
    }

    p1Field("sortBlockedTime").addEventListener("click", () => {
        blockedAscending = !blockedAscending;
        p1Field("sortBlockedTime").textContent =
            blockedAscending ? "Date ↑" : "Date ↓";
        renderBlockedTime();
    });

    p1Field("addBlockedTime").addEventListener("click", () => {
        openAvailabilityModal(new Date(),9);
        p1Field("availabilityStatus").value = "busy";
    });

    let calendarGeneration = 0;
    let editingBlock = null;
    async function renderCalendar() {
        const generation = ++calendarGeneration;
        calendar.innerHTML = "";

        const firstDay = calendarView === "week"
            ? getMonday(selectedDate)
            : selectedDate;

        const dayCount = calendarView === "week" ? 7 : 1;
        const message = p1Field("availabilityMessage");
        message.textContent = "Loading calendar…";
        let data, legacyIds;
        try {
            data = await apiRequest("/veterinarian/calendar?" + new URLSearchParams({view: calendarView, date: formatDate(selectedDate)}));
            legacyIds = new Set((await p1All("/busy-times",{from:data.from,to:data.to})).map(b=>b.id));
        } catch (err) {
            if (generation === calendarGeneration) message.textContent = err.message;
            return;
        }
        if (generation !== calendarGeneration) return;
        message.textContent = "";

        const days = Array.from(
            { length: dayCount },
            (_, index) => addDays(firstDay, index)
        );

        const period = document.getElementById("calendarPeriod");

        period.textContent = dayCount === 7
            ? displayDate(formatDate(days[0])) +
              " – " +
              displayDate(formatDate(days[6]))
            : firstDay.toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });

        const grid = document.createElement("div");
        grid.className = "compact-availability-grid";
        grid.dataset.view = calendarView;

        days.forEach(day => {
            const dateKey = formatDate(day);
            const from = Date.parse(p1Stamp(dateKey, "00:00"));
            const to = from + 86400000;

            const segments = data.intervals.map(item => ({
                status: item.status,
                start: Math.max(from, Date.parse(item.starts_at)),
                end: Math.min(to, Date.parse(item.ends_at))
            })).filter(item => item.start < item.end)
              .sort((a, b) => a.start - b.start);

            const card = document.createElement("article");
            card.className = "compact-availability-day";

            const title = document.createElement("h3");
            title.textContent = day.toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "short"
            });
            card.appendChild(title);

            const relevant = segments.filter(
                item => item.status !== "CLOSED"
            );

            if (!relevant.length) {
                const empty = document.createElement("p");
                empty.textContent = segments.length
                    ? "Clinic closed"
                    : "Unavailable data";
                card.appendChild(empty);
            }

            const visible = relevant.length
                ? segments.filter(item =>
                    item.end > relevant[0].start &&
                    item.start < relevant[relevant.length - 1].end
                )
                : [];

            visible.forEach(segment => {
                const row = document.createElement("div");
                row.className = "compact-availability-row";
                row.dataset.status = segment.status;

                const time = document.createElement("strong");
                time.textContent =
                    PawthyCalendar.clock(segment.start) + " – " +
                    PawthyCalendar.displayEnd(segment.end);

                const status = document.createElement("span");
                status.textContent = segment.status === "BUSY"
                    ? "Busy / Unavailable"
                    : displayLabel(segment.status);

                row.append(time, status);

                const actions = document.createElement("div");
                actions.className = "compact-availability-actions";

                const blockWindow =
                    PawthyCalendar.minuteWindow(segment);

                if (blockWindow) {
                    p1Button(actions, "Add Block", () =>
                        openAvailabilityModal(day, 9, blockWindow)
                    );
                }

                const appointmentWindow =
                    segment.status === "AVAILABLE"
                    ? PawthyCalendar.minuteWindow(segment, 30, 10)
                    : null;

                if (appointmentWindow) {
                    p1Button(actions, "Appointment", () => {
                        window.location.href =
                            "vet-appointments.html?" +
                            new URLSearchParams({
                                date: dateKey,
                                start: appointmentWindow.start,
                                end: appointmentWindow.end
                            });
                    });
                }

                row.appendChild(actions);
                card.appendChild(row);
            });

            grid.appendChild(card);
        });

        calendar.appendChild(grid);
        const events = document.createElement("div");
        data.events.forEach(item => {
            const line = document.createElement("p");
            line.textContent = displayDateTime(item.starts_at) + " – " + displayDateTime(item.ends_at)
                + (item.kind === "AVAILABILITY_BLOCK" ? " — Configured block: " : " — ") + item.status
                + (item.appointment ? " — " + item.appointment.owner_name : "");
            if (item.kind === "AVAILABILITY_BLOCK") {
                const route=legacyIds.has(item.id)?"/busy-times/":"/availability/blocks/";
                if (!legacyIds.has(item.id) && p1Date(item.starts_at)===p1Date(item.ends_at)) {
                    p1Button(line,"Edit block",()=>{
                        openAvailabilityModal(new Date(p1Date(item.starts_at) + "T12:00:00"),9);
                        editingBlock=item;
                        p1Field("availabilityModalTitle").textContent="Edit Time Block";
                        dateInput.value=p1Date(item.starts_at);
                        startInput.value=p1Time(item.starts_at);
                        endInput.value=p1Time(item.ends_at);
                        p1Field("availabilityStatus").value=item.status.toLowerCase();
                    });
                }
                p1Button(line, "Remove block", async () => {
                    if (!confirm("Remove this time block? Existing appointments are preserved.")) return;
                    try { await apiRequest(route + item.id, {method:"DELETE"}); await loadBlockedTime(); await renderCalendar(); }
                    catch (err) { message.textContent = err.message; }
                });
            }
            events.appendChild(line);
        });
        calendar.appendChild(events);

        document.getElementById("dayViewButton")
            .classList.toggle("active", calendarView === "day");

        document.getElementById("weekViewButton")
            .classList.toggle("active", calendarView === "week");
    }

    document.getElementById("previousPeriod")
        .addEventListener("click", () => {
            selectedDate = addDays(
                selectedDate,
                calendarView === "week" ? -7 : -1
            );
            renderCalendar();
        });

    document.getElementById("nextPeriod")
        .addEventListener("click", () => {
            selectedDate = addDays(
                selectedDate,
                calendarView === "week" ? 7 : 1
            );
            renderCalendar();
        });

    document.getElementById("todayButton")
        .addEventListener("click", () => {
            selectedDate = new Date(p1Date(new Date()) + "T12:00:00");
            renderCalendar();
        });

    document.getElementById("dayViewButton")
        .addEventListener("click", () => {
            calendarView = "day";
            renderCalendar();
        });

    document.getElementById("weekViewButton")
        .addEventListener("click", () => {
            calendarView = "week";
            renderCalendar();
        });

    document.getElementById("createAvailabilityButton")
        .addEventListener("click", () => {
            openAvailabilityModal(selectedDate, 9);
        });

    document.getElementById("cancelAvailabilityButton")
        .addEventListener("click", () => {
            modal.close();
        });

    function validateAvailabilityTime() {
        const invalid = startInput.value &&
            endInput.value &&
            endInput.value <= startInput.value;

        const message = invalid
            ? "End time must be later than start time."
            : "";

        error.textContent = message;
        endInput.setCustomValidity(message);
    }

    startInput.addEventListener("change", validateAvailabilityTime);
    endInput.addEventListener("change", validateAvailabilityTime);

    const saveBlock = p1Field("saveAvailabilityButton");
    saveBlock.disabled = false;
    availabilityForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (!availabilityForm.reportValidity()) return;
        saveBlock.disabled = true;
        try {
            await apiRequest("/availability/blocks" + (editingBlock ? "/" + editingBlock.id : ""), {method:editingBlock?"PATCH":"POST", body:JSON.stringify({
                starts_at:p1Stamp(dateInput.value,startInput.value), ends_at:p1Stamp(dateInput.value,endInput.value),
                status:p1Field("availabilityStatus").value.toUpperCase()
            })});
            modal.close();
            await loadBlockedTime();
            await renderCalendar();
        } catch (err) { error.textContent = err.message; }
        finally { saveBlock.disabled = false; }
    });

    loadBlockedTime().catch(console.error);
    window.addEventListener("pawthy-schedule-updated", renderCalendar);
    renderCalendar();
}
// Appointments - US-12

const appointmentForm = document.getElementById("createAppointmentForm");

if (appointmentForm) {
    const modal = p1Field("createAppointmentModal");
    const ownerSelect = p1Field("appointmentOwner");
    const petSelect = p1Field("appointmentPets");
    const dateInput = p1Field("appointmentDate");
    const startInput = p1Field("appointmentStart");
    const endInput = p1Field("appointmentEnd");
    const reason = p1Field("appointmentReason");
    const notes = p1Field("appointmentNotes");
    const error = p1Field("createAppointmentError");
    const save = p1Field("saveAppointmentButton");
    const table = p1Field("appointmentsTableBody");
    const message = p1Field("appointmentsMessage");
    const detail = p1Field("appointmentDetailsModal");
    const filter = p1Field("appointmentStatusFilter");
    let editing = null, selected = null, petGeneration = 0;

    // Sprint 4 - Appointment calendar
    let appointmentDay = new Date(p1Date(new Date()) + "T12:00:00");
    let scheduleGeneration = 0;

    const layout = document.createElement("div");
    layout.className = "pawthy-calendar-layout";

    const mini = document.createElement("section");
    mini.className = "pawthy-mini-calendar";

    const schedule = document.createElement("section");
    schedule.className = "appointment-day-schedule";

    layout.append(mini, schedule);
    const appointmentFilters = document.querySelector(".appointment-filters");
    appointmentFilters.before(layout);

    const historyHeading = document.createElement("h2");
    historyHeading.textContent = "Appointment History & Search";
    historyHeading.className = "appointment-history-heading";
    appointmentFilters.before(historyHeading);

    function dayKey(date) {
        return date.getFullYear() + "-" +
            String(date.getMonth() + 1).padStart(2, "0") + "-" +
            String(date.getDate()).padStart(2, "0");
    }

    function renderAppointmentMonth() {
        mini.replaceChildren();

        const y = appointmentDay.getFullYear();
        const m = appointmentDay.getMonth();

        const heading = document.createElement("div");
        heading.className = "mini-calendar-heading";

        const month = document.createElement("select");
        month.setAttribute("aria-label", "Calendar month");

        for (let i = 0; i < 12; i++) {
            month.add(new Option(
                new Date(2000, i, 1).toLocaleString("en", {
                    month: "long"
                }), i
            ));
        }

        month.value = m;

        const year = document.createElement("select");
        year.setAttribute("aria-label", "Calendar year");

        const current = new Date().getFullYear();

        for (let i = current - 100; i <= current + 20; i++) {
            year.add(new Option(i, i));
        }

        year.value = y;

        function changeMonth() {
            const yy = Number(year.value);
            const mm = Number(month.value);
            const last = new Date(yy, mm + 1, 0).getDate();

            appointmentDay = new Date(
                yy, mm,
                Math.min(appointmentDay.getDate(), last),
                12
            );

            renderAppointmentMonth();
            renderAppointmentSchedule();
        }

        month.addEventListener("change", changeMonth);
        year.addEventListener("change", changeMonth);

        function moveMonth(delta) {
            const target = new Date(y,m+delta,1,12);
            if (target.getFullYear() < current-100 ||
                target.getFullYear() > current+20) return;

            appointmentDay = new Date(
                target.getFullYear(),
                target.getMonth(),
                Math.min(appointmentDay.getDate(),
                    new Date(target.getFullYear(),
                        target.getMonth()+1,0).getDate()),
                12
            );

            renderAppointmentMonth();
            renderAppointmentSchedule().catch(console.error);
        }

        const previous = document.createElement("button");
        previous.type = "button";
        previous.textContent = "‹";
        previous.setAttribute("aria-label","Previous month");
        previous.addEventListener("click",()=>moveMonth(-1));

        const next = document.createElement("button");
        next.type = "button";
        next.textContent = "›";
        next.setAttribute("aria-label","Next month");
        next.addEventListener("click",()=>moveMonth(1));

        heading.append(previous, month, year, next);
        mini.appendChild(heading);

        const grid = document.createElement("div");
        grid.className = "mini-calendar-grid";

        ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].forEach(label => {
            const cell = document.createElement("span");
            cell.className = "mini-calendar-weekday";
            cell.textContent = label;
            grid.appendChild(cell);
        });

        const offset = (new Date(y,m,1).getDay() + 6) % 7;

        for (let i = 0; i < offset; i++) {
            grid.appendChild(document.createElement("span"));
        }

        const count = new Date(y,m+1,0).getDate();

        for (let d = 1; d <= count; d++) {
            const date = new Date(y,m,d,12);
            const button = document.createElement("button");

            button.type = "button";
            button.textContent = d;
            button.dataset.date = dayKey(date);

            const active = d === appointmentDay.getDate();

            button.classList.toggle("selected", active);
            button.setAttribute("aria-pressed", String(active));
            button.setAttribute("aria-label", dayKey(date));

            button.classList.toggle(
                "today",
                dayKey(date) === p1Date(new Date())
            );

            button.addEventListener("click", () => {
                appointmentDay = date;
                renderAppointmentMonth();
                renderAppointmentSchedule();
            });

            grid.appendChild(button);
        }

        mini.appendChild(grid);

        const markerMessage = document.createElement("p");
        markerMessage.className = "calendar-marker-message";
        markerMessage.textContent = "Loading appointment dates...";
        mini.appendChild(markerMessage);

        const from = dayKey(new Date(y,m,1,12));
        const to = dayKey(new Date(y,m+1,1,12));

        p1All("/appointments",{
            status:"CONFIRMED",
            from:p1Stamp(from,"00:00"),
            to:p1Stamp(to,"00:00")
        }).then(rows=>{
            if (!grid.isConnected) return;

            const dates = new Set(rows.map(a=>p1Date(a.starts_at)));

            grid.querySelectorAll("button[data-date]").forEach(button=>{
                if (!dates.has(button.dataset.date)) return;

                button.classList.add("has-appointment");
                button.setAttribute("aria-label",
                    button.dataset.date + ", confirmed appointment");
            });

            markerMessage.textContent = dates.size
                ? "• Confirmed appointment"
                : "No confirmed appointments this month.";

        }).catch(()=>{
            if (grid.isConnected) {
                markerMessage.textContent =
                    "Appointment dates could not be loaded.";
            }
        });

        p1Button(mini, "Today", () => {
            appointmentDay = new Date(
                p1Date(new Date()) + "T12:00:00"
            );
            renderAppointmentMonth();
            renderAppointmentSchedule();
        });
    }

    async function renderAppointmentSchedule() {
        const generation = ++scheduleGeneration;

        schedule.replaceChildren();

        const title = document.createElement("h2");
        title.textContent = appointmentDay.toLocaleDateString(
            "en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            }
        );

        schedule.appendChild(title);

        const content = document.createElement("div");
        content.textContent = "Loading schedule...";
        schedule.appendChild(content);

        try {
            const data = await apiRequest(
                "/veterinarian/calendar?" +
                new URLSearchParams({
                    view: "day",
                    date: dayKey(appointmentDay)
                })
            );

            if (generation !== scheduleGeneration) return;

            content.replaceChildren();

            const wrapper = document.createElement("div");
            wrapper.className = "daily-schedule-wrapper";

            const daily = document.createElement("table");
            daily.className = "daily-schedule-table";

            const header = daily.createTHead().insertRow();

            ["Time", "Pet / Owner", "Reason", "Status", "Action"].forEach(label => {
                const th = document.createElement("th");
                th.textContent = label;
                header.appendChild(th);
            });

            const body = daily.createTBody();
            const appointments = data.events.filter(e => e.appointment);
            const rows = [];

            data.intervals.forEach(item => {
                if (item.status === "CLOSED") return;

                let ranges = [[
                    new Date(item.starts_at).getTime(),
                    new Date(item.ends_at).getTime()
                ]];

                appointments.forEach(event => {
                    const a = new Date(event.starts_at).getTime();
                    const b = new Date(event.ends_at).getTime();

                    ranges = ranges.flatMap(([x,y]) => {
                        if (b <= x || a >= y) return [[x,y]];
                        return [[x,Math.min(a,y)],
                                [Math.max(b,x),y]].filter(r=>r[1]>r[0]);
                    });
                });

                ranges.forEach(([x,y]) => rows.push({
                    starts_at: new Date(x).toISOString(),
                    ends_at: new Date(y).toISOString(),
                    status: item.status === "BUSY" ? "BLOCKED" : item.status
                }));
            });

            rows.push(...appointments);
            rows.sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));

            rows.forEach(item => {
                const row = body.insertRow();
                const a = item.appointment;

                p1Cell(row,p1Time(item.starts_at)+" – "+p1Time(item.ends_at));

                p1Cell(row,a
                    ? a.pets.map(p=>p.pet_name).join(", ")+" / "+(a.owner_name || "—")
                    : "—");

                p1Cell(row,a?.visit_reason || "—");

                const status = row.insertCell();
                const badge = document.createElement("span");
                badge.className = "daily-status";
                badge.dataset.status = item.status;
                badge.textContent = displayLabel(item.status);
                status.appendChild(badge);

                const action = row.insertCell();

                const slot = item.status === "AVAILABLE"
                    ? PawthyCalendar.minuteWindow({
                        start: Date.parse(item.starts_at),
                        end: Date.parse(item.ends_at)
                    }, 30, 10)
                    : null;

                if (a) {
                    p1Button(action,"View",()=>show(a));
                } else if (slot) {
                    p1Button(action,"Add",()=>{
                        open(null,{
                            date:p1Date(item.starts_at),
                            start:slot.start,
                            end:slot.end
                        }).catch(console.error);
                    });
                } else {
                    action.textContent = "—";
                }
            });

            if (!rows.length) {
                content.textContent = "No working hours or appointments for this day.";
            } else {
                wrapper.appendChild(daily);
                content.appendChild(wrapper);
            }

        } catch (err) {
            if (generation === scheduleGeneration) {
                content.textContent = err.message;
            }
        }
    }

    renderAppointmentMonth();

    async function loadPets(selectedIds = []) {
        const generation = ++petGeneration;
        petSelect.replaceChildren();
        petSelect.disabled = true;
        save.disabled = true;
        if (!ownerSelect.value) return;
        try {
            const rows = await p1All("/pet-owners/" + encodeURIComponent(ownerSelect.value) + "/pets", {include_archived:"true"});
            if (generation !== petGeneration) return;
            const activePets = rows.filter(
                p => p.clinical_status === "ACTIVE"
            );

            error.textContent = "";

            if (!activePets.length) {
                const empty = new Option(
                    "No registered active pets for this owner.", ""
                );
                empty.disabled = true;
                petSelect.add(empty);
                error.textContent =
                    "Select an owner with at least one active pet.";
                return;
            }

            activePets.forEach(p =>
                p1Option(petSelect,p.id,p.name,selectedIds.includes(p.id))
            );

            petSelect.disabled = false;
            save.disabled = false;
        } catch (err) { if (generation === petGeneration) error.textContent = err.message; }
    }
    function show(a) {
        selected = a;
        const values = {Id:a.id, Owner:a.owner_name || a.owner_id, Pets:a.pets.map(p=>p.pet_name).join(", "),
            Date:displayDate(a.starts_at), Start:p1Time(a.starts_at), End:p1Time(a.ends_at), Status:displayLabel(a.status),
            Reason:a.visit_reason, Notes:a.notes};
        Object.entries(values).forEach(([k,v])=>p1Field("appointmentDetail"+k).textContent=v || "—");
        p1Field("editAppointmentButton").disabled = a.status !== "CONFIRMED";
        p1Field("cancelRecordedAppointment").disabled = a.status !== "CONFIRMED";
        detail.showModal();
    }
    async function load() {
        renderAppointmentMonth();
        renderAppointmentSchedule();
        message.textContent = "Loading appointments…";
        table.replaceChildren();
        const filters = {};
        const fromDate = p1Field("appointmentFrom").value;
        const toDate = p1Field("appointmentTo").value;

        if (fromDate && toDate && fromDate > toDate) {
            message.textContent =
                "From date cannot be later than To date.";
            return;
        }

        if (filter.value) filters.status = filter.value;
        if (p1Field("appointmentFrom").value) filters.from = p1Stamp(p1Field("appointmentFrom").value,"00:00");
        if (p1Field("appointmentTo").value) {
            const next = new Date(p1Field("appointmentTo").value + "T00:00:00Z");
            next.setUTCDate(next.getUTCDate()+1);
            filters.to = p1Stamp(next.toISOString().slice(0,10),"00:00");
        }
        try {
            const rows = await p1All("/appointments",filters);
            rows.forEach(a=>{
                const row=table.insertRow();
                [a.owner_name || a.owner_id,a.pets.map(p=>p.pet_name).join(", "),displayDate(a.starts_at),p1Time(a.starts_at),p1Time(a.ends_at),displayLabel(a.status)].forEach(v=>p1Cell(row,v));
                p1Button(row.insertCell(),"Details",()=>show(a));
            });
            message.textContent = rows.length ? "" : "No appointments.";
        } catch (err) { message.textContent=err.message; }
    }
    async function open(a = null, slot = null) {
        editing=a;
        appointmentForm.reset();
        error.textContent="";
        endInput.setCustomValidity("");
        p1Field("appointmentModalTitle").textContent=a ? "Edit appointment" : "Create appointment";
        dateInput.value=a ? p1Date(a.starts_at) : (slot?.date || dayKey(appointmentDay));
        startInput.value=a ? p1Time(a.starts_at) : (slot?.start || "09:00");
        endInput.value=a ? p1Time(a.ends_at) : (slot?.end || "09:30");
        reason.value=a?.visit_reason || "";
        notes.value=a?.notes || "";
        ownerSelect.replaceChildren();
        p1Option(ownerSelect,"","Select pet owner");
        petSelect.replaceChildren();
        petSelect.disabled=true;
        ownerSelect.disabled=true;
        save.disabled=true;
        modal.showModal();
        try {
            const rows=await p1All("/pet-owners");
            rows.forEach(o=>p1Option(ownerSelect,o.id,displayOwner(o),o.id===a?.owner_id));
            ownerSelect.disabled=!!a;
            if(a) await loadPets(a.pets.map(p=>p.pet_id));
        } catch(err) { error.textContent=err.message; }
    }
    p1Field("createAppointmentButton").addEventListener("click",()=>open());
    p1Field("cancelAppointmentForm").addEventListener("click",()=>modal.close());
    p1Field("closeAppointmentDetails").addEventListener("click",()=>detail.close());
    ownerSelect.addEventListener("change",()=>loadPets());
    p1Field("editAppointmentButton").addEventListener("click",()=>{detail.close();open(selected);});
    p1Field("cancelRecordedAppointment").addEventListener("click",async()=>{
        if (!selected || !confirm("Cancel this appointment? History will be retained.")) return;
        const button=p1Field("cancelRecordedAppointment");
        button.disabled=true;
        try { await apiRequest("/appointments/"+selected.id,{method:"PATCH",body:JSON.stringify({status:"CANCELLED"})}); detail.close(); await load(); }
        catch(err){ message.textContent=err.message; detail.close(); }
        finally {button.disabled=false;}
    });
    filter.disabled=false;
    p1Field("filterAppointments").disabled=false;
    p1Field("filterAppointments").addEventListener("click",load);
    appointmentForm.addEventListener("submit",async event=>{
        event.preventDefault();
        const start=p1Stamp(dateInput.value,startInput.value), end=p1Stamp(dateInput.value,endInput.value);
        if (new Date(end)-new Date(start)<600000) {error.textContent="Minimum appointment duration is 10 minutes.";return;}
        const selectedPets=Array.from(petSelect.selectedOptions).map(o=>{
            const old=editing?.pets.find(p=>p.pet_id===o.value);
            return old ? {pet_id:old.pet_id,...(old.visit_type?{visit_type:old.visit_type}:{}),...(old.custom_visit_reason?{custom_visit_reason:old.custom_visit_reason}:{}),...(old.notes?{notes:old.notes}:{})} : {pet_id:o.value};
        });
        if (!selectedPets.length || !ownerSelect.value) {error.textContent="Select an owner and at least one pet.";return;}
        save.disabled=true;
        try {
            const body={starts_at:start,ends_at:end,pets:selectedPets,visit_reason:reason.value,notes:notes.value};
            if(!editing) body.owner_id=ownerSelect.value;
            await apiRequest("/appointments"+(editing?"/"+editing.id:""),{method:editing?"PATCH":"POST",body:JSON.stringify(body)});
            modal.close();await load();
        } catch(err){error.textContent=err.message;}
        finally{save.disabled=false;}
    });
    load();
    const selectedSlot = new URLSearchParams(window.location.search);
    const slotDate = selectedSlot.get("date") || "";
    const slotStart = selectedSlot.get("start") || "";
    const slotEnd = selectedSlot.get("end") || "";
    const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (/^\d{4}-\d{2}-\d{2}$/.test(slotDate) && clockPattern.test(slotStart)) {
        const date = new Date(slotDate + "T12:00:00");
        if (!Number.isNaN(date.getTime()) && dayKey(date) === slotDate) {
            appointmentDay = date;
            renderAppointmentMonth();
            renderAppointmentSchedule().catch(console.error);
            let end = slotEnd;
            if (!clockPattern.test(end)) {
                // Backwards-compatible with links created before exact slots.
                const [h,m] = slotStart.split(":").map(Number);
                const mins = Math.min(h*60+m+30, 23*60+59);
                end = String(Math.floor(mins/60)).padStart(2,"0") + ":" + String(mins%60).padStart(2,"0");
            }
            open(null, { date: slotDate, start: slotStart, end }).catch(console.error);
        }
    }
}
// Shared Veterinarian Navigation

if (document.body.classList.contains("vet-page")) {
    const navigation = document.querySelector(".sidebar-nav");

    if (navigation) {
        const pages = [
            ["Dashboard", "vet-dashboard.html"],
            ["Pet Owners", "vet-owners.html"],
            ["Clinic Reminders", "vet-reminders.html"],
            ["Appointments", "vet-appointments.html"],
            ["Clinic Availability", "vet-availability.html"]
        ];

        const currentPage =
            window.location.pathname.split("/").pop();

        const logoutButton =
            document.getElementById("signOutButton") ||
            document.getElementById("logoutButton");

        navigation.replaceChildren();

        pages.forEach(([label, url]) => {
            const link = document.createElement("a");

            link.href = url;
            link.textContent = label;

            const petPages = [
                "vet-pets.html",
                "vet-observations.html",
                "vet-clinical.html",
                "vet-vaccinations.html"
            ];

            const scopedReminder =
                currentPage === "vet-reminders.html" &&
                new URLSearchParams(window.location.search).has("petId");

            const activePage = petPages.includes(currentPage) || scopedReminder
                ? "vet-owners.html"
                : currentPage;

            if (activePage === url) {
                link.classList.add("active");
                link.setAttribute("aria-current", "page");
            }

            navigation.appendChild(link);
        });

        if (logoutButton) {
            navigation.appendChild(logoutButton);
        }
    }
}
// Dashboard Quick Actions

if (document.getElementById("dashboardSection")) {

    const quickActions = {
        "create-pet": "vet-owners.html",
        "create-record": "vet-owners.html",
        "create-vaccination": "vet-owners.html"
    };

    Object.entries(quickActions).forEach(([action, url]) => {

        const button = document.querySelector(
            `[data-page="${action}"]`
        );

        if (button) {
            button.disabled = false;

            button.addEventListener("click", () => {
                window.location.href = url;
            });
        }
    });
}

// Automatically Open Creation Forms

if (new URLSearchParams(window.location.search).get("create") === "1") {

    const creationButtons = [
        "createPetButton",
        "createClinicalButton"
    ];

    creationButtons.forEach(id => {

        const button = document.getElementById(id);

        if (button && !button.disabled) {
            button.click();
        }
    });
}
// Responsive Mobile Navigation

if (document.body.classList.contains("vet-page")) {

    const sidebar = document.querySelector(".sidebar");
    const nav = document.querySelector(".sidebar-nav");

    if (sidebar && nav) {

        nav.id = "vetNavigation";

        const menuButton = document.createElement("button");

        menuButton.type = "button";
        menuButton.className = "mobile-menu-toggle";
        menuButton.textContent = "☰ Menu";

        menuButton.setAttribute("aria-expanded", "false");
        menuButton.setAttribute("aria-controls", nav.id);

        sidebar.insertBefore(menuButton, nav);

        menuButton.addEventListener("click", () => {

            const isOpen = sidebar.classList.toggle("menu-open");

            menuButton.textContent = isOpen
                ? "✕ Close Menu"
                : "☰ Menu";

            menuButton.setAttribute(
                "aria-expanded",
                String(isOpen)
            );
        });
    }
}

// Edit Pet Profile and Clinical Profile Photo

const editPetForm = document.getElementById("editPetForm");

function openPetEditor(pet) {
    const field = id => document.getElementById(id);

    editPetForm.reset();

    field("editPetId").value = pet.id;
    field("editClinicalStatus").value = pet.clinical_status;
    field("editClinicalStatus").dataset.original = pet.clinical_status;
    const ownerField = field("editPetOwner");
    ownerField.value = "Loading owner...";

    apiRequest(`/pet-owners/${encodeURIComponent(pet.owner_id)}`)
        .then(owner => {
            if (field("editPetId").value !== pet.id) return;
            if (owner.id !== pet.owner_id) {
                ownerField.value = "Unable to verify owner";
                return;
            }
            ownerField.value = displayOwner(owner);
        })
        .catch(() => {
            if (field("editPetId").value === pet.id) {
                ownerField.value = "Unable to load owner";
            }
        });
    field("editPetName").value = pet.name;
    field("editPetSpecies").value = pet.species_code.toLowerCase();

    field("editPetSpecies").dispatchEvent(new Event("change"));

    field("editOtherSpecies").value = pet.other_species_name || "";
    field("editPetBreed").value = pet.breed || "";
    field("editPetSex").value = pet.sex.toLowerCase();
    field("editPetLifeStage").value = pet.life_stage;
    field("editPetBirthDate").value = pet.date_of_birth;
    field("editBirthDateType").value = pet.birth_date_accuracy.toLowerCase();

    field("editMicrochipStatus").value = pet.microchip_status.toLowerCase();

    field("editMicrochipStatus").dispatchEvent(new Event("change"));

    field("editMicrochipNumber").value = pet.microchip_number || "";
    field("editPetError").textContent = "";
    field("updatePetButton").disabled = false;

    field("editPetModal").showModal();
}

if (editPetForm) {
    const field = id => document.getElementById(id);

    const species = field("editPetSpecies");
    const lifeStage = field("editPetLifeStage");
    const microchip = field("editMicrochipStatus");
    const birthDate = field("editPetBirthDate");

    const now = new Date();

    birthDate.max = new Date(
        now.getTime() - now.getTimezoneOffset() * 60000
    ).toISOString().split("T")[0];

    const stages = {
        cat: ["Kitten", "Young Adult", "Mature Adult", "Senior"],
        dog: ["Puppy", "Young Adult", "Mature Adult", "Senior"],
        other: ["Juvenile", "Young Adult", "Adult", "Senior"]
    };

    if (!Array.from(field("editPetSex").options)
        .some(option => option.value === "unknown")) {
        field("editPetSex").add(new Option("Unknown", "unknown"));
    }

    species.addEventListener("change", () => {
        const isOther = species.value === "other";

        field("editOtherSpeciesGroup").hidden = !isOther;
        field("editOtherSpecies").required = isOther;

        if (!isOther) {
            field("editOtherSpecies").value = "";
        }

        lifeStage.replaceChildren(
            new Option("Select life stage", "")
        );

        (stages[species.value] || []).forEach(stage => {
            lifeStage.add(new Option(
                stage,
                stage.toUpperCase().replaceAll(" ", "_")
            ));
        });
    });

    microchip.addEventListener("change", () => {
        const hasChip = microchip.value === "yes";

        field("editMicrochipNumberGroup").hidden = !hasChip;
        field("editMicrochipNumber").required = hasChip;

        if (!hasChip) {
            field("editMicrochipNumber").value = "";
        }
    });

    field("cancelEditPetButton").addEventListener("click", () => {
        field("editPetModal").close();
    });

    editPetForm.addEventListener("submit", async event => {
        event.preventDefault();

        const error = field("editPetError");
        const button = field("updatePetButton");

        error.textContent = "";
        button.disabled = true;

        const payload = {
            name: field("editPetName").value.trim(),
            species_code: species.value.toUpperCase(),
            breed: field("editPetBreed").value.trim(),
            sex: field("editPetSex").value.toUpperCase(),
            life_stage: lifeStage.value,
            date_of_birth: birthDate.value,
            birth_date_accuracy: field("editBirthDateType").value.toUpperCase(),
            microchip_status: microchip.value.toUpperCase()
        };

        const clinicalStatus = field("editClinicalStatus");

        if (clinicalStatus.value !== clinicalStatus.dataset.original) {
            const confirmed = window.confirm(
                "Change clinical status to " +
                displayLabel(clinicalStatus.value) +
                "? Existing health records will be retained."
            );

            if (!confirmed) {
                button.disabled = false;
                return;
            }

            payload.clinical_status = clinicalStatus.value;
        }

        if (payload.species_code === "OTHER") {
            payload.other_species_name = field("editOtherSpecies").value.trim();
        }

        if (payload.microchip_status === "YES") {
            payload.microchip_number = field("editMicrochipNumber").value.trim();
        }

        try {
            await apiRequest(
                `/pets/${encodeURIComponent(field("editPetId").value)}`,
                {
                    method: "PATCH",
                    body: JSON.stringify(payload)
                }
            );

            field("editPetModal").close();

            alert("Pet profile updated successfully.");

            window.location.reload();

        } catch (err) {
            error.textContent = err.message;
        } finally {
            button.disabled = false;
        }
    });
}


// Clinical Profile Photo Integration

const petPhotoForm = document.getElementById("petPhotoForm");

function clinicalPhotoPath(petId) {
    return `/pets/${encodeURIComponent(petId)}/clinical-photo`;
}

function mountClinicalPhoto(card, pet, editable = false) {
    const section = document.createElement("div");
    section.className = "clinical-profile-photo";

    const frame = document.createElement("div");
    frame.className = "clinical-photo-frame";

    const placeholder = document.createElement("span");
    placeholder.textContent = "🐾";
    placeholder.setAttribute("aria-label", "No clinical profile photo");

    const image = document.createElement("img");
    image.alt = `${pet.name} clinical profile photo`;
    image.hidden = true;

    frame.append(placeholder, image);
    section.appendChild(frame);

    const status = document.createElement("p");
    status.className = "clinical-photo-status";
    status.setAttribute("role", "status");

    let objectUrl = null;
    const token = sessionStorage.getItem("pawthy_token");

    if (pet.clinical_photo_url) {
        apiRequest(clinicalPhotoPath(pet.id), {
            responseType: "blob"
        }).then(blob => {
            if (sessionStorage.getItem("pawthy_token") !== token ||
                !section.isConnected) return;

            objectUrl = URL.createObjectURL(blob);
            image.src = objectUrl;
            image.hidden = false;
            placeholder.hidden = true;
        }).catch(() => {
            status.textContent = "Unable to load profile photo.";
        });
    }

    image.addEventListener("error", () => {
        image.hidden = true;
        placeholder.hidden = false;
        status.textContent = "Unable to display profile photo.";
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = null;
    });

    window.addEventListener("pagehide", event => {
        if (!event.persisted && objectUrl) {
            URL.revokeObjectURL(objectUrl);
        }
    });

    if (editable && petPhotoForm) {
        const actions = document.createElement("div");
        actions.className = "clinical-photo-actions";

        const upload = document.createElement("button");
        upload.type = "button";
        upload.textContent = pet.clinical_photo_url
            ? "Change Photo" : "Upload Photo";

        upload.addEventListener("click", () => {
            document.getElementById("photoPetId").value = pet.id;
            document.getElementById("savePetPhotoButton").textContent =
                pet.clinical_photo_url ? "Replace Photo" : "Upload Photo";
            document.getElementById("petPhotoModal").showModal();
        });

        actions.appendChild(upload);

        if (pet.clinical_photo_url) {
            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Remove Photo";
            remove.className = "clinical-photo-remove";

            remove.addEventListener("click", async () => {
                if (!confirm("Remove this clinical profile photo?")) return;

                remove.disabled = true;
                upload.disabled = true;
                status.textContent = "";

                try {
                    await apiRequest(clinicalPhotoPath(pet.id), {
                        method: "DELETE"
                    });
                    location.reload();
                } catch (error) {
                    status.textContent = error.message;
                    remove.disabled = false;
                    upload.disabled = false;
                }
            });

            actions.appendChild(remove);
        }

        section.appendChild(actions);
    }

    section.appendChild(status);
    card.appendChild(section);
}

if (petPhotoForm) {
    const modal = document.getElementById("petPhotoModal");
    const input = document.getElementById("petPhotoInput");
    const preview = document.getElementById("petPhotoPreview");
    const placeholder = document.getElementById("petPhotoPlaceholder");
    const error = document.getElementById("petPhotoError");
    const save = document.getElementById("savePetPhotoButton");
    const cancel = document.getElementById("cancelPetPhotoButton");

    let previewUrl = null;
    let busy = false;

    function clearPreview() {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = null;
        preview.removeAttribute("src");
        preview.hidden = true;
        placeholder.hidden = false;
        save.disabled = true;
    }

    input.addEventListener("change", () => {
        clearPreview();
        error.textContent = "";

        const file = input.files[0];
        if (!file) return;

        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
            error.textContent = "Select a JPG, PNG or WebP image.";
            input.value = "";
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            error.textContent = "Maximum upload size is 5 MiB.";
            input.value = "";
            return;
        }

        previewUrl = URL.createObjectURL(file);
        preview.src = previewUrl;
        preview.hidden = false;
        placeholder.hidden = true;
    });

    preview.addEventListener("load", () => {
        if (!previewUrl || busy) return;

        if (preview.naturalWidth * preview.naturalHeight > 16000000) {
            clearPreview();
            input.value = "";
            error.textContent = "Maximum image resolution is 16 MP.";
            return;
        }

        save.disabled = false;
    });

    preview.addEventListener("error", () => {
        if (!previewUrl) return;
        clearPreview();
        input.value = "";
        error.textContent = "The selected image could not be opened.";
    });

    cancel.addEventListener("click", () => {
        if (!busy) modal.close();
    });

    modal.addEventListener("cancel", event => {
        if (busy) event.preventDefault();
    });

    modal.addEventListener("close", () => {
        clearPreview();
        petPhotoForm.reset();
        error.textContent = "";
    });

    petPhotoForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (busy || save.disabled || !input.files[0]) return;

        const petId = document.getElementById("photoPetId").value;
        const contextId = new URLSearchParams(location.search).get("petId");

        if (!petId || petId !== contextId) {
            error.textContent = "Invalid pet selection.";
            return;
        }

        const data = new FormData();
        data.append("image", input.files[0]);

        busy = true;
        save.disabled = true;
        cancel.disabled = true;
        input.disabled = true;
        error.textContent = "";

        try {
            await apiRequest(clinicalPhotoPath(petId), {
                method: "PUT",
                body: data
            });

            modal.close();
            location.reload();
        } catch (err) {
            error.textContent = err.message;
        } finally {
            busy = false;
            cancel.disabled = false;
            input.disabled = false;
            save.disabled = !input.files[0];
        }
    });
}

// Edit Clinical Record

const editClinicalForm = document.getElementById("editClinicalForm");

if (editClinicalForm) {
    const field = id => document.getElementById(id);
    const modal = field("editClinicalModal");
    const error = field("editClinicalError");
    const save = field("saveEditClinicalButton");
    const button = field("editClinicalButton");

    const fields = {
        editVisitDate: "visit_date",
        editVisitType: "visit_type",
        editClinicalReason: "reason_for_visit",
        editClinicalFindings: "clinical_findings",
        editClinicalDiagnosis: "diagnosis",
        editClinicalTreatment: "treatment",
        editClinicalMedication: "prescribed_medication",
        editClinicalNotes: "additional_clinical_notes"
    };

    let selectedRecord = null;

    button.addEventListener("click", () => {
        selectedRecord = button.selectedRecord;
        if (!selectedRecord) return;

        editClinicalForm.reset();
        error.textContent = "";

        field("editClinicalRecordId").value = selectedRecord.id;
        field("editClinicalPet").value = selectedRecord.petName;

        Object.entries(fields).forEach(([id, key]) => {
            field(id).value = selectedRecord[key] ?? "";
        });

        const now = new Date();
        field("editVisitDate").max = new Date(
            now.getTime() - now.getTimezoneOffset() * 60000
        ).toISOString().split("T")[0];

        save.disabled = false;
        field("clinicalDetailsModal").close();
        modal.showModal();
    });

    field("cancelEditClinicalButton").addEventListener("click", () => {
        modal.close();
    });

    editClinicalForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (!selectedRecord) return;

        error.textContent = "";
        save.disabled = true;

        const payload = {};

        Object.entries(fields).forEach(([id, key]) => {
            payload[key] = field(id).value;
        });

        try {
            await apiRequest(
                `/pets/${encodeURIComponent(selectedRecord.pet_id)}/medical-records/${encodeURIComponent(selectedRecord.id)}`,
                {
                    method: "PATCH",
                    body: JSON.stringify(payload)
                }
            );

            modal.close();
            alert("Clinical record updated successfully.");
            window.location.reload();

        } catch (err) {
            error.textContent = err.message;
        } finally {
            save.disabled = false;
        }
    });
}

// Weekly Working Hours and Clinic Contact

const workingHoursForm = document.getElementById("workingHoursForm");

if (workingHoursForm) {

    const modal = document.getElementById("workingHoursModal");
    const error = document.getElementById("workingHoursError");

    const days = [
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
        "sunday"
    ];

    function validateWorkingHours() {

        let valid = true;

        days.forEach(day => {

            const open = document.getElementById(day + "Open");
            const start = document.getElementById(day + "Start");
            const end = document.getElementById(day + "End");

            end.setCustomValidity("");

            if (open.checked && start.value && end.value) {

                if (end.value <= start.value) {

                    end.setCustomValidity(
                        "Closing time must be after opening time."
                    );

                    valid = false;

                }

            }

        });

        error.textContent = valid
            ? ""
            : "Closing time must be after opening time.";

        return valid;

    }

    days.forEach(day => {

        const open = document.getElementById(day + "Open");
        const start = document.getElementById(day + "Start");
        const end = document.getElementById(day + "End");

        function updateDay() {

            start.disabled = !open.checked;
            end.disabled = !open.checked;

            start.required = open.checked;
            end.required = open.checked;

            if (open.checked) {

                if (!start.value) start.value = "09:00";
                if (!end.value) end.value = "18:00";

            }

            validateWorkingHours();

        }

        open.addEventListener("change", updateDay);
        start.addEventListener("change", validateWorkingHours);
        end.addEventListener("change", validateWorkingHours);

        updateDay();

    });

    let weeklyPeriods = [];
    let weeklyReady = false;
    const weeklySave = p1Field("saveWorkingHoursButton");
    const summary = p1Field("workingHoursSummary");

    async function loadWeekly() {
        weeklyReady = false;
        weeklySave.disabled = true;

        days.forEach(day => {
            p1Field(day+"Open").disabled = true;
            p1Field(day+"Start").disabled = true;
            p1Field(day+"End").disabled = true;
        });

        try {
            const data = await apiRequest("/veterinarian/schedule");
            weeklyPeriods = data.periods;

            if (new Set(weeklyPeriods.map(p=>p.day_of_week)).size !== weeklyPeriods.length) {
                summary.textContent = "Multiple working periods exist. Editing is disabled to preserve your schedule.";
                return;
            }

            days.forEach((day,index) => {
                const period = weeklyPeriods.find(p=>p.day_of_week===index+1);
                const open = p1Field(day+"Open");
                open.disabled = false;
                open.checked = !!period;
                p1Field(day+"Start").value = period?.start_time || "";
                p1Field(day+"End").value = period?.end_time || "";
                open.dispatchEvent(new Event("change"));
            });

            weeklyReady = true;
            weeklySave.disabled = false;
            summary.textContent = "Select your working days and opening hours.";
        } catch(err) {
            summary.textContent = "Unable to load working hours: " + err.message;
        }
    }

    loadWeekly().catch(console.error);

    p1Field("cancelWorkingHoursButton").addEventListener("click", () => {
        error.textContent = "";
        loadWeekly().catch(console.error);
    });

    workingHoursForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (!weeklyReady || weeklySave.disabled ||
            !validateWorkingHours() ||
            !workingHoursForm.reportValidity()) return;

        weeklySave.disabled = true;

        try {
            const periods = days.flatMap((day,index) =>
                p1Field(day+"Open").checked ? [{
                    day_of_week:index+1,
                    start_time:p1Field(day+"Start").value,
                    end_time:p1Field(day+"End").value
                }] : []
            );

            await apiRequest("/veterinarian/schedule", {
                method:"PUT",
                body:JSON.stringify({
                    timezone:"Europe/Istanbul",
                    periods
                })
            });

            await loadWeekly();

            if (weeklyReady) {
                summary.textContent = "Working hours saved successfully.";
            }

            window.dispatchEvent(new Event("pawthy-schedule-updated"));
        } catch(err) {
            error.textContent = err.message;
        } finally {
            weeklySave.disabled = !weeklyReady;
        }
    });

}


// Clinic Contact Number


const clinicContactForm = document.getElementById("clinicContactForm");

if (clinicContactForm) {
    const field = id => document.getElementById(id);
    const modal = field("clinicContactModal");
    const phone = field("clinicPhoneInput");
    const error = field("clinicContactError");
    const save = field("saveClinicContactButton");
    const display = field("clinicPhoneDisplay");
    const edit = field("editClinicContactButton");

    let contact = {};
    let saving = false;

    function validateClinicPhone() {
        const normalized = phone.value.replace(/[\s()-]/g, "");
        const valid = /^\+?\d{7,15}$/.test(normalized);

        phone.setCustomValidity(
            valid || !phone.value
                ? ""
                : "Enter a valid phone number."
        );

        error.textContent = valid || !phone.value
            ? ""
            : "Please enter a valid phone number.";

        save.disabled = !valid || saving;
        return valid;
    }

    async function loadContact() {
        edit.disabled = true;

        try {
            contact = await apiRequest("/clinic/contact");
            display.textContent = contact.phone_number || "—";
            edit.disabled = false;
        } catch (err) {
            display.textContent = "Unable to load clinic contact.";
        }
    }

    edit.addEventListener("click", () => {
        phone.value = contact.phone_number || "";
        error.textContent = "";
        validateClinicPhone();
        modal.showModal();
    });

    phone.addEventListener("input", validateClinicPhone);

    field("cancelClinicContactButton")
        .addEventListener("click", () => modal.close());

    clinicContactForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (saving || !validateClinicPhone()) return;

        saving = true;
        save.disabled = true;

        try {
            contact = await apiRequest("/clinic/contact", {
                method: "PATCH",
                body: JSON.stringify({
                    phone_number: phone.value.trim(),
                    display_message: contact.display_message || ""
                })
            });

            display.textContent = contact.phone_number;
            modal.close();
            window.dispatchEvent(new Event("pawthy-schedule-updated"));
            alert("Clinic contact updated successfully.");
        } catch (err) {
            error.textContent = err.message;
        } finally {
            saving = false;
            save.disabled = false;
        }
    });

    loadContact();
}

// Shared Pawthy theme


if (document.body.classList.contains("vet-page")) {
    const logoutButton = document.querySelector("#logoutButton, #signOutButton");

    if (logoutButton) {
        const themeButton = document.createElement("button");
        themeButton.id = "theme-toggle";
        themeButton.type = "button";
        themeButton.className = "vet-theme-toggle";
        themeButton.setAttribute("aria-label", "Switch color theme");

        const profile = document.querySelector(".user-profile");
        const header = document.querySelector(".page-header");

        const headerActions = document.createElement("div");
        headerActions.className = "vet-header-actions";
        headerActions.appendChild(themeButton);

        if (!location.pathname.endsWith("vet-dashboard.html")) {
            const dashboardLink = document.createElement("a");
            dashboardLink.href = "vet-dashboard.html";
            dashboardLink.className = "vet-dashboard-link";
            dashboardLink.textContent = "← Dashboard";
            headerActions.appendChild(dashboardLink);
        }

        if (profile) {
            profile.prepend(headerActions);
        } else if (header) {
            header.before(headerActions);
        } else {
            const main = document.querySelector("main");
            if (main) main.prepend(headerActions);
            else document.body.prepend(headerActions);
        }

        function updateThemeLabel() {
            const dark = document.documentElement.dataset.theme === "dark";
            const label = dark ? "Switch to light mode" : "Switch to dark mode";
            themeButton.title = label;
            themeButton.setAttribute("aria-label", label);
        }

        new MutationObserver(updateThemeLabel).observe(
            document.documentElement,
            { attributes: true, attributeFilter: ["data-theme"] }
        );

        updateThemeLabel();

        const themeToken = sessionStorage.getItem("pawthy_token");

        function sameThemeSession() {
            return Boolean(themeToken) &&
                sessionStorage.getItem("pawthy_token") === themeToken;
        }

        function applyAccountTheme(value) {
            if (!["LIGHT", "DARK"].includes(value)) {
                throw new Error("Invalid account theme.");
            }

            const theme = value.toLowerCase();
            document.documentElement.dataset.theme = theme;
            if (sameThemeSession()) {
                try {
                    sessionStorage.setItem(
                        "pawthy_vet_theme_cache",
                        JSON.stringify({ token: themeToken, theme: value })
                    );
                } catch {}
            }

            themeButton.textContent =
                theme === "dark" ? "☀️ Light" : "🌙 Dark";
            updateThemeLabel();
        }

        async function loadAccountTheme() {
            themeButton.disabled = true;

            try {
                const preference = await apiRequest("/me/theme");

                if (!sameThemeSession()) return;

                applyAccountTheme(preference.theme);
            } catch {
                if (sameThemeSession()) {
                    alert("Unable to load your saved theme. The current theme will be used.");
                }
            } finally {
                if (sameThemeSession()) {
                    themeButton.disabled = false;
                }
            }
        }

        themeButton.textContent =
            document.documentElement.dataset.theme === "dark"
                ? "☀️ Light" : "🌙 Dark";
        updateThemeLabel();

        themeButton.addEventListener("click", async () => {
            if (!sameThemeSession() || themeButton.disabled) return;

            const next = document.documentElement.dataset.theme === "dark"
                ? "LIGHT" : "DARK";

            themeButton.disabled = true;

            try {
                const preference = await apiRequest("/me/theme", {
                    method: "PATCH",
                    body: JSON.stringify({ theme: next })
                });

                if (!sameThemeSession()) return;

                applyAccountTheme(preference.theme);
            } catch {
                if (sameThemeSession()) {
                    alert("Unable to save your theme. Please try again.");
                }
            } finally {
                if (sameThemeSession()) {
                    themeButton.disabled = false;
                }
            }
        });

        loadAccountTheme();
    }
}
/* PET PROFILE LIST */

const petsTable = document.getElementById("petsTableBody");

if (petsTable) {
    const petsMessage = document.getElementById("petsMessage");
    const petSearch = document.getElementById("petSearch");

    const ownerId = new URLSearchParams(
        window.location.search
    ).get("ownerId");

    let allPets = [];

    function renderPets() {
        petsTable.replaceChildren();

        const query = petSearch.value.trim().toLowerCase();

        const filtered = allPets.filter(pet =>
            [pet.id, pet.name, pet.species_code,
             pet.breed, pet.owner_id,
             displayLabel(pet.clinical_status),
             pet.archived_by_owner ? "Archived by Owner" : "Not Archived"]
                .some(value =>
                    String(value || "").toLowerCase().includes(query)
                )
        );

        filtered.forEach(pet => {
            const row = document.createElement("tr");

            const values = [
                pet.name + (pet.clinical_status !== "ACTIVE"
                    ? " — " + displayLabel(pet.clinical_status) : "")
                    + (pet.archived_by_owner ? " — Archived by Owner" : ""),
                pet.species_code === "OTHER"
                    ? (pet.other_species_name || "Other")
                    : displayLabel(pet.species_code),
                pet.breed || "—",
                displayLabel(pet.sex)
            ];

            values.forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

            const actions = document.createElement("td");
            const editButton = document.createElement("button");

            editButton.textContent = "Edit";
            editButton.addEventListener("click", () => {
    openPetEditor(pet);
});

            const viewButton = document.createElement("button");
            viewButton.type = "button";
            viewButton.textContent = "View Pet";

            viewButton.onclick = () => {
                const params = new URLSearchParams({
                    ownerId: pet.owner_id,
                    petId: pet.id
                });

                window.location.href =
                    `vet-pets.html?${params.toString()}`;
            };

            actions.appendChild(viewButton);
            actions.appendChild(editButton);
            row.appendChild(actions);
            petsTable.appendChild(row);
        });

        petsMessage.textContent = filtered.length
            ? `${filtered.length} pet(s) displayed.`
            : "No pets found.";
    }

    async function loadPets() {
        petsMessage.textContent = "Loading pets...";
        petSearch.disabled = true;

        const petId = new URLSearchParams(
            window.location.search
        ).get("petId");

        const registerButton =
            document.getElementById("createPetButton");

        if (ownerId !== null || petId !== null) {
            registerButton.disabled = true;
        }

        try {
            if (petId !== null) {
                if (!ownerId?.trim() || !petId.trim()) {
                    throw new Error("Invalid owner or pet ID.");
                }

                const owner = await apiRequest(
                    `/pet-owners/${encodeURIComponent(ownerId)}`
                );

                const pet = await apiRequest(
                    `/pets/${encodeURIComponent(petId)}`
                );

                if (owner.id !== ownerId ||
                    pet.id !== petId ||
                    pet.owner_id !== ownerId) {
                    throw new Error(
                        "This pet does not belong to the selected owner."
                    );
                }

                const header =
                    document.querySelector(".page-header");

                header.querySelector("h1").textContent =
                    "Pet Profile";

                header.querySelector("p").textContent =
                    "Manage pet details and health records.";

                const back = document.createElement("a");
                back.href = `vet-pets.html?${new URLSearchParams({ownerId})}`;
                back.textContent = "← Back to Owner";
                back.hidden = true;

                header.querySelector("div").prepend(back);

                registerButton.hidden = true;
                petSearch.hidden = true;

                const navigation = document.createElement("div");
                navigation.className = "pet-context-navigation";

                const pages = [
                    ["Health Observations", "vet-observations.html"],
                    ["Clinical Records", "vet-clinical.html"],
                    ["Vaccinations", "vet-vaccinations.html"],
                    ["Reminders", "vet-reminders.html"]
                ];

                pages.forEach(([label, page]) => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.textContent = label;

                    button.onclick = () => {
                        const params = new URLSearchParams({
                            ownerId,
                            petId
                        });

                        window.location.href =
                            `${page}?${params.toString()}`;
                    };

                    navigation.appendChild(button);
                });

                const layout = document.createElement("section");
                layout.className = "pet-overview-layout pet-profile-overview";

                const overview = document.createElement("div");
                overview.className = "pet-overview-active";
                overview.textContent = "Overview";
                overview.setAttribute("aria-current", "page");
                navigation.prepend(overview);

                const card = document.createElement("article");
                card.className = "pet-overview-card";

                const heading = document.createElement("h2");
                heading.textContent = pet.name;
                mountClinicalPhoto(card, pet, true);
                card.appendChild(heading);

                const subtitle = document.createElement("p");
                subtitle.className = "pet-overview-subtitle";
                subtitle.textContent = "Pet Profile";
                card.appendChild(subtitle);

                const details = document.createElement("dl");
                details.className = "pet-overview-details";

                const fields = [
                    ["Pet Owner", owner.full_name],
                    ["Clinical Status", displayLabel(pet.clinical_status)],
                    ["Owner Archive", pet.archived_by_owner
                        ? "Archived by Owner" : "Not Archived"],
                    ["Species", pet.species_code === "OTHER"
                        ? (pet.other_species_name || "Other")
                        : displayLabel(pet.species_code)],
                    ["Breed", pet.breed],
                    ["Sex", displayLabel(pet.sex)],
                    ["Life Stage", displayLabel(pet.life_stage)],
                    ["Birth Date", displayDate(pet.date_of_birth)],
                    ["Birth Date Type", displayLabel(pet.birth_date_accuracy)],
                    ["Microchipped", displayLabel(pet.microchip_status)]
                ];

                fields.forEach(([label, value]) => {
                    const item = document.createElement("div");
                    const term = document.createElement("dt");
                    const description = document.createElement("dd");

                    term.textContent = label;
                    description.textContent = value || "—";

                    item.append(term, description);
                    details.appendChild(item);
                });



                const edit = document.createElement("button");
                edit.type = "button";
                edit.className = "pet-overview-edit";
                edit.textContent = "Edit Profile";
                edit.addEventListener("click", () => openPetEditor(pet));

                card.appendChild(edit);
                card.appendChild(navigation);

                const content = document.createElement("article");
                content.className = "pet-workspace-content";

                const title = document.createElement("h2");
                title.textContent = "Overview";



                content.append(title, details);
                layout.append(card, content);

                header.after(layout);

                allPets = [pet];
                renderPets();

                petsTable.closest(".owners-panel").hidden = true;
                finishWorkspaceLoading();

                const editParams = new URLSearchParams(window.location.search);

                if (editParams.get("edit") === "1") {
                    editParams.delete("edit");
                    window.history.replaceState(
                        window.history.state,
                        "",
                        window.location.pathname + "?" + editParams.toString()
                    );
                    openPetEditor(pet);
                }

                return;
            }

            if (ownerId !== null) {
                if (!ownerId.trim()) {
                    throw new Error("Invalid owner ID.");
                }

                const owner = await apiRequest(
                    `/pet-owners/${encodeURIComponent(ownerId)}`
                );

                if (owner.id !== ownerId) {
                    throw new Error("Invalid owner account.");
                }

                const header = document.querySelector(".page-header");

                header.querySelector("h1").textContent =
                    owner.full_name;

                header.querySelector("p").textContent =
                    "Associated Pets";

                const details = document.createElement("p");
                details.textContent =
                    `Owner ID: ${owner.id} | Phone: ${owner.phone_number} | Email: ${owner.email || "—"}`;

                header.querySelector("div").appendChild(details);

                const back = document.createElement("a");
                back.href = "vet-owners.html";
                back.className = "pet-workspace-back";
                back.textContent = "← Back to Pet Owners";
                header.querySelector("div").prepend(back);
            }

            let cursor = null;
            const pets = [];

            do {
                const params = new URLSearchParams({
                    limit: "100"
                });

                if (cursor) {
                    params.set("cursor", cursor);
                }

                const data = await apiRequest(
                    ownerId
                        ? `/pet-owners/${encodeURIComponent(ownerId)}/pets?${params.toString()}`
                        : `/pets?${params.toString()}`
                );

                pets.push(...data.items);
                cursor = data.next_cursor;

            } while (cursor);

            allPets = pets;
            registerButton.disabled = false;
            petSearch.disabled = false;
            renderPets();
            finishWorkspaceLoading();

        } catch (error) {
            petsMessage.textContent = error.message;
            finishWorkspaceLoading(error);
        }
    }

    petSearch.addEventListener("input", renderPets);

    loadPets();
}
/* QUICK BIRTH DATE SELECTION */

function setupBirthDateSelectors(inputId, containerId) {
    const input = document.getElementById(inputId);
    const container = document.getElementById(containerId);

    if (!input || !container) return;

    const year = document.createElement("select");
    const month = document.createElement("select");
    const day = document.createElement("select");

    year.setAttribute("aria-label", "Birth year");
    month.setAttribute("aria-label", "Birth month");
    day.setAttribute("aria-label", "Birth day");

    year.add(new Option("Year", ""));
    month.add(new Option("Month", ""));
    day.add(new Option("Day", ""));

    const currentYear = new Date().getFullYear();

    for (let y = currentYear; y >= currentYear - 100; y--) {
        year.add(new Option(y, y));
    }

    for (let m = 1; m <= 12; m++) {
        month.add(new Option(
            new Date(2000, m - 1, 1)
                .toLocaleString("en", { month: "long" }),
            m
        ));
    }

    function updateDays() {
        const previous = day.value;

        day.replaceChildren(new Option("Day", ""));

        if (!year.value || !month.value) return;

        const count = new Date(
            Number(year.value),
            Number(month.value),
            0
        ).getDate();

        for (let d = 1; d <= count; d++) {
            day.add(new Option(d, d));
        }

        day.value = previous;
    }

    function updateDate() {
        if (!year.value || !month.value || !day.value) {
            input.value = "";
            return;
        }

        input.value =
            `${year.value}-${month.value.padStart(2, "0")}-${day.value.padStart(2, "0")}`;
    }

    function syncSelectors() {
        const parts = input.value.split("-");

        year.value = parts[0] || "";
        month.value = parts[1] ? Number(parts[1]) : "";

        updateDays();

        day.value = parts[2] ? Number(parts[2]) : "";
    }

    year.addEventListener("change", () => {
        updateDays();
        updateDate();
    });

    month.addEventListener("change", () => {
        updateDays();
        updateDate();
    });

    day.addEventListener("change", updateDate);
    input.addEventListener("change", syncSelectors);

    const modal = input.closest("dialog");

    if (modal) {
        new MutationObserver(syncSelectors).observe(modal, {
            attributes: true,
            attributeFilter: ["open"]
        });
    }

    container.style.display = "grid";
    container.style.gridTemplateColumns = "repeat(3, minmax(0, 1fr))";
    container.style.gap = "8px";

    container.append(year, month, day);
}




/* HEALTH OBSERVATIONS API */

const observationsTable = document.getElementById("observationsTableBody");

if (observationsTable) {
    const field = id => document.getElementById(id);

    const petSelect = field("observationPet");
    const fromDate = field("observationFrom");
    const toDate = field("observationTo");
    const filterButton = field("filterObservations");
    const message = field("observationsMessage");

    let pets = [];
    let requestId = 0;

    async function fetchAll(path, filters = {}) {
        const items = [];
        let cursor = null;

        do {
            const params = new URLSearchParams({
                limit: "100",
                ...filters
            });

            if (cursor) params.set("cursor", cursor);

            const data = await apiRequest(
                `${path}?${params.toString()}`
            );

            items.push(...data.items);
            cursor = data.next_cursor;

        } while (cursor);

        return items;
    }

    function formatDate(value) {
        return displayDateTime(value);
    }

    function formatSymptoms(observation) {
        if (observation.normal_no_concerns) {
            return "Normal / No Concerns";
        }

        return (observation.observations || [])
            .map(item => {
                const name = displayLabel(item.symptom_code);

                return item.custom_description
                    ? `${name}: ${item.custom_description}`
                    : name;
            }).join(", ") || "—";
    }

    function showDetails(observation, pet) {
        field("detailPetName").textContent = pet.name;
        field("detailOwnerId").textContent = pet.owner_id;

        field("detailObservationDate").textContent =
            formatDate(observation.observed_at);

        field("detailCreatedAt").textContent =
            formatDate(observation.created_at);

        field("detailSymptoms").textContent =
            formatSymptoms(observation);

        field("detailNotes").textContent =
            observation.notes || "—";

        field("observationDetailsModal").showModal();
    }


    const analytics = document.getElementById("observationAnalytics");
    const frequencyChart = document.getElementById("symptomFrequencyChart");
    const timelineChart = document.getElementById("symptomTimelineChart");
    const symptomSelect = document.getElementById("analyticsSymptom");

    const chartColors = [
        "#729D79", "#D6A56D", "#779CB9",
        "#B78DA7", "#D18479", "#83B7AD",
        "#A59AC9", "#B4B66C"
    ];

    let statistics = null;

    function renderFrequency() {
        frequencyChart.replaceChildren();

        const items = statistics.symptom_frequency;
        const total = items.reduce((sum, item) => sum + item.count, 0);

        if (!total) {
            frequencyChart.textContent = "No reported symptoms in this period.";
            return;
        }

        let offset = 0;
        const segments = items.map((item, index) => {
            const start = offset;
            offset += item.count / total * 100;
            return `${chartColors[index % chartColors.length]} ${start}% ${offset}%`;
        });

        const donut = document.createElement("div");
        donut.className = "symptom-donut";
        donut.style.background = `conic-gradient(${segments.join(",")})`;

        const center = document.createElement("div");
        center.className = "symptom-donut-center";
        center.textContent = `${total} symptom-days`;
        donut.appendChild(center);

        const legend = document.createElement("div");
        legend.className = "analytics-legend";

        items.forEach((item, index) => {
            const line = document.createElement("div");
            const dot = document.createElement("span");
            dot.className = "analytics-dot";
            dot.style.background = chartColors[index % chartColors.length];

            const label = document.createElement("span");
            label.textContent = `${item.display_name}: ${item.count}`;

            line.append(dot, label);
            legend.appendChild(line);
        });

        frequencyChart.append(donut, legend);
    }

    function renderTimeline() {
        timelineChart.replaceChildren();
        if (!statistics) return;

        const selected = symptomSelect.value;
        const weeks = new Map();

        statistics.symptom_timeline.forEach(item => {
            if (selected && item.symptom_code !== selected) return;

            const date = new Date(item.date + "T12:00:00Z");
            date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
            const week = date.toISOString().slice(0, 10);

            weeks.set(week, (weeks.get(week) || 0) + item.reported_count);
        });

        if (!weeks.size) {
            timelineChart.textContent = "No reported symptoms for this selection.";
            return;
        }

        const maximum = Math.max(...weeks.values(), 1);
        const bars = document.createElement("div");
        bars.className = "analytics-bars";

        [...weeks.entries()].sort(([a], [b]) => String(a).localeCompare(String(b))).forEach(([week, count]) => {
            const column = document.createElement("div");
            column.className = "analytics-column";

            const value = document.createElement("span");
            value.textContent = count;

            const bar = document.createElement("div");
            bar.className = "analytics-bar";
            bar.style.height = `${count / maximum * 120}px`;

            const label = document.createElement("span");
            label.textContent = week.split("-").reverse().join(".");

            column.append(value, bar, label);
            bars.appendChild(column);
        });

        timelineChart.appendChild(bars);
    }

    async function loadObservationAnalytics(pet, filters, generation, observations) {
        if (!analytics) return;

        analytics.hidden = false;
        frequencyChart.textContent = "Loading statistics...";
        timelineChart.textContent = "Loading statistics...";
        symptomSelect.disabled = true;
        statistics = null;

        try {
            const today = p1Date(new Date());
            const dates = observations
                .map(item => p1Date(item.observed_at))
                .filter(Boolean)
                .sort();

            const end = filters.to_date ||
                [today, filters.from_date, dates[dates.length - 1]]
                    .filter(Boolean).sort((a, b) => a.localeCompare(b)).pop();

            const start = filters.from_date ||
                dates[0] || end;

            if (start > end) {
                throw new Error("Please select a valid statistics date range.");
            }


            const rangeLabel = document.getElementById("analyticsDateRange");
            rangeLabel.textContent =
                "Statistics period: " +
                start.split("-").reverse().join(".") +
                " – " +
                end.split("-").reverse().join(".") +
                ". Unrecorded days are unknown.";

            const params = new URLSearchParams({
                from_date: start,
                to_date: end
            });

            const data = await apiRequest(
                `/pets/${encodeURIComponent(pet.id)}/observation-statistics?${params}`
            );

            if (generation !== requestId) return;

            statistics = data;

            symptomSelect.replaceChildren(new Option("All symptoms", ""));

            data.symptom_frequency.forEach(item => {
                symptomSelect.add(new Option(item.display_name, item.symptom_code));
            });

            symptomSelect.disabled = !data.symptom_frequency.length;

            renderFrequency();
            renderTimeline();

        } catch (error) {
            if (generation !== requestId) return;

            statistics = null;
            frequencyChart.textContent = error.message || "Unable to load statistics.";
            timelineChart.textContent = "Statistics unavailable.";
        }
    }

    symptomSelect?.addEventListener("change", renderTimeline);

    async function loadObservations() {
        const currentRequest = ++requestId;

        observationsTable.replaceChildren();
        if (analytics) analytics.hidden = true;
        const rangeLabel = document.getElementById("analyticsDateRange");
        if (rangeLabel) rangeLabel.textContent = "";
        statistics = null;

        const pet = pets.find(p => p.id === petSelect.value);

        if (pet && petSelect.disabled &&
            new URLSearchParams(window.location.search).get("petId") === pet.id) {

            const panel = observationsTable.closest(".owners-panel");

            panel.classList.add("pet-observation-panel");

            document.querySelector(".page-header")
                .classList.add("pet-observation-header");

            petSelect.closest(".filter-group").hidden = true;

            observationsTable.closest("table")
                .querySelectorAll("thead th")[1].hidden = true;

            if (!panel.querySelector(".pet-observation-title")) {
                const title = document.createElement("h2");
                title.className = "pet-observation-title";
                title.textContent = "Health Observations";
                panel.prepend(title);
            }
        }

        if (!pet) {
            message.textContent = "Please select a pet.";
            return;
        }

        if (fromDate.value && toDate.value &&
            fromDate.value > toDate.value) {
            message.textContent =
                "From Date cannot be later than To Date.";
            return;
        }

        message.textContent = "Loading observations...";

        const filters = {};

        if (fromDate.value) {
            filters.from_date = fromDate.value;
        }

        if (toDate.value) {
            filters.to_date = toDate.value;
        }

        try {
            const observations = await fetchAll(
                `/pets/${encodeURIComponent(pet.id)}/observations`,
                filters
            );

            if (currentRequest !== requestId) return;

            loadObservationAnalytics(
                pet, filters, currentRequest, observations
            ).catch(console.error);

            observations.forEach(observation => {
                const row = document.createElement("tr");

                const values = [
                    formatDate(observation.observed_at),
                    ...(observationsTable.closest(".pet-observation-panel")
                        ? [] : [pet.name]),
                    formatSymptoms(observation),
                    observation.notes || "—"
                ];

                values.forEach(value => {
                    const cell = document.createElement("td");
                    cell.textContent = value;
                    row.appendChild(cell);
                });

                const actions = document.createElement("td");
                const button = document.createElement("button");

                button.type = "button";
                button.textContent = "View Details";

                button.addEventListener("click", () => {
                    showDetails(observation, pet);
                });

                actions.appendChild(button);
                row.appendChild(actions);
                observationsTable.appendChild(row);
            });

            message.textContent = observations.length
                ? `${observations.length} observation(s) found.`
                : "No health observations found.";

        } catch (error) {
            if (currentRequest !== requestId) return;

            message.textContent =
                error.message || "Unable to load observations.";
        }
    }

    async function initializeObservations() {
        message.textContent = "Loading pets...";

        try {
            const params = new URLSearchParams(
                window.location.search
            );

            const ownerId = params.get("ownerId");
            const petId = params.get("petId");
            const scoped = ownerId !== null || petId !== null;

            if (scoped) {
                if (!ownerId?.trim() || !petId?.trim()) {
                    throw new Error("Invalid owner or pet ID.");
                }

                const owner = await apiRequest(
                    `/pet-owners/${encodeURIComponent(ownerId)}`
                );

                const pet = await apiRequest(
                    `/pets/${encodeURIComponent(petId)}`
                );

                if (owner.id !== ownerId ||
                    pet.id !== petId ||
                    pet.owner_id !== ownerId) {
                    throw new Error("Invalid owner-pet association.");
                }

                pets = [pet];

                const header =
                    document.querySelector(".page-header");

                header.querySelector("h1").textContent =
                    `${pet.name} — Health Observations`;

                const back = document.createElement("a");
                back.href = `vet-pets.html?${new URLSearchParams({ownerId, petId})}`;
                back.textContent = "← Back to Pet Overview";

                header.querySelector("div").prepend(back);

            } else {
                pets = await fetchAll("/pets");
            }

            petSelect.replaceChildren(
                new Option("Select a pet", "")
            );

            pets.forEach(pet => {
                petSelect.add(new Option(
                    scoped ? pet.name : context ? pet.name : `${pet.name} (${pet.owner_id})`,
                    pet.id
                ));
            });

            petSelect.disabled = scoped;
            fromDate.disabled = false;
            toDate.disabled = false;
            filterButton.disabled = false;

            message.textContent = pets.length
                ? "Please select a pet."
                : "No registered pets found.";

            if (scoped) {
                petSelect.value = petId;
                await loadObservations();
            }

        } catch (error) {
            message.textContent =
                error.message || "Unable to load pets.";
        }
    }

    petSelect.addEventListener("change", loadObservations);

    filterButton.addEventListener("click", loadObservations);

    field("closeObservationDetails")
        .addEventListener("click", () => {
            field("observationDetailsModal").close();
        });

    initializeObservations();
}
/* CLINICAL RECORDS API */

const clinicalTable = document.getElementById("clinicalTableBody");

if (clinicalTable) {
    const field = id => document.getElementById(id);

    const search = field("clinicalSearch");
    const message = field("clinicalMessage");
    const petSelect = field("clinicalPet");

    let records = [];
    const deletedMode = new URLSearchParams(location.search)
        .get("records") === "deleted";

    const tabs = document.createElement("div");
    tabs.className = "modal-actions";

    for (const [label, deleted] of [
        ["Active Records", false],
        ["Deleted Records", true]
    ]) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.disabled = deleted === deletedMode;
        button.addEventListener("click", () => {
            const url = new URL(location.href);
            if (deleted) url.searchParams.set("records", "deleted");
            else url.searchParams.delete("records");
            location.assign(url.href);
        });
        tabs.appendChild(button);
    }

    clinicalTable.closest(".owners-panel").prepend(tabs);

    const lifecycleButton = document.createElement("button");
    lifecycleButton.type = "button";
    lifecycleButton.id = "clinicalLifecycleButton";
    lifecycleButton.textContent = deletedMode ? "Restore Record" : "Delete Record";

    const lifecycleError = document.createElement("p");
    lifecycleError.setAttribute("role", "alert");

    const detailModal = field("clinicalDetailsModal");
    const editButton = field("editClinicalButton");
    editButton.after(lifecycleButton);
    detailModal.querySelector(".modal-actions").before(lifecycleError);

    lifecycleButton.addEventListener("click", async () => {
        const record = lifecycleButton.selectedRecord;
        if (!record || lifecycleButton.disabled) return;

        const confirmed = window.confirm(deletedMode
            ? "Restore this clinical record?"
            : "Delete this clinical record? You can restore it later.");

        if (!confirmed) return;

        lifecycleButton.disabled = true;
        editButton.disabled = true;
        lifecycleError.textContent = "";

        try {
            const context = await getClinicalPetContext();

            if (context && context.petId !== record.pet_id) {
                throw new Error("Invalid pet selection.");
            }

            const path = `/pets/${encodeURIComponent(record.pet_id)}/medical-records/${encodeURIComponent(record.id)}`;

            await apiRequest(
                deletedMode ? `${path}/restore` : path,
                { method: deletedMode ? "POST" : "DELETE" }
            );

            detailModal.close();
            alert(deletedMode
                ? "Clinical record restored successfully."
                : "Clinical record deleted successfully.");
            location.reload();
        } catch (error) {
            lifecycleError.textContent = error.message;
        } finally {
            lifecycleButton.disabled = false;
            editButton.disabled = deletedMode;
        }
    });

    async function fetchAllClinical(path) {
        const items = [];
        let cursor = null;

        do {
            const params = new URLSearchParams({
                limit: "100"
            });

            if (cursor) params.set("cursor", cursor);

            const data = await apiRequest(
                `${path}?${params.toString()}`
            );

            items.push(...data.items);
            cursor = data.next_cursor;

        } while (cursor);

        return items;
    }

    function showClinicalDetails(record) {
        const details = {
            clinicalDetailId: record.id,
            clinicalDetailPet: record.petName,
            clinicalDetailDate: displayDate(record.visit_date),
            clinicalDetailType: displayLabel(record.visit_type),
            clinicalDetailReason: record.reason_for_visit,
            clinicalDetailFindings: record.clinical_findings,
            clinicalDetailDiagnosis: record.diagnosis,
            clinicalDetailTreatment: record.treatment,
            clinicalDetailMedication: record.prescribed_medication,
            clinicalDetailNotes: record.additional_clinical_notes
        };

        Object.entries(details).forEach(([id, value]) => {
            field(id).textContent = value || "—";
        });


        field("editClinicalButton").selectedRecord = record;
        field("editClinicalButton").disabled = deletedMode;
        field("editClinicalButton").hidden = deletedMode;
        lifecycleButton.selectedRecord = record;
        lifecycleButton.disabled = false;
        lifecycleError.textContent = "";

        field("clinicalDetailsModal").showModal();
    }

    function renderClinicalRecords() {
        clinicalTable.replaceChildren();

        const query = search.value.trim().toLowerCase();

        const filtered = records.filter(record =>
            [
                record.id,
                record.petName,
                record.visit_date,
                displayDate(record.visit_date),
                record.visit_type,
                displayLabel(record.visit_type),
                record.diagnosis
            ].some(value =>
                String(value || "").toLowerCase().includes(query)
            )
        );

        filtered.forEach(record => {
            const row = document.createElement("tr");

            const scoped = clinicalTable.closest(
                ".pet-clinical-panel"
            );

            const values = [
                ...(scoped ? [] : [record.petName]),
                displayDate(record.visit_date),
                displayLabel(record.visit_type),
                record.diagnosis
            ];

            values.forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value || "—";
                row.appendChild(cell);
            });

            const actions = document.createElement("td");
            const button = document.createElement("button");

            button.type = "button";
            button.textContent = "View Details";

            button.addEventListener("click", () => {
                showClinicalDetails(record);
            });

            actions.appendChild(button);
            row.appendChild(actions);
            clinicalTable.appendChild(row);
        });

        message.textContent = filtered.length
            ? `${filtered.length} clinical record(s) found.`
            : deletedMode
                ? "No deleted clinical records found."
                : "No clinical records found.";
    }

    async function initializeClinicalRecords() {
        message.textContent = "Loading clinical records...";
        field("createClinicalButton").disabled = true;

        try {
            const context = await getClinicalPetContext();

            const pets = context
                ? [context.pet]
                : await fetchAllClinical("/pets");

            if (context) {
                const header = document.querySelector(".page-header");

                header.querySelector("h1").textContent =
                    `${context.pet.name} — Clinical Records`;

                header.classList.add("pet-clinical-header");

                const panel = clinicalTable.closest(".owners-panel");
                panel.classList.add("pet-clinical-panel");

                clinicalTable.closest("table")
                    .querySelector("thead th").hidden = true;

                if (!panel.querySelector(".pet-clinical-title")) {
                    const title = document.createElement("h2");
                    title.className = "pet-clinical-title";
                    title.textContent = "Clinical Records";
                    panel.prepend(title);
                }

                const back = document.createElement("a");
                back.href = `vet-pets.html?${new URLSearchParams({
                    ownerId: context.ownerId,
                    petId: context.petId
                })}`;

                back.textContent = "← Back to Pet Overview";
                header.querySelector("div").prepend(back);
            }

            petSelect.replaceChildren(
                new Option("Select a pet", "")
            );

            pets.forEach(pet => {
                petSelect.add(new Option(
                    `${pet.name} (${pet.owner_id})`,
                    pet.id
                ));
            });

            petSelect.disabled = Boolean(context);
            if (context) petSelect.value = context.petId;

            const loadedRecords = [];

            for (const pet of pets) {
                const petRecords = await fetchAllClinical(
                    `/pets/${encodeURIComponent(pet.id)}/medical-records${deletedMode ? "/deleted" : ""}`
                );

                petRecords.forEach(record => {
                    loadedRecords.push({
                        ...record,
                        petName: pet.name
                    });
                });
            }

            records = loadedRecords.sort((a, b) =>
                b.visit_date.localeCompare(a.visit_date) ||
                String(b.created_at || "").localeCompare(
                    String(a.created_at || "")
                ) ||
                String(a.id).localeCompare(String(b.id))
            );

            search.disabled = false;

            renderClinicalRecords();
            field("createClinicalButton").disabled = deletedMode;
            field("createClinicalButton").hidden = deletedMode;

        } catch (error) {
            message.textContent =
                error.message || "Unable to load clinical records.";
        }
    }

    search.addEventListener("input", renderClinicalRecords);

    field("saveClinicalButton").disabled = true;

    initializeClinicalRecords();
}/* DASHBOARD API INTEGRATION */

if (document.getElementById("dashboardSection")) {

    async function fetchDashboardItems(path) {
        const items = [];
        let cursor = null;

        do {
            const params = new URLSearchParams({
                limit: "100"
            });

            if (cursor) {
                params.set("cursor", cursor);
            }

            const data = await apiRequest(
                `${path}?${params.toString()}`
            );

            items.push(...data.items);
            cursor = data.next_cursor;

        } while (cursor);

        return items;
    }

    async function loadDashboard() {

        const ownerCount = document.getElementById("ownerCount");
        const petCount = document.getElementById("petCount");
        const recordCount = document.getElementById("recordCount");
        const appointmentCount = document.getElementById("appointmentCount");

        ownerCount.textContent = "...";
        petCount.textContent = "...";
        recordCount.textContent = "...";

        appointmentCount.textContent = "...";
        appointmentCount.title = "Upcoming confirmed appointments";

        try {
            const appointments = await p1All("/appointments", {
                status: "CONFIRMED", from: new Date().toISOString()
            });
            appointmentCount.textContent = appointments.length;
        } catch (error) {
            appointmentCount.textContent = "—";
            appointmentCount.title = error.message || "Unable to load appointments.";
        }

        try {
            const owners = await fetchDashboardItems("/pet-owners");
            ownerCount.textContent = owners.length;

        } catch (error) {
            ownerCount.textContent = "—";
            ownerCount.title = error.message;
        }

        try {
            const pets = await fetchDashboardItems("/pets");
            petCount.textContent = pets.length;

            let totalRecords = 0;

            for (const pet of pets) {
                const records = await fetchDashboardItems(
                    `/pets/${encodeURIComponent(pet.id)}/medical-records`
                );

                totalRecords += records.length;
            }

            recordCount.textContent = totalRecords;

        } catch (error) {
            if (petCount.textContent === "...") {
                petCount.textContent = "—";
            }

            recordCount.textContent = "—";
            recordCount.title = error.message;
        }
    }

    loadDashboard();
}
// Vaccination reminders API integration
{
    const field = id => document.getElementById(id);
    const table = field("remindersTableBody");

    if (table) {
        const search = field("reminderSearch");
        const filter = field("reminderStatusFilter");
        const message = field("remindersMessage");
        const modal = field("reminderDetailsModal");

        field("closeReminderDetails").addEventListener("click", () => {
            modal.close();
        });
        const recordButton = field("recordReminderVaccination");

        let records = [];
        let petContext = null;
        let reminderTab = "active";

        function setupClinicReminderTabs() {
            const panel = table.closest(".owners-panel");
            panel.classList.add("clinic-reminder-panel");

            document.querySelector(".reminder-summary").hidden = true;
            document.querySelector(".page-header h1").textContent =
                "Clinic Reminders";

            const tabs = document.createElement("div");
            tabs.className = "pet-reminder-tabs";
            tabs.setAttribute("role", "group");
            tabs.setAttribute("aria-label", "Reminder history");

            const buttons = [];

            function updateOptions() {
                const statuses = reminderTab === "active"
                    ? ["UPCOMING", "DUE_TODAY", "OVERDUE"]
                    : ["COMPLETED", "DISCONTINUED"];

                filter.replaceChildren(new Option("All statuses", ""));
                statuses.forEach(status =>
                    filter.add(new Option(labels[status], status))
                );
            }

            [["Active", "active"],
             ["Completed history", "history"]].forEach(([label, value]) => {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.setAttribute("aria-pressed", String(value === reminderTab));

                button.addEventListener("click", () => {
                    reminderTab = value;
                    buttons.forEach(item => item.button.setAttribute(
                        "aria-pressed", String(item.value === value)
                    ));
                    updateOptions();
                    render();
                });

                buttons.push({button, value});
                tabs.appendChild(button);
            });

            panel.querySelector(".owners-toolbar").after(tabs);
            updateOptions();

            const headers = table.closest("table").querySelectorAll("thead th");
            headers[0].textContent = "Owner";
            headers[1].textContent = "Pet";
            headers[3].textContent = "Next due date";

            const filters = panel.querySelector(".reminder-filters");
            filters.prepend(filter.closest(".filter-group"));

            const note = document.createElement("p");
            note.className = "pet-reminder-note";
            note.textContent = "Contact owners to arrange vaccination appointments.";
            panel.appendChild(note);
        }

        function setupPetReminderTabs() {
            const panel = table.closest(".owners-panel");
            panel.classList.add("pet-reminder-panel");

            document.querySelector(".reminder-summary").hidden = true;

            const header = document.querySelector(".page-header");
            header.classList.add("pet-reminder-header");

            const heading = panel.querySelector(".owners-toolbar h2");
            heading.textContent = "Vaccination Reminders";

            const tabs = document.createElement("div");
            tabs.className = "pet-reminder-tabs";
            tabs.setAttribute("role", "group");
            tabs.setAttribute("aria-label", "Reminder history");

            const buttons = [];

            [
                ["Active", "active"],
                ["Completed history", "history"]
            ].forEach(([label, value]) => {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.setAttribute(
                    "aria-pressed",
                    String(reminderTab === value)
                );

                button.addEventListener("click", () => {
                    reminderTab = value;

                    buttons.forEach(item => {
                        item.button.setAttribute(
                            "aria-pressed",
                            String(item.value === value)
                        );
                    });

                    render();
                });

                buttons.push({button, value});
                tabs.appendChild(button);
            });

            panel.querySelector(".owners-toolbar").after(tabs);

            const headers = table.closest("table")
                .querySelectorAll("thead th");

            headers[0].hidden = true;
            headers[1].hidden = true;
            headers[3].textContent = "Next due date";
            headers[5].textContent = "Action";

            const note = document.createElement("p");
            note.className = "pet-reminder-note";
            note.textContent =
                "Contact the owner to arrange an appointment.";

            panel.appendChild(note);
        }

        const labels = {
            UPCOMING: "Upcoming",
            DUE_TODAY: "Due Today",
            OVERDUE: "Overdue",
            COMPLETED: "Completed",
            DISCONTINUED: "Discontinued"
        };

        filter.add(new Option("Discontinued", "DISCONTINUED"));

        async function fetchAll(path, status = "") {
            let items = [];
            let cursor = null;

            do {
                const params = new URLSearchParams({limit: "100"});
                if (status) params.set("status", status);
                if (petContext && path === "/vaccination-reminders") {
                    params.set("pet_id", petContext.petId);
                }
                if (cursor) params.set("cursor", cursor);

                const result = await apiRequest(
                    path + "?" + params.toString()
                );

                items.push(...result.items);
                cursor = result.next_cursor;
            } while (cursor);

            return items;
        }

        function showDetails(r) {
            const values = {
                reminderDetailPet: r.pet_name,
                reminderDetailOwner: r.ownerName,
                reminderDetailOwnerId: r.owner_id,
                reminderDetailVaccine: r.vaccine_name,
                reminderDetailDue: displayDate(r.due_date),
                reminderDetailStatus: labels[r.status]
            };

            Object.entries(values).forEach(([id, value]) => {
                field(id).textContent = value || "—";
            });

            recordButton.disabled = ![
                "UPCOMING", "DUE_TODAY", "OVERDUE"
            ].includes(r.status);

            recordButton.onclick = () => {
                if (recordButton.disabled || ![
                    "UPCOMING", "DUE_TODAY", "OVERDUE"
                ].includes(r.status)) {
                    return;
                }

                const params = new URLSearchParams({
                    previous: r.id,
                    pet: r.pet_id,
                    ownerId: r.owner_id,
                    petId: r.pet_id
                });
                window.location.href =
                    "vet-vaccinations.html?" + params.toString();
            };

            modal.showModal();
        }

        function render() {
            table.replaceChildren();

            const note = table.closest(".owners-panel")
                .querySelector(".pet-reminder-note");
            if (note) {
                note.hidden = reminderTab !== "active";
            }

            const q = search.value.trim().toLowerCase();

            const filtered = records.filter(r =>
                (reminderTab === "active"
                    ? ["UPCOMING", "DUE_TODAY", "OVERDUE"].includes(r.status)
                    : ["COMPLETED", "DISCONTINUED"].includes(r.status)) &&
                (petContext || !filter.value || r.status === filter.value) &&
                [r.pet_name, r.ownerName, r.owner_id, r.vaccine_name]
                    .some(v => String(v || "").toLowerCase().includes(q))
            );

            filtered.forEach(r => {
                const row = table.insertRow();

                const values = petContext
                    ? [r.vaccine_name, displayDate(r.due_date)]
                    : [r.ownerName, r.pet_name,
                       r.vaccine_name, displayDate(r.due_date)];

                values.forEach(value => {
                    row.insertCell().textContent = value || "—";
                });

                const status = document.createElement("span");
                status.className = "pet-reminder-status";
                status.dataset.status = r.status;
                status.textContent = labels[r.status] || "—";
                row.insertCell().appendChild(status);

                const button = document.createElement("button");
                button.type = "button";
                button.textContent = petContext ? "View record" : "View Details";
                button.addEventListener("click", () => showDetails(r));
                const actions = row.insertCell();
                actions.appendChild(button);

                if (!petContext) {
                    const viewPet = document.createElement("button");
                    viewPet.type = "button";
                    viewPet.textContent = "View Pet";
                    viewPet.addEventListener("click", () => {
                        window.location.href = "vet-pets.html?" +
                            new URLSearchParams({
                                ownerId: r.owner_id,
                                petId: r.pet_id
                            });
                    });
                    actions.appendChild(viewPet);
                }
            });

            message.textContent = filtered.length
                ? filtered.length + " reminder(s)."
                : "No reminders found.";
        }

        search.addEventListener("input", render);
        filter.addEventListener("change", render);

        async function initialize() {
            message.textContent = "Loading reminders...";

            try {
                petContext = await getClinicalPetContext();

                if (petContext) {
                    const header = document.querySelector(".page-header");
                    const back = document.createElement("a");
                    back.textContent = "Back to Pet Profile";
                    back.href = "vet-pets.html?" + new URLSearchParams({
                        ownerId: petContext.ownerId,
                        petId: petContext.petId
                    });
                    header.appendChild(back);
                    header.querySelector("h1").textContent =
                        petContext.pet.name + " - Vaccination Reminders";

                    const manage = document.querySelector(".reminder-link");
                    if (manage) {
                        manage.href = "vet-vaccinations.html?" +
                            new URLSearchParams({
                                ownerId: petContext.ownerId,
                                petId: petContext.petId
                            });
                    }
                }

                const owners = petContext
                    ? [await apiRequest("/pet-owners/" +
                        encodeURIComponent(petContext.ownerId))]
                    : await fetchAll("/pet-owners");

                const ownerNames = new Map(
                    owners.map(o => [o.id, o.full_name])
                );

                const active = await fetchAll("/vaccination-reminders");

                const completed = await fetchAll(
                    "/vaccination-reminders", "COMPLETED"
                );

                const discontinued = await fetchAll(
                    "/vaccination-reminders", "DISCONTINUED"
                );

                records = [...active, ...completed, ...discontinued]
                    .filter(r => !petContext ||
                        (r.pet_id === petContext.petId &&
                         r.owner_id === petContext.ownerId))
                    .map(r => ({
                        ...r,
                        ownerName: ownerNames.get(r.owner_id) || "—"
                    }));

                records.sort((a, b) =>
                    a.due_date.localeCompare(b.due_date)
                );

                const counters = {
                    upcomingCount: "UPCOMING",
                    dueTodayCount: "DUE_TODAY",
                    overdueCount: "OVERDUE",
                    completedCount: "COMPLETED"
                };

                Object.entries(counters).forEach(([id, status]) => {
                    field(id).textContent = records.filter(
                        r => r.status === status
                    ).length;
                });

                if (petContext) setupPetReminderTabs();
                else setupClinicReminderTabs();

                search.disabled = false;
                filter.disabled = false;

                render();
                finishWorkspaceLoading();
            } catch (err) {
                message.textContent =
                    "Unable to load reminders: " + err.message;
                finishWorkspaceLoading(err);
            }
        }

        initialize();
    }
}

// Sprint 4 - Reusable form date picker
function setupQuickDatePicker(input) {
    if (!input || input.dataset.quickDatePicker) return;
    input.dataset.quickDatePicker = "true";

    const wrapper = document.createElement("div");
    wrapper.className = "quick-date-wrapper";

    input.before(wrapper);

    const field = document.createElement("div");
    field.className = "quick-date-field";
    wrapper.appendChild(field);
    field.appendChild(input);

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "quick-date-trigger";
    trigger.textContent = "▦";
    trigger.setAttribute("aria-label", "Choose date");
    trigger.title = "Choose date";
    trigger.setAttribute("aria-expanded", "false");

    const panel = document.createElement("div");
    panel.className = "pawthy-mini-calendar quick-date-panel";
    panel.hidden = true;

    field.appendChild(trigger);
    wrapper.appendChild(panel);

    function syncDateState() {
        trigger.disabled = input.disabled || input.readOnly;
        if (trigger.disabled) closePicker();
    }

    new MutationObserver(syncDateState).observe(input, {
        attributes: true,
        attributeFilter: ["disabled", "readonly"]
    });

    syncDateState();

    let selected = new Date();

    function closePicker() {
        panel.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
    }

    function render() {
        panel.replaceChildren();

        const y = selected.getFullYear();
        const m = selected.getMonth();

        const heading = document.createElement("div");
        heading.className = "mini-calendar-heading";

        const month = document.createElement("select");
        month.setAttribute("aria-label", "Select month");

        for (let i = 0; i < 12; i++) {
            month.add(new Option(
                new Date(2000, i, 1).toLocaleString("en", {
                    month: "long"
                }), i
            ));
        }

        month.value = m;

        const year = document.createElement("select");
        year.setAttribute("aria-label", "Select year");

        const current = new Date().getFullYear();

        for (
            let i = Math.max(current + 20, y);
            i >= Math.min(current - 100, y);
            i--
        ) {
            year.add(new Option(i, i));
        }

        year.value = y;

        function changePeriod() {
            selected = new Date(
                Number(year.value),
                Number(month.value),
                1
            );
            render();
        }

        month.addEventListener("change", changePeriod);
        year.addEventListener("change", changePeriod);

        heading.append(month, year);
        panel.appendChild(heading);

        const grid = document.createElement("div");
        grid.className = "mini-calendar-grid";

        ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]
            .forEach(label => {
                const cell = document.createElement("span");
                cell.className = "mini-calendar-weekday";
                cell.textContent = label;
                grid.appendChild(cell);
            });

        const offset = (new Date(y,m,1).getDay() + 6) % 7;

        for (let i = 0; i < offset; i++) {
            grid.appendChild(document.createElement("span"));
        }

        const count = new Date(y,m+1,0).getDate();

        for (let d = 1; d <= count; d++) {
            const value =
                y + "-" +
                String(m+1).padStart(2,"0") + "-" +
                String(d).padStart(2,"0");

            const button = document.createElement("button");
            button.type = "button";
            button.textContent = d;
            button.setAttribute("aria-label", value);

            button.classList.toggle(
                "selected", input.value === value
            );

            button.disabled =
                input.disabled ||
                input.readOnly ||
                (input.min && value < input.min) ||
                (input.max && value > input.max);

            button.addEventListener("click", () => {
                input.value = value;
                input.dispatchEvent(
                    new Event("input", {bubbles:true})
                );
                input.dispatchEvent(
                    new Event("change", {bubbles:true})
                );
                closePicker();
            });

            grid.appendChild(button);
        }

        panel.appendChild(grid);
    }

    trigger.addEventListener("click", () => {
        if (input.disabled || input.readOnly) return;

        if (!panel.hidden) {
            closePicker();
            return;
        }

        selected = input.value
            ? new Date(input.value + "T12:00:00")
            : new Date();

        render();
        panel.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
    });

    document.addEventListener("click", event => {
        if (!wrapper.contains(event.target)) {
            closePicker();
        }
    });

    wrapper.addEventListener("keydown", event => {
        if (event.key === "Escape" && !panel.hidden) {
            event.preventDefault();
            event.stopPropagation();
            closePicker();
            trigger.focus();
        }
    });
}


document.querySelectorAll('input[type="date"]')
    .forEach(setupQuickDatePicker);

/* Sprint 4 - Shared module workspace */

async function mountPetWorkspace() {
    const pages = [
        ["Overview", "vet-pets.html"],
        ["Health Observations", "vet-observations.html"],
        ["Clinical Records", "vet-clinical.html"],
        ["Vaccinations", "vet-vaccinations.html"],
        ["Reminders", "vet-reminders.html"]
    ];

    const page = location.pathname.split("/").pop();

    if (!pages.some(item => item[1] === page)) return;

    const params = new URLSearchParams(location.search);

    if (!params.get("ownerId") || !params.get("petId")) return;

    if (sessionStorage.getItem("pawthy_role") !== "VETERINARIAN") return;

    const context = await getClinicalPetContext();
    if (!context) return;

    const { ownerId, petId, pet } = context;

    const owner = await apiRequest(
        "/pet-owners/" + encodeURIComponent(ownerId)
    );

    if (owner.id !== ownerId) return;

    const main = document.querySelector(".main-content");
    const header = main?.querySelector(".page-header");

    if (!main || !header) return;

    const query = new URLSearchParams({ ownerId, petId });

    const breadcrumb = document.createElement("nav");
    breadcrumb.className = "pet-breadcrumb";
    breadcrumb.setAttribute("aria-label", "Breadcrumb");

    const ownersLink = document.createElement("a");
    ownersLink.href = "vet-owners.html";
    ownersLink.textContent = "Pet Owners";

    const ownerLink = document.createElement("a");
    ownerLink.href = "vet-pets.html?" +
        new URLSearchParams({ ownerId });
    ownerLink.textContent = owner.full_name;

    const petLink = document.createElement("a");
    petLink.href = "vet-pets.html?" + query;
    petLink.textContent = pet.name;

    breadcrumb.append(
        ownersLink, " › ", ownerLink, " › ", petLink
    );

    const backToOwner = document.createElement("a");
    backToOwner.className = "pet-workspace-back";
    backToOwner.href = ownerLink.href;
    backToOwner.textContent = "← Back to Owner";

    const switcher = document.createElement("div");
    switcher.className = "pet-switcher";

    const switchLabel = document.createElement("label");
    switchLabel.textContent = "Switch Pet";
    switchLabel.htmlFor = "workspacePetSwitcher";

    const switchSelect = document.createElement("select");
    switchSelect.id = "workspacePetSwitcher";
    switchSelect.disabled = true;
    switchSelect.add(new Option(pet.name, petId));

    switcher.append(switchLabel, switchSelect);
    const toolbar = document.createElement("div");
    toolbar.className = "pet-workspace-toolbar";
    toolbar.append(breadcrumb, backToOwner, switcher);
    main.prepend(toolbar);

    p1All("/pet-owners/" + encodeURIComponent(ownerId) + "/pets")
        .then(rows => {
            const active = rows.filter(p =>
                p.clinical_status === "ACTIVE");

            switchSelect.replaceChildren();

            if (!active.some(p => p.id === petId)) {
                switchSelect.add(new Option(pet.name, petId));
            }

            active.forEach(p => {
                switchSelect.add(new Option(p.name, p.id));
            });

            switchSelect.value = petId;
            switchSelect.disabled = switchSelect.options.length < 2;
        })
        .catch(() => {
            switchLabel.textContent = "Switch Pet — unavailable";
        });

    switchSelect.addEventListener("change", () => {
        location.href = page + "?" +
            new URLSearchParams({
                ownerId,
                petId: switchSelect.value
            });
    });

    if (page === "vet-pets.html") return;

    const layout = document.createElement("section");
    layout.className = "pet-overview-layout";

    const card = document.createElement("article");
    card.className = "pet-overview-card";

    const title = document.createElement("h2");
    title.textContent = pet.name;

    const subtitle = document.createElement("p");
    subtitle.className = "pet-overview-subtitle";
    subtitle.textContent = "Owner: " + owner.full_name;

    const details = document.createElement("dl");
    details.className = "pet-overview-details";

    const fields = [
        ["Species", pet.species_code === "OTHER"
            ? pet.other_species_name || "Other"
            : displayLabel(pet.species_code)],
        ["Breed", pet.breed],
        ["Sex", displayLabel(pet.sex)],
        ["Birth Date", displayDate(pet.date_of_birth)],
        ["Microchipped", displayLabel(pet.microchip_status)],
        ["Clinical Status", displayLabel(pet.clinical_status)],
        ["Owner Archive", pet.archived_by_owner
            ? "Archived by Owner" : "Not Archived"]
    ];

    fields.forEach(([label, value]) => {
        const item = document.createElement("div");
        const term = document.createElement("dt");
        const description = document.createElement("dd");

        term.textContent = label;
        description.textContent = value || "—";

        item.append(term, description);
        details.appendChild(item);
    });

    const edit = document.createElement("a");
    edit.className = "pet-workspace-edit-link";
    const editParams = new URLSearchParams(query);
    editParams.set("edit", "1");
    edit.href = "vet-pets.html?" + editParams.toString();
    edit.textContent = "Edit Profile";

    const navigation = document.createElement("nav");
    navigation.className = "pet-context-navigation";
    navigation.setAttribute("aria-label", "Pet navigation");

    pages.forEach(([label, target]) => {
        const link = document.createElement("a");

        link.href = target + "?" + query;
        link.textContent = label;

        if (target === page) {
            link.className = "pet-overview-active";
            link.setAttribute("aria-current", "page");
        }

        navigation.appendChild(link);
    });

    mountClinicalPhoto(card, pet);
    card.append(title, subtitle, details, edit, navigation);

    const content = document.createElement("div");
    content.className = "pet-module-content";

    const sections = Array.from(main.children).filter(
        item => item.tagName === "SECTION"
    );

    header.before(layout);
    layout.append(card, content);

    content.appendChild(header);
    sections.forEach(section => content.appendChild(section));
}

mountPetWorkspace()
    .then(() => finishWorkspaceLoading(null, true))
    .catch(error => {
        console.warn("Pet workspace could not be loaded:", error.message);
        finishWorkspaceLoading(error, true);
    });


// English fallback for native form validation.
document.addEventListener("invalid", event => {
    const field = event.target;

    if (!field.form || field.form.noValidate ||
        field.validity.customError) return;

    let message = "";

    if (field.validity.valueMissing) {
        message = field.tagName === "SELECT"
            ? "Please select an option."
            : field.type === "file"
                ? "Please select a file."
                : "Please complete this field.";
    } else if (field.validity.typeMismatch) {
        message = field.type === "email"
            ? "Please enter a valid email address."
            : "Please enter a valid value.";
    } else if (!field.validity.valid) {
        message = "Please enter a valid value.";
    }

    if (!message) return;

    field.setCustomValidity(message);

    // Clear only this fallback, preserving other validators.
    function clearFallback() {
        if (field.validationMessage === message) {
            field.setCustomValidity("");
        }
        field.removeEventListener("input", clearFallback);
        field.removeEventListener("change", clearFallback);
        form.removeEventListener("reset", clearFallback);
        dialog?.removeEventListener("close", clearFallback);
    }

    const form = field.form;
    const dialog = field.closest("dialog");

    field.addEventListener("input", clearFallback);
    field.addEventListener("change", clearFallback);
    form.addEventListener("reset", clearFallback);
    dialog?.addEventListener("close", clearFallback);
}, true);
