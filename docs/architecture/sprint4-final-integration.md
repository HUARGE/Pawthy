# Pawthy — Sprint 4 final integration candidate
**Technical Lead:** Efe Şen (Efesen10) · 24 December 2026
**Basis:** initially verified on upstream [main 5a94c0b](https://github.com/HUARGE/Pawthy/commit/5a94c0bc0c14324eda123662deab2d301ebbf274), which includes [#89](https://github.com/HUARGE/Pawthy/pull/89). The same backend changes were then applied separately against [develop d84bca9](https://github.com/HUARGE/Pawthy/commit/d84bca9f70155ee2f4e92632d193b34b448463c1) in [PR #90](https://github.com/HUARGE/Pawthy/pull/90) to exclude the eight owner frontend files already in main. See the [verification record](sprint4-candidate-verification.md) for the exact baselines.
**Status:** candidate backend implementation; **not** an integrated release, final acceptance decision or an approved assignment of work. [#82](https://github.com/HUARGE/Pawthy/issues/82) tested an earlier commit, not this candidate.

## 1. C4 system context
```mermaid
flowchart LR
  O["Pet owner<br/>Own pets, diary, notes, personal gallery, reminders and appointments"]
  V["Veterinarian / clinic administrator<br/>Owner/pet management, clinical history, vaccinations, manual scheduling"]
  P["Public visitor<br/>Privacy-safe availability and contact"]
  W["Pawthy Pet Health Portal<br/>Single-clinic web application"]
  O -->|"Authenticated HTTPS"| W
  V -->|"Authenticated HTTPS"| W
  P -->|"Public read-only"| W
```
The owner cannot book, cancel or reschedule appointments directly. No SMS, email, external calendar sync, automatic diagnosis or external payment service is implied.

## 2. C4 containers / deployment
```mermaid
flowchart TB
  B["Browser<br/>HTML/CSS/JavaScript; role-specific screens"]
  A["Django / Django REST Framework<br/>API v1; Bearer auth; serializers; RBAC"]
  DB[("Relational database<br/>MySQL target; SQLite development/test")]
  B -->|"HTTPS JSON / multipart request<br/>Bearer on protected routes"| A
  A -->|"Django ORM / transactions"| DB
  A -->|"JSON problem responses / authorized JPEG bytes"| B
```
The browser never connects to the database. Docker/Compose is the development launch path; production TLS, shared cache, body-size limits, durable DB volume/backup and MySQL concurrency still need deployment QA. Media is persisted transactionally inside bounded database binary fields for this small single-clinic candidate; the API streams only authorized content. No public MEDIA_URL, user-controlled filesystem path or unsigned media access. For scale, migrate to private object storage behind the same authorization boundary rather than changing public URLs silently.

## 3. Backend components (as implemented in candidate)
```mermaid
flowchart LR
  UI["Role-specific UI"]
  Auth["accounts<br/>Bearer auth, password gate, session lifecycle"]
  Pref["accounts.preferences<br/>Theme, guided tour, own phone"]
  Pet["pets<br/>Authorized identity, archive, notes, media"]
  Diary["pets.statistics<br/>Per-pet distinct-day analytics"]
  Rec["pets.lifecycle<br/>Clinical soft delete, restore, audit"]
  Vaccine["vaccinations<br/>Linked doses, due status, read state"]
  Sched["clinic.scheduling<br/>Weekly hours + blocked intervals + exact appointment validation"]
  Notice["clinic.notices<br/>Owner-only persistent notices"]
  DB[("Relational storage")]
  UI --> Auth
  Auth --> Pref & Pet & Diary & Rec & Vaccine & Sched & Notice
  Sched -->|"Successful material edit, same transaction"| Notice
  Pet -->|"Pet archive/clinical status affects reminder visibility"| Vaccine
  Pref & Pet & Diary & Rec & Vaccine & Sched & Notice --> DB
```

## 4. Logical data model
```mermaid
erDiagram
  USER ||--o{ PET : owns
  USER ||--o{ APPOINTMENT : owns
  USER ||--o{ APPOINTMENT_NOTICE : receives
  USER ||--o{ OBSERVATION : creates
  USER ||--o{ MEDICAL_RECORD : authors
  USER ||--o{ VACCINATION : authors
  USER ||--o{ RECORD_LIFECYCLE_EVENT : acts
  PET ||--o{ OBSERVATION : has
  PET ||--o{ MEDICAL_RECORD : has
  PET ||--o{ VACCINATION : has
  PET ||--o{ PERSONAL_PHOTO : owns
  PET ||--o| CLINICAL_PHOTO : has
  PET ||--o{ APPOINTMENT_PET : attends
  APPOINTMENT ||--|{ APPOINTMENT_PET : contains
  APPOINTMENT ||--o{ APPOINTMENT_NOTICE : generates
  MEDICAL_RECORD ||--o{ RECORD_LIFECYCLE_EVENT : audits
  VACCINATION o|--o{ VACCINATION : precedes
  USER {
    int id PK
    string owner_id UK
    string role
    string theme
    string tutorial_status
    boolean must_change_password
  }
  PET {
    uuid id PK
    int owner_id FK
    string clinical_status
    boolean archived_by_owner
    text personal_notes
    date date_of_birth
    string birth_date_accuracy
  }
  MEDICAL_RECORD {
    uuid id PK
    datetime deleted_at
    int deleted_by_id FK
    datetime restored_at
    int restored_by_id FK
  }
  RECORD_LIFECYCLE_EVENT {
    int id PK
    uuid record_id FK
    int actor_id FK
    string action
    datetime occurred_at
  }
  VACCINATION {
    uuid id PK
    date reminder_due_date
    string reminder_state
    datetime reminder_read_at
  }
  PERSONAL_PHOTO {
    uuid id PK
    uuid pet_id FK
    binary image
    datetime created_at
  }
  CLINICAL_PHOTO {
    int id PK
    uuid pet_id FK
    binary image
    datetime updated_at
  }
  APPOINTMENT_NOTICE {
    uuid id PK
    uuid appointment_id FK
    int owner_id FK
    string kind
    datetime starts_at
    datetime ends_at
    string status
    datetime created_at
    datetime read_at
  }
```
WeeklySchedule is a seeded singleton with recurring periods (JSON); CalendarBlock stores dated exceptions. AppointmentPet has a unique appointment/pet pair. The model above is a logical domain view, not a complete physical schema.

## 5. Scheduling + durable notice sequence
```mermaid
sequenceDiagram
  actor Vet
  participant API as Scheduling API
  participant DB as Database (transaction + schedule row lock)
  actor Owner
  Vet->>API: PATCH appointments/{id}
  API->>API: Validate role, payload, interval and owner/pet relation
  API->>DB: lock schedule; load appointment; verify allowed interval
  alt invalid or conflicting
    API-->>Vet: 409/422; no appointment change or notice
  else valid
    API->>DB: Persist appointment update & owner-visible change notice atomically
    DB-->>API: Commit
    API-->>Vet: 200 authoritative appointment
  end
  Owner->>API: GET me/appointment-notifications (own account)
  API->>DB: Owner-scoped query
  API-->>Owner: Notices + next_cursor
  Owner->>API: PATCH me/appointment-notifications/{id} read=true
  API->>DB: Lock own notice; persist read_at once
  API-->>Owner: 200 notice
```

## 6. Access and state transitions
```mermaid
stateDiagram-v2
  [*] --> ClinicalVisible
  ClinicalVisible --> SoftDeleted: Vet confirms DELETE
  SoftDeleted --> ClinicalVisible: Vet POST restore
  note right of SoftDeleted
    Hidden from ordinary owner and vet history.
    Deleted list is veterinarian-only.
    Audit event retained, no dependent data cascade.
  end note
```
```mermaid
flowchart LR
  PA["Pet archive: false"] <-->|"Owner PATCH archive"| PB["Pet archive: true"]
  CA["Clinical status ACTIVE"] <-->|"Vet PATCH clinical status"| CB["DECEASED or NO_LONGER_AT_CLINIC"]
  PA -. "Independent, no automatic clinical status change" .- CA
  PB -. "Archive suppresses only owner active reminder feed" .-> FR["Owner reminder visibility"]
  CB -. "Deceased suppresses active reminder" .-> FR
  RV["Vaccination reminder: active"] -->|"Linked follow-up"| RC["Completed"]
  RV -->|"Manual due removal / deceased view"| RD["Discontinued"]
  RV -. "Owner read timestamp (not completion)" .-> RR["Acknowledged"]
```

## 7. Quality and security design
- Authentication: first-login password gate enforced by backend. Login/password changes/reset serialize against the account row; single active token retained. Delayed logout revokes only the presented token so it cannot erase a replacement session. This is a concurrency hardening, not proof of the original archived-pets incident's root cause.
- Authorization: role permission classes plus owner-scoped pet/notice queries; unauthorized role -> 403, another owner's object -> 404. Owner notes and personal images never enter veterinary record or generic pet serialization.
- Data integrity: schedule singleton and DB transaction serialize mutations; no out-of-hours override; failed or no-op changes generate no appointment notice. Clinical audit remains immutable through ordinary API operations.
- Reminder read timestamps never modify medical completion state. New/reactivated due dates reset read acknowledgement. No time-based completion.
- Statistics: clinic-local inclusive date range; distinct calendar days per symptom; no records do not mean healthy. No changes to prior #66 arithmetic.
- User preference and onboarding persist on the account; no clinical changes. Existing browser-only onboarding history cannot safely be migrated into the database without product agreement.

## 8. Remaining validation / contract choices
- **Final integrated browser test and PO sign-off pending.** Main currently contains owner frontend corrections; this candidate intentionally doesn't overwrite the owner/vet UI or team branches. Frontend integration handoff is in [sprint4-backend-handoff.md](sprint4-backend-handoff.md).
- APIs for theme, photos, notes and archive follow the existing OpenAPI. New receipt, guided tour and contact routes follow the November 20 non-binding architect proposal; owner read acknowledgement is one-way and idempotent. Confirm with PO and API owner.
- Official image bytes require Bearer auth (fetch blob, not raw unauthenticated img URL). Confirm selected upload constraints. Single-clinic BLOB approach is a candidate design; review MySQL packet size and backups for deployment.
- Birthday flag is true only for an exact date in clinic-local time, active/non-archived pet. Existing required DOB and EXACT/ESTIMATED enum are kept; truly unknown DOB input and leap-day policy are not silently redefined. PO must reconcile canonical SRS.
- The existing appointment wire enum CONFIRMED/CANCELLED is retained; no elapsed-time-based completion. Canonical status mapping, media and onboarding migration require agreement.
- Issue #82 is still open. Neither release #88 nor merge #89 establishes acceptance. Synced develop, fresh QA, direct authorization, MySQL, frontend regression, SonarQube and new PO decision are required.
