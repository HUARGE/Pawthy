const API_BASE = "/api/v1";

const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const loginError = document.getElementById("loginError");

if (loginForm) {
    loginButton.disabled = false;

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
                    data.detail || "Login failed. Please try again."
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
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...options.headers
        }
    });

    if (response.status === 401) {
        sessionStorage.removeItem("pawthy_token");
        sessionStorage.removeItem("pawthy_role");
        window.location.replace("login.html");
        throw new Error("Session expired.");
    }

    const data = response.status === 204
        ? null
        : await response.json();

    if (!response.ok) {
        throw new Error(
            data?.detail || "The request could not be completed."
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

    let nextCursor = null;
    let searchTimer;
    let requestNumber = 0;

    function showPassword(data) {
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
            owner.id,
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

        saveOwner.disabled = true;
        createError.textContent = "";

        const payload = {
            full_name: document.getElementById("ownerFullName").value.trim(),
            phone_number: document.getElementById("ownerPhone").value.trim()
        };

        const email = document.getElementById("ownerEmail").value.trim();

        if (email) {
            payload.email = email;
        }

        try {
            const data = await apiRequest("/pet-owners", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            createModal.close();
            createForm.reset();

            showPassword(data);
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

        try {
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
                        `${owner.full_name} (${owner.id})`,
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
            petOwner.disabled = false;
        }
    }

    /* Species and life stage */

    const lifeStages = {
        cat: ["Kitten", "Adult", "Senior"],
        dog: ["Puppy", "Adult", "Senior"],
        other: ["Juvenile", "Adult", "Senior"]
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
                new Option(stage, stage.toLowerCase())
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

    /* Registration API pending */

    petForm.addEventListener("submit", event => {
        event.preventDefault();

        petError.textContent =
            "Pet registration API is not connected yet.";
    });

    document.getElementById("savePetButton").disabled = true;
}
/* CLINICAL RECORD MANAGEMENT */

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

    /* Clinical record API pending */

    clinicalForm.addEventListener("submit", event => {
        event.preventDefault();

        clinicalError.textContent =
            "Clinical record API is not connected yet.";
    });

    document.getElementById("saveClinicalButton").disabled = true;
}
const vaccinationForm = document.getElementById("createVaccinationForm");

if (vaccinationForm) {
    const modal = document.getElementById("createVaccinationModal");
    const vaccineSelection = document.getElementById("vaccineSelection");
    const manualGroup = document.getElementById("manualVaccineGroup");
    const manualName = document.getElementById("manualVaccineName");
    const administrationDate = document.getElementById("administrationDate");
    const nextDueDate = document.getElementById("nextDueDate");
    const error = document.getElementById("createVaccinationError");

    function vaccinationToday() {
        const now = new Date();
        const local = new Date(
            now.getTime() - now.getTimezoneOffset() * 60000
        );
        return local.toISOString().split("T")[0];
    }

    document.getElementById("createVaccinationButton")
        .addEventListener("click", () => {
            vaccinationForm.reset();
            error.textContent = "";
            manualGroup.hidden = true;
            manualName.required = false;
            administrationDate.max = vaccinationToday();
            administrationDate.value = vaccinationToday();
            updateDueDate();
            modal.showModal();
        });

    document.getElementById("cancelVaccinationButton")
        .addEventListener("click", () => {
            modal.close();
        });

    vaccineSelection.addEventListener("change", () => {
        const isManual = vaccineSelection.value === "manual";
        manualGroup.hidden = !isManual;
        manualName.required = isManual;

        if (!isManual) {
            manualName.value = "";
        }
    });

    function updateDueDate() {
        if (!administrationDate.value) {
            nextDueDate.removeAttribute("min");
            return;
        }

        const date = new Date(administrationDate.value + "T00:00:00Z");
        date.setUTCDate(date.getUTCDate() + 1);
        nextDueDate.min = date.toISOString().split("T")[0];

        if (nextDueDate.value && nextDueDate.value < nextDueDate.min) {
            nextDueDate.value = "";
        }
    }

    administrationDate.addEventListener("change", updateDueDate);

    document.getElementById("closeVaccinationDetails")
        .addEventListener("click", () => {
            document.getElementById("vaccinationDetailsModal").close();
        });

    vaccinationForm.addEventListener("submit", (event) => {
        event.preventDefault();
        error.textContent = "Backend integration is pending.";
    });
}
const availabilityForm = document.getElementById("availabilityForm");

if (availabilityForm) {
    const calendar = document.getElementById("availabilityCalendar");
    const modal = document.getElementById("availabilityModal");
    const dateInput = document.getElementById("availabilityDate");
    const startInput = document.getElementById("availabilityStart");
    const endInput = document.getElementById("availabilityEnd");
    const error = document.getElementById("availabilityError");

    let selectedDate = new Date();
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

    function openAvailabilityModal(date, hour) {
        availabilityForm.reset();
        error.textContent = "";
        dateInput.value = formatDate(date);

        startInput.value = String(hour).padStart(2, "0") + ":00";
        endInput.value = String(hour + 1).padStart(2, "0") + ":00";

        endInput.setCustomValidity("");
        modal.showModal();
    }

    function renderCalendar() {
        calendar.innerHTML = "";

        const firstDay = calendarView === "week"
            ? getMonday(selectedDate)
            : selectedDate;

        const dayCount = calendarView === "week" ? 7 : 1;

        const days = Array.from(
            { length: dayCount },
            (_, index) => addDays(firstDay, index)
        );

        const period = document.getElementById("calendarPeriod");

        period.textContent = dayCount === 7
            ? days[0].toLocaleDateString("en-GB") +
              " – " +
              days[6].toLocaleDateString("en-GB")
            : firstDay.toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });

        const table = document.createElement("table");
        table.className = "availability-table";

        const header = table.createTHead().insertRow();

        const timeHeading = document.createElement("th");
        timeHeading.textContent = "Time";
        header.appendChild(timeHeading);

        days.forEach(day => {
            const th = document.createElement("th");

            th.textContent = day.toLocaleDateString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short"
            });

            header.appendChild(th);
        });

        const tbody = table.createTBody();

        for (let hour = 0; hour < 24; hour++) {
            const row = tbody.insertRow();

            row.insertCell().textContent =
                String(hour).padStart(2, "0") + ":00";

            days.forEach(day => {
                const cell = row.insertCell();

                const button = document.createElement("button");
                button.type = "button";
                button.className = "calendar-slot";
                button.textContent = "+";

                button.setAttribute(
                    "aria-label",
                    "Add time block on " + formatDate(day) +
                    " at " + hour + ":00"
                );

                button.addEventListener("click", () => {
                    openAvailabilityModal(day, hour);

                    if (hour === 23) {
                        endInput.value = "23:59";
                    }
                });

                cell.appendChild(button);
            });
        }

        calendar.appendChild(table);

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
            selectedDate = new Date();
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

    availabilityForm.addEventListener("submit", event => {
        event.preventDefault();
        error.textContent = "Backend integration is pending.";
    });

    renderCalendar();
}
// Appointments - US-12

