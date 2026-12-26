# Pawthy · Sprint 4 regression matrix

**QA** Sıla Gevrek · **26 December 2026** · **Scope** [#82](https://github.com/HUARGE/Pawthy/issues/82) and the local change described in the [final report](sprint4-final-qa.md).

A pass covers only the stated assertion. Partial means that a test covers some of the criterion and the remaining work is identified. Open items require review. These statuses do not close GitHub issues or replace the PO decision. Test identifiers refer to the included execution index, the test files in the repository and the 20 browser tests.

| BUG | Result | Evidence and remaining boundary |
|---|---|---|
| 001 | Partial | The old password returns 401 in `test_password_and_tour`. Django covers failed-attempt lockout. Review wording in both portals. |
| 002–003 | Partial | Password and email validation have API coverage. Check localized browser feedback and duplicate messages manually in Turkish Edge. |
| 004 | Partial | `test_temporary_password_not_redisclosed` covers the API. Verify all edit success messages and modal reopening visually. |
| 005 | Partial | Django rejects weak or mismatched passwords. The browser accepts a valid replacement. Review the full policy hint. |
| 006 | Partial | `test_navigation_and_visibility` toggles both login fields. Inspect all change-password controls separately. |
| 007 | Pass | The success message appears, old password fails, replacement works and a second login retains tour completion. |
| 008 | Partial | Vet clinical and pet profile workflows pass. The suite enters some pages by URL. Review the full owner-list path, pet switching and transition flicker. |
| 009 | Pass | E2E-04 creates and edits a diary item, dismisses deletion, verifies retention, confirms deletion and verifies removal. |
| 010 | Partial | `pets.test_observation_statistics` covers distinct days, no-data, bounds, isolation and edits. Review chart readability and labels. |
| 011 | Partial | Browser tests assert readable reminder and appointment states. Review other profile, observation and clinical enums. |
| 012 | Partial | `test_layouts` checks page width with 240 unbroken characters in an owner record. Inspect other dialogs, spacing and dates. |
| 013 | Partial | `test_clinical_read_only_newest_first_and_soft_delete` covers ordering. Check same-date ties in both portals. |
| 014 | Partial | Empty appointments for owner B, populated data for owner A, injected HTTP 503 feedback and successful retry. Visual loading states require review. |
| 015–016 | Pass | Active feed includes +7, +1, today and overdue with matching text. +8, no due date, completed dose and foreign pet are absent. Color contrast is outside the automated assertion. |
| 017 | Partial | `test_catalogue_roles_and_manual_species` covers catalogue access. PO/veterinarian to confirm species coverage. |
| 018 | Pass | The vet API links a booster. The owner sees the previous dose in completed history only. |
| 019 | Pass | Signed-in owner opens the calendar and sees availability. Calendar data omits private identifiers. API rejects owner booking. |
| 020 | Pass | Updated time, cancelled appointment, two durable notices and isolation checked. API rejects owner mutation. |
| 021 | Pass | Django scheduling suite covers overlaps, adjacent intervals, blocks, rescheduling and rebooking. Four Node tests cover minute boundaries and clipping. |
| 022 | Pass for tested paths | Three archive-filter cycles complete without 401. The sign-out race is separately reproduced and fixed in the candidate. This does not establish the cause of the earlier incident. |
| 023 | Partial | Two themes, three widths, two pages and vet theme persistence pass. Calendar design and contrast need review. |
| 024 | Partial | Tab refresh checks the old “Coming in P1” placeholder. Review remaining visible wording across both roles. |

## Follow-up from the PO review

| Review items | Evidence | Next decision |
|---|---|---|
| UI-01–05 · #63, #67, #69 | Vet record lifecycle, photo and pet status paths pass. | Review header, back control, empty areas, transitions and dialog consistency against the handoff. |
| UI-06–07 · #64, #69 | Calendar access, owner tabs and restored care data pass. | PO to review scheduling flow and dashboard layout. |
| UI-08 · #69 | Owner notes persist. A personal photo survives refresh and can be deleted. Django checks isolation. Vet clinical photo is independently exercised. | Review preview presentation. |
| UI-09–10 · #66 | Diary CRUD and distinct-day calculations pass. | Review category grouping, graph scale and contrast. |
| UI-11–12 · #66, #69 | All five tabs survive refresh with Mia selected. Both portal links open in the same tab on ordinary clicks. | Multi-pet refresh and modifier clicks remain outside this sample. |
| UI-13 · #69 | Owner clinical page and vet dashboard fit 390, 768 and 1440 px in light and dark themes. | Review all remaining pages, dates, contrast and dialog boundaries. |

## Suggested acceptance walkthrough

1. Use a synthetic clinic with two owners. Confirm that the vet can switch owners and pets, and that each owner sees only their own records.
2. Reschedule one appointment, cancel another and link a vaccination follow-up. Open the owner portal, read both notices and verify history, current reminders and the calendar.
3. With a fresh account, change the password, sign in again, complete the tour and sign out during dashboard loading. Confirm that no unexpected expiry message appears.
4. Record the merged SHA, CI run, visual decisions, unresolved items and PO decision in #82. Keep the historical 17 and 22 December reports unchanged.
