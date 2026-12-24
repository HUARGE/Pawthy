# Sprint 4 final backend candidate — verification record
24 December 2026 · Efe's technical work · Candidate based on HUARGE/Pawthy main 5a94c0bc0c14324eda123662deab2d301ebbf274.

## Observed results (local, SQLite, normal Django password validators and hashers)
| Check | Result |
|---|---|
| Upstream snapshot integrity | 201/201 Git blob SHA-1 values matched |
| Pre-change Django tests, unmodified upstream main | 231/231 passed (175.213 s) |
| Candidate final full Django suite | 243/243 passed (67.682 s, parallel 4) |
| New targeted API tests | 12/12 passed (4.537 s before final backward compatibility tweak; covered again by final full suite) |
| Reminder compatibility regression | 8/8 passed after keeping owner read_at out of vet response |
| Existing calendar JS tests | 4/4 passed (node --test frontend/tests/calendar-intervals.test.cjs) |
| Django system check | no errors |
| makemigrations --check --dry-run | no changes detected |
| Fresh SQLite migrate | all migrations applied; synthetic fixture created |
| OpenAPI YAML | 43 paths, 66 unique operations, 365 local references resolved |
| Browser E2E | blocked: local Chromium wrapper points at missing /usr/lib/chromium/chromium; 0 executed. Not a successful test. |
| MySQL concurrency / CI / SonarQube / PO sign-off | not rerun / pending |

Commands: install requirements, python manage.py migrate --noinput, python manage.py test --parallel 4 --noinput, node --test frontend/tests/calendar-intervals.test.cjs. Environment had working Django 6.1.4, DRF 3.18.3, Pillow 13.0.0; package installed in project requirements. Original PO finding counts aren't replaced with automated-test numbers.

## Traceability / residual risk
| Package | Implementation / evidence | Pending |
|---|---|---|
| #64/S4-02,10 | Prior strict scheduling retained; transactionally durable owner-only notices, failed/no-op change assertions, read acknowledgement | Owner UI integration, MySQL locking, end-to-end PO review |
| #66/S4-04 | Existing statistics tests pass unchanged | Frontend charts, filters and role integration retest |
| #70/S4-08 | Old token invalid, new credentials accepted, archive filter stays valid; stale logout only revokes own token | Original incident not reproduced; browser stale-request and controlled expiry/lockout retest |
| #50/S4-03,15 | Owner-only reminder read, archive suppresses owner active feed separately, due change resets read, seven-day tests pass | PO/vet catalogue approval and complete UI/history |
| S4-09,14 | Notes, contact and separate photo routes; auth, role, owner isolation, image validation and replacement | UI fetch/authenticated blob integration; media limits and MySQL storage review |
| S4-11,12 | Saved per-account theme and first terminal guided-tour status; two owners and vet denial | Migrating old local-only tour completion cannot be inferred, UI across-device login/replay |
| S4-13 | Recoverable clinical records, audit events, idempotent delete/restore and no cascade | Vet confirmation, deleted-list UI and QA |
| S4-15,16 | Archive and clinical status independent; exact active nonarchived birthday only | Canonical truly unknown DOB representation/leap-day policy; UI greeting |

Final PO and QA acceptance must use one synced integrated commit. No historical report statuses were edited. Do not close #82 solely on these results. The branch must be compared against current develop after main synchronization; then split focused reviews or coordinate combined integration review. See architecture, handoff and defense notes for decisions and residual risks.