const appointmentForm = document.getElementById("createAppointmentForm");

if (appointmentForm) {
    const modal = document.getElementById("createAppointmentModal");
    const ownerSelect = document.getElementById("appointmentOwner");
    const petSelect = document.getElementById("appointmentPets");
    const dateInput = document.getElementById("appointmentDate");
    const startInput = document.getElementById("appointmentStart");
    const endInput = document.getElementById("appointmentEnd");
    const error = document.getElementById("createAppointmentError");

    function appointmentToday() {
        const now = new Date();

        const local = new Date(
            now.getTime() - now.getTimezoneOffset() * 60000
        );

        return local.toISOString().split("T")[0];
    }

    async function loadAppointmentOwners() {
        ownerSelect.innerHTML =
            '<option value="">Select pet owner</option>';

        ownerSelect.disabled = true;

        try {
            let cursor = null;

            do {
                const params = new URLSearchParams({
                    limit: "100"
                });

                if (cursor) {
                    params.set("cursor", cursor);
                }

                const data = await apiRequest(
                    "/pet-owners?" + params.toString()
                );

                data.items.forEach(owner => {
                    const option = document.createElement("option");

                    option.value = owner.id;
                    option.textContent =
                        owner.full_name + " (" + owner.id + ")";

                    ownerSelect.appendChild(option);
                });

                cursor = data.next_cursor;

            } while (cursor);

        } catch (err) {
            error.textContent =
                err.message || "Unable to load pet owners.";
        } finally {
            ownerSelect.disabled = false;
        }
    }

    document.getElementById("createAppointmentButton")
        .addEventListener("click", () => {
            appointmentForm.reset();

            error.textContent = "";
            endInput.setCustomValidity("");

            dateInput.value = appointmentToday();
            startInput.value = "09:00";
            endInput.value = "09:30";

            petSelect.innerHTML = "";
            petSelect.disabled = true;

            modal.showModal();

            loadAppointmentOwners();
        });

    ownerSelect.addEventListener("change", () => {
        petSelect.innerHTML = "";
        petSelect.disabled = true;

        error.textContent = ownerSelect.value
            ? "Pet selection requires backend integration."
            : "";
    });

    function timeToMinutes(time) {
        const [hours, minutes] = time.split(":").map(Number);

        return hours * 60 + minutes;
    }

    function validateAppointmentTime() {
        let message = "";

        if (startInput.value && endInput.value) {
            const duration =
                timeToMinutes(endInput.value) -
                timeToMinutes(startInput.value);

            if (duration <= 0) {
                message = "End time must be later than start time.";
            } else if (duration < 10) {
                message = "Minimum appointment duration is 10 minutes.";
            }
        }

        endInput.setCustomValidity(message);
        error.textContent = message;

        return !message;
    }

    startInput.addEventListener(
        "change",
        validateAppointmentTime
    );

    endInput.addEventListener(
        "change",
        validateAppointmentTime
    );

    document.getElementById("cancelAppointmentForm")
        .addEventListener("click", () => {
            modal.close();
        });

    document.getElementById("closeAppointmentDetails")
        .addEventListener("click", () => {
            document.getElementById("appointmentDetailsModal").close();
        });

    appointmentForm.addEventListener("submit", event => {
        event.preventDefault();

        if (!validateAppointmentTime()) {
            return;
        }

        error.textContent = "Backend integration is pending.";
    });
}
// Vaccination Reminders - US-10

