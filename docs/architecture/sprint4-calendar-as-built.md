# Sprint 4 — Calendar API and architecture handoff

> **24 December candidate:** durable appointment notices are now implemented in the local final integration candidate. See [final architecture and transaction sequence](sprint4-final-integration.md); this #64 handoff remains historical.

**Technical lead review:** Efe · 2026-12-19 · Issue [#64](https://github.com/HUARGE/Pawthy/issues/64)

**Base:** [develop 892a628](https://github.com/HUARGE/Pawthy/commit/892a628a8901af694b85d258ff8f056ed0b12c02), which includes PRs #71–76. This document describes the proposed #64 patch on that base, not a final release/acceptance. The 17 December [strict scheduling ADR](../adr/0001-sprint4-strict-scheduling.md) supersedes the historical out-of-hours warning/override in the Sprint 2 architecture and UML sequence 2.

## C4 component update (as implemented in this patch)

```mermaid
flowchart LR
  O[Owner / public view] -->|GET availability/calendar| P[PublicCalendarView]
  V[Vet availability and appointment UI] -->|GET veterinarian/calendar| C[VetCalendarView]
  V -->|POST/PATCH appointments| A[Appointment service]
  V -->|PUT schedule; POST/PATCH/DELETE blocks| B[Schedule & block service]
  O -->|GET appointments, authenticated| R[Owner-scoped appointment query]
  A --> L[WeeklySchedule singleton lock]
  B --> L
  P --> I[Shared exact interval sweep]
  C --> I
  L --> I
  I --> D[(Weekly periods, busy blocks, confirmed appointments)]
  A --> D
  B --> D
  R --> D
```

## UML sequence — create / reschedule

```mermaid
sequenceDiagram
    actor Vet
    participant UI as Vet calendar/form
    participant API as Protected scheduling API
    participant DB as DB and schedule lock
    Vet->>UI: Select owner/pets and exact start/end
    UI->>API: POST /appointments or PATCH /appointments/{id}
    API->>API: Vet role, password gate, payload validation
    API->>DB: Begin transaction; lock singleton schedule
    API->>DB: Resolve owner and active pets; read schedule, blocks and confirmed appointments
    alt Outside working hours, blocked or overlapping
        API-->>UI: 409 application/problem+json, no mutation
    else Valid interval (10 minutes minimum)
        API->>DB: Persist change atomically; commit
        API-->>UI: 201 or 200 appointment
    end
    UI->>API: Refresh authoritative interval and appointment reads
    API-->>UI: Exact intervals; private event details only to vet
```

Cancellation PATCH retains the cancelled appointment and releases occupancy. Reconfirmation revalidates. No override, online owner booking, automatic generation or external notifications. Appointment status wire values remain CONFIRMED/CANCELLED. Mapping to SRS Scheduled/Completed/Canceled needs a PO/API-owner decision; elapsed time alone must not silently assert clinical completion. S4-10 durable in-app notices are approved but not mounted, and are not part of this #64 patch.

## Calendar projection

- API uses half-open ranges with offsets in Europe/Istanbul. Effective precedence: confirmed appointment/BUSY block > recurring working hours > CLOSED. AVAILABLE blocks never extend recurring hours.
- The vet hour grid intersects each returned interval with each 60-minute cell. Segments retain actual status and start/end; an 11:30–12:00 appointment does not turn 11:00–11:30 into BUSY. Partial opening and closing hours remain separate.
- Only AVAILABLE segments fitting at least ten whole minutes can seed an appointment; the link passes date, start, and an end inside the selected segment. The backend remains authoritative and rechecks a possibly stale slot. Minute-only inputs round inward, and midnight does not become a next-day appointment.
- Configured block events are distinguished from effective intervals; existing historic AVAILABLE blocks outside weekly hours are not deleted.
- Owner appointments and reminders are a separate owner-frontend integration task. The public calendar is read-only and does not require a bearer token. No other client's information may be included.

Example: weekly opening 09:15–12:45, confirmed appointment 11:30–12:00:

| Interval | Effective status |
|---|---|
| 09:00–09:15 | CLOSED |
| 09:15–11:30 | AVAILABLE |
| 11:30–12:00 | BUSY |
| 12:00–12:45 | AVAILABLE |
| 12:45–13:00 | CLOSED |

## Verification and handoff

- `clinic/test_scheduling.py`: exact partial-hour interval agreement, blocked/overlapping behavior, legacy AVAILABLE record preservation, continuous adjacent periods, rejected reschedule preserving data/owner session, cancel/rebook, owner isolation and no booking permissions.
- `frontend/tests/calendar-intervals.test.cjs`: four pure-JavaScript interval tests, including precise partial/split hours and inward minute rounding.
- Run `python manage.py test clinic.test_scheduling`, `python manage.py test`, `node --test frontend/tests/calendar-intervals.test.cjs`, `node --check frontend/js/vet.js`.
- Full browser/E2E and MySQL concurrency require the isolated team environment. Local browser launch was blocked by missing Chromium executable; download was unavailable. No UI E2E pass, SonarQube result, CI pass or PO acceptance is claimed.

This patch addresses AC-02.2/03/07 infrastructure and a portion of AC-02.1/06. AC-02.4/05 and final responsive/manual acceptance remain dependent on owner UI, notices and independent review. Keep #64 open until all acceptance criteria are demonstrated.

**Local execution, 19 December (SQLite):** full Django suite 227 passed; 95% backend statement coverage (1,446 statements, 69 missed). Targeted scheduling suite 11 passed; JavaScript interval tests 4 passed; Django migration check produced no changes; YAML parses and JS syntax checks passed. Test results relate to this patch and pinned baseline; final team CI is pending.