## 24 December closeout audit — PR #90
The backend changes were applied onto [develop d84bca9](https://github.com/HUARGE/Pawthy/commit/d84bca9f70155ee2f4e92632d193b34b448463c1), independently of the eight #89 frontend changes in main, and opened as [PR #90](https://github.com/HUARGE/Pawthy/pull/90). The initial PR commit `13f028ba80c3d5100fed818335ae8ef1862447f5` was 1 commit ahead and 38 files changed against develop. Its [GitHub Actions run](https://github.com/HUARGE/Pawthy/actions/runs/51583359384) passed 243 Django tests and reported 95% statement coverage (1902 statements, 89 missed). The local main-based combined candidate with #89 also passed 243 tests with the same coverage; all eight top-level frontend JavaScript files passed syntax checks. These are not browser/UI acceptance tests.

### Upgrade and edge-case review
- An isolated SQLite database was migrated from the unmodified develop schema with synthetic users, pets, clinical records, vaccinations, observations and appointments. All old-column values across 12 domain tables (18 rows) were preserved by the four candidate migrations; integrity_check and foreign_key_check passed, and new preference, deletion and reminder fields had the expected defaults.
- A corrupt PNG with a readable header and invalid IDAT checksum reproduced an uncaught Pillow SyntaxError. The follow-up catches this specific invalid-input error and returns the established 422 response; tests exercise both owner uploads and official-photo replacement without losing an existing photo. Added coverage for oversized/unsupported images, pixel limits, mismatched photo IDs and malformed resource IDs.
- OpenAPI check: 43 paths, 66 unique operation IDs, 365 local references resolved. All 66 documented path/method pairs resolve to Django view methods. This is a structural consistency check, not full independent schema validation.

### Delivery checklist against the PO's 16 work packages
This table is an implementation/verification handoff, not the PO's revised acceptance register or an individual assignment list. Sources: [#82](https://github.com/HUARGE/Pawthy/issues/82) and the repository's Sprint 4 Requirements Verification Report (22 December).

| Package | Backend / technical evidence | Remaining release gate |
|---|---|---|
| S4-01 / #63 navigation | Role/object isolation and pet-scoped routes tested. | Vet UI navigation, switch/refresh, duplicate-name and negative UI walkthrough. |
| S4-02 / #64 calendar / appointments | Prior #77 sampled PO pass; strict exact intervals, privacy and conflict tests. #89 main source invokes owner calendar and appointment loaders. | Synced owner/vet workflow on one commit, compact theme/layout, MySQL concurrency. |
| S4-03 / #50 vaccinations | Reminder window/status/history/link tests and owner read acknowledgement. | Owner UI read state, completed history retest, approved species-specific catalogue and custom input. Current predefined catalogue is Rabies only for cat/dog. |
| S4-04 / #66 analytics | #78 sampled functional pass; distinct local-day counts, period boundaries, empty and negative access tests. | UI charts and filters, read-only vet workflow, no stale data on navigation. |
| S4-05 / #67 clinical | Scoped chronological API, immutable owner access, soft-deleted exclusion. | Long text/date/label/modal/readability and empty/error states in both portals. |
| S4-06 / #68 auth | Real bearer login, password replacement, old-token rejection and new login; policy and lockout tests. | English/browser feedback and first-login UX, password reset/re-login walkthrough. |
| S4-07 / #69 responsive | No UI changes in #90. | Frontend owners validate both themes and 390/768/1440 px widths; reconcile designs and outstanding UX. |
| S4-08 / #70 sessions/drafts | Controlled archive-filter, expiry, delayed logout and password-change regressions. Original intermittent incident remains unconfirmed. | Redacted reproduction evidence and safe retry/draft behavior, browser stale requests/first-run tour. |
| S4-09 private notes/gallery/contact | Owner-scoped persisted notes and images, official mutation denial, contact normalization and negative cases. | Main #89 retains disabled notes/gallery form controls; connect API, authenticated image blobs, self-service phone. |
| S4-10 appointment notices | Atomic durable update/cancel records, no-op/failure and per-owner read tests. | #89 loads appointments but does not call the new notice endpoint; UI notification/list/read and actual re-login test. |
| S4-11 account theme | Account-scoped persistence with default LIGHT; multi-owner tests. | Main still uses browser-global localStorage theme; integrate GET/PATCH /me/theme on both roles and test across sessions. |
| S4-12 guided tour | Account terminal status, owner-only and first-login gate tests. | Main persists tour in localStorage; use /me/guided-tour, confirm older-account migration/replay policy and full steps. |
| S4-13 clinical soft-delete/restore | Vet-only deleted list, delete/restore audit and no cascade; owner-visible restoration tested. | Vet confirmation/deleted-history/restore UI, after-restart and PO walkthrough. |
| S4-14 official photo | Authenticated JPEG access, vet-only replacement/removal, corrupt image + limits tested. | Vet upload/replace/remove and owner secure image rendering; target DB storage/backup. |
| S4-15 archive/deceased | Independent lifecycle and owner/vet reminder visibility tests. | Main #89 archive handler exists but UI control remains disabled; UI restore/visibility/history/session acceptance. |
| S4-16 birthday | Exact date only, clinic-local calculation; estimated/archived/deceased negative tests. | UI greeting, canonical unknown-DOB/leap-day representation decision (current date required + EXACT/ESTIMATED). |

### Before final delivery
1. Obtain independent review of #90 and a green CI result for its latest head; do not treat an earlier run as verification of later edits.
2. Team synchronizes main/develop without dropping #89; UI implementers consume the new endpoint contracts. Retest the integrated revision, not isolated PRs.
3. Confirm canonical SRS and PO decisions: vaccine catalogue, unknown DOB/leap-day policy, old local-only tour status, appointment status terms and media limits. Do not silently expand scope.
4. Independent QA on real browser and target MySQL, including concurrent overlapping appointments and populated database upgrade; rerun SonarQube and record final release SHA, actual results and PO sign-off.

**Follow-up verification (local develop-based PR head candidate):** 245/245 Django tests passed (67.214 s, parallel 4, SQLite, normal password hashers); 4/4 calendar JavaScript tests passed. Statement coverage 96% (1901 statements, 77 missed; clinic notices and clinical lifecycle 100%, media 99%). System check and migration consistency check passed. These results include both new malformed-image regression tests. The previous GitHub CI run above is for the initial PR, so CI must run again after the follow-up commit.

**Combined candidate retest:** the follow-up backend changes were applied locally over main 5a94c0b including #89 (combined test tree `d05a4969af9bdb6e5204476766f03a1a23a5bc1b`), and 245/245 Django tests passed (62.034 s), 4/4 calendar JS tests passed, and all eight top-level frontend JavaScript files passed syntax checking. This verifies the combined backend and static JS only, not browser behavior. README launch URLs were checked through Django's local test client (landing, vet login, owner login: 200; root: expected 404); all relative documentation links resolve. The final README change is documentation-only.