const remindersTable = document.getElementById("remindersTableBody");

if (remindersTable) {
    const reminderModal = document.getElementById(
        "reminderDetailsModal"
    );

    document.getElementById("closeReminderDetails")
        .addEventListener("click", () => {
            reminderModal.close();
        });
}
// Shared Veterinarian Navigation

if (document.body.classList.contains("vet-page")) {
    const navigation = document.querySelector(".sidebar-nav");

    if (navigation) {
        const pages = [
            ["Dashboard", "vet-dashboard.html"],
            ["Pet Owners", "vet-owners.html"],
            ["Pet Profiles", "vet-pets.html"],
            ["Health Observations", "vet-observations.html"],
            ["Clinical Records", "vet-clinical.html"],
            ["Vaccinations", "vet-vaccinations.html"],
            ["Vaccination Reminders", "vet-reminders.html"],
            ["Clinic Availability", "vet-availability.html"],
            ["Appointments", "vet-appointments.html"]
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

            if (currentPage === url) {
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
        "create-pet": "vet-pets.html?create=1",
        "create-record": "vet-clinical.html?create=1",
        "create-vaccination": "vet-vaccinations.html?create=1"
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
        "createClinicalButton",
        "createVaccinationButton"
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

if (editPetForm) {

    const editModal = document.getElementById("editPetModal");
    const species = document.getElementById("editPetSpecies");
    const otherGroup = document.getElementById("editOtherSpeciesGroup");
    const otherSpecies = document.getElementById("editOtherSpecies");
    const lifeStage = document.getElementById("editPetLifeStage");
    const birthDate = document.getElementById("editPetBirthDate");
    const microchip = document.getElementById("editMicrochipStatus");
    const chipGroup = document.getElementById("editMicrochipNumberGroup");
    const chipNumber = document.getElementById("editMicrochipNumber");

    const now = new Date();

    birthDate.max = new Date(
        now.getTime() - now.getTimezoneOffset() * 60000
    ).toISOString().split("T")[0];

    const stages = {
        cat: ["Kitten", "Adult", "Senior"],
        dog: ["Puppy", "Adult", "Senior"],
        other: ["Juvenile", "Adult", "Senior"]
    };

    function updateEditSpecies() {

        const isOther = species.value === "other";

        otherGroup.hidden = !isOther;
        otherSpecies.required = isOther;

        if (!isOther) {
            otherSpecies.value = "";
        }

        lifeStage.replaceChildren(
            new Option("Select life stage", "")
        );

        (stages[species.value] || []).forEach(stage => {
            lifeStage.add(
                new Option(stage, stage.toLowerCase())
            );
        });
    }

    function updateEditMicrochip() {

        const hasChip = microchip.value === "yes";

        chipGroup.hidden = !hasChip;
        chipNumber.required = hasChip;

        if (!hasChip) {
            chipNumber.value = "";
        }
    }

    species.addEventListener("change", updateEditSpecies);

    microchip.addEventListener("change", updateEditMicrochip);

    document.getElementById("cancelEditPetButton")
        .addEventListener("click", () => {
            editModal.close();
        });

    editPetForm.addEventListener("submit", event => {

        event.preventDefault();

        document.getElementById("editPetError").textContent =
            "Backend integration is pending.";
    });
}


// Clinical Profile Photo Preview

const petPhotoForm = document.getElementById("petPhotoForm");

if (petPhotoForm) {

    const photoModal = document.getElementById("petPhotoModal");
    const photoInput = document.getElementById("petPhotoInput");
    const preview = document.getElementById("petPhotoPreview");
    const placeholder = document.getElementById("petPhotoPlaceholder");
    const error = document.getElementById("petPhotoError");

    let previewUrl = null;

    function clearPhotoPreview() {

        if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
            previewUrl = null;
        }

        preview.removeAttribute("src");
        preview.hidden = true;
        placeholder.hidden = false;
    }

    photoInput.addEventListener("change", () => {

        clearPhotoPreview();

        error.textContent = "";

        const file = photoInput.files[0];

        if (!file) {
            return;
        }

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.type)) {

            error.textContent =
                "Please select a JPG, PNG or WebP image.";

            photoInput.value = "";
            return;
        }

        previewUrl = URL.createObjectURL(file);

        preview.src = previewUrl;
        preview.hidden = false;
        placeholder.hidden = true;
    });

    preview.addEventListener("error", () => {

        clearPhotoPreview();
        photoInput.value = "";

        error.textContent =
            "The selected image could not be opened.";
    });

    document.getElementById("cancelPetPhotoButton")
        .addEventListener("click", () => {
            photoModal.close();
        });

    photoModal.addEventListener("close", () => {

        clearPhotoPreview();
        petPhotoForm.reset();
        error.textContent = "";
    });

    petPhotoForm.addEventListener("submit", event => {

        event.preventDefault();

        error.textContent =
            "Backend integration is pending.";
    });
}
// Edit Clinical Record

const editClinicalForm = document.getElementById("editClinicalForm");

if (editClinicalForm) {

    const editModal = document.getElementById("editClinicalModal");
    const detailsModal = document.getElementById("clinicalDetailsModal");
    const editDate = document.getElementById("editVisitDate");
    const editError = document.getElementById("editClinicalError");

    const now = new Date();
    const localDate = new Date(
        now.getTime() - now.getTimezoneOffset() * 60000
    );

    editDate.max = localDate.toISOString().split("T")[0];

    document.getElementById("editClinicalButton")
        .addEventListener("click", () => {

            editError.textContent = "";

            const fields = {
                editClinicalRecordId: "clinicalDetailId",
                editClinicalPet: "clinicalDetailPet",
                editVisitDate: "clinicalDetailDate",
                editClinicalDiagnosis: "clinicalDetailDiagnosis",
                editClinicalTreatment: "clinicalDetailTreatment",
                editClinicalMedication: "clinicalDetailMedication",
                editClinicalNotes: "clinicalDetailNotes"
            };

            Object.entries(fields).forEach(([target, source]) => {

                const value = document.getElementById(source)
                    .textContent.trim();

                document.getElementById(target).value =
                    value === "—" ? "" : value;

            });

            const visitType = document
                .getElementById("clinicalDetailType")
                .textContent.trim();

            const typeSelect = document.getElementById("editVisitType");

            const matchingOption = Array.from(typeSelect.options)
                .find(option =>
                    option.value === visitType ||
                    option.textContent.trim() === visitType
                );

            typeSelect.value = matchingOption
                ? matchingOption.value
                : "";

            detailsModal.close();
            editModal.showModal();

        });

    document.getElementById("cancelEditClinicalButton")
        .addEventListener("click", () => {
            editModal.close();
        });

    editClinicalForm.addEventListener("submit", event => {

        event.preventDefault();

        editError.textContent =
            "Backend integration is pending.";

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

    document.getElementById("editWorkingHoursButton")
        .addEventListener("click", () => {

            validateWorkingHours();
            modal.showModal();

        });

    document.getElementById("cancelWorkingHoursButton")
        .addEventListener("click", () => {

            workingHoursForm.reset();

            days.forEach(day => {

                document.getElementById(day + "Open")
                    .dispatchEvent(new Event("change"));

            });

            error.textContent = "";
            modal.close();

        });

    workingHoursForm.addEventListener("submit", event => {

        event.preventDefault();

        if (validateWorkingHours()) {

            error.textContent =
                "Backend integration is pending.";

        }

    });

}


// Clinic Contact Number

const clinicContactForm = document.getElementById("clinicContactForm");

if (clinicContactForm) {

    const modal = document.getElementById("clinicContactModal");
    const phone = document.getElementById("clinicPhoneInput");
    const error = document.getElementById("clinicContactError");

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

        return valid;

    }

    document.getElementById("editClinicContactButton")
        .addEventListener("click", () => {

            const currentPhone = document
                .getElementById("clinicPhoneDisplay")
                .textContent.trim();

            phone.value = currentPhone === "—"
                ? ""
                : currentPhone;

            phone.setCustomValidity("");
            error.textContent = "";

            modal.showModal();

        });

    phone.addEventListener("input", validateClinicPhone);

    document.getElementById("cancelClinicContactButton")
        .addEventListener("click", () => {

            modal.close();

        });

    clinicContactForm.addEventListener("submit", event => {

        event.preventDefault();

        if (validateClinicPhone()) {

            error.textContent =
                "Backend integration is pending.";

        }

    });

}
// Shared Pawthy theme
const savedTheme = localStorage.getItem("pawthy_theme") || "light";
document.documentElement.setAttribute("data-theme", savedTheme);