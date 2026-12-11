# Sprint 3 P0 API handoff — Efe, 11 December 2026

Baseline: upstream develop d01664af04bf224cb79e6c63434122e5ba966c42, OpenAPI 0.7.0-sprint3-draft.1.
Initial implementation commit 18b7ef6: CI run 48805363872 reported 41 passing tests and 95% measured backend line coverage. See https://github.com/HUARGE/Pawthy/actions/runs/48805363872. The follow-up revision needs its own CI verification; the initial results are not evidence that the follow-up passes or that complete user stories are Done.

Base: /api/v1, no trailing slash. Use Authorization: Bearer <access_token>. Login and password change are provided by the existing accounts app. Password change invalidates the token; log in again. All new protected routes use the existing password-change gate, role permissions and object isolation.

| Method and route | Role | Response |
|---|---|---|
| GET /species | both | array of code/display_name/supports_predefined_vaccines |
| GET /symptoms | both | array of category/code/display_name |
| GET /pets | both | items/next_cursor; owner sees own pets |
| GET /pet-owners/{ownerId}/pets | vet | items/next_cursor |
| POST /pet-owners/{ownerId}/pets | vet | 201 Pet |
| GET /pets/{petId} | both | Pet |
| PATCH /pets/{petId} | vet | 200 Pet; partial veterinary fields |
| GET /pets/{petId}/observations | both | items/next_cursor, newest observed time first |
| POST /pets/{petId}/observations | owner | 201 Observation |
| PATCH /pets/{petId}/observations/{observationId} | creator owner | 200 Observation |
| DELETE /pets/{petId}/observations/{observationId} | creator owner | 204 |
| GET /pets/{petId}/medical-records | both | items/next_cursor, newest visit date first, no deleted records |

Example pet request: {"name":"Luna","species_code":"CAT","sex":"FEMALE","date_of_birth":"2024-01-01","birth_date_accuracy":"ESTIMATED","life_stage":"YOUNG_ADULT","microchip_status":"NO"}.
Use CAT: KITTEN/YOUNG_ADULT/MATURE_ADULT/SENIOR; DOG: PUPPY/YOUNG_ADULT/MATURE_ADULT/SENIOR; OTHER: JUVENILE/YOUNG_ADULT/ADULT/SENIOR. OTHER requires other_species_name. YES requires microchip_number; NO omits it. Breed optional.
Example diary request: {"observations":[{"category":"DIGESTIVE","symptom_code":"DIARRHEA"}],"notes":"Synthetic observation"}.
Use GET /symptoms as the catalogue. The _OTHER codes require custom_description. Omitted observed_at defaults to server time; use ISO 8601 with offset. Normal / No Concerns alone is accepted per OpenAPI (confirm against MVP wording with Product Owner); no symptoms may accompany it. Life-stage API code normalization and symptom catalogue codes are proposed implementation conventions; confirm with frontend and Product Owner.

List responses use limit/cursor (default 20, max 100), opaque next_cursor, and empty items with null cursor. GET /pets supports include_archived and clinical_status; observations support from_date/to_date in clinic time zone. IDs are generated UUID strings. 401 unauthenticated, 403 wrong role/password change required, 404 inaccessible or missing pet, 422 validation; use existing application/problem+json handler.

US-07 dependency: use pets.models.MedicalRecord for the veterinarian create endpoint; do not create a second clinical table. It stores veterinarian/pet references, visit_date/type, optional clinical fields and deleted_at. Vet write is assigned to Hüseyin and is not implemented here; the read endpoint works once records exist. The tests seed records directly. Coordinate integration with US-07 before claiming the demo is ready.

Not implemented here: pet archive/photos/personal details, observation statistics, medical record create/edit/delete/restore, vaccinations or other P1/P2 features. Owner must not modify clinical data; current protected list routes deny owner POST. Unimplemented routes are not working endpoints.

Run from repository root after checking requirements and creating a virtual environment:
```sh
python -m pip install -r requirements.txt
python manage.py makemigrations --check --dry-run
python manage.py migrate
python manage.py check
python manage.py test
python manage.py runserver
```
Follow-up CI, migration consistency, MySQL, and actual frontend browser/CORS behavior must be verified. Frontend currently has some calls to deferred routes: keep those controls disabled or explicitly handle unavailable features. Same-origin /api/v1 avoids cross-origin issues; if separate frontend server is used, agree on a restricted development proxy/CORS policy rather than enabling unrestricted access.

No existing account implementation, OpenAPI or frontend files were changed. No full SRS story is claimed Done.

## Frontend contract review (11 December)

Reviewed HUARGE/Pawthy feature/owner-frontend and feature/41-vet-frontend. The following are frontend-side changes, not changes to the API contract or to those branches.

- owner.js profile: use `p.date_of_birth` instead of `p.birth_date`; use `p.archived_by_owner` for archive state and `p.clinical_status` for clinical status. Do not represent all non-archived pets as ACTIVE. Use estimated-age labeling from birth_date_accuracy.
- owner.js symptom submit: each item must include category and symptom_code. When constructing each checkbox from GET /symptoms, store the item's category in a data-category attribute (or set checkbox.dataset.category = item.category). At submit use `const entry = { category: cb.dataset.category, symptom_code: cb.value };` and retain custom_description for Other. Do not omit category. Use ISO timestamp with offset, or omit observed_at when empty.
- owner.js clinical display: use reason_for_visit, clinical_findings, diagnosis, treatment, prescribed_medication, additional_clinical_notes; not chief_complaint or notes. Render user-provided text with textContent or HTML escaping instead of interpolating it into innerHTML. Distinguish empty successful list from failed HTTP requests.
- vet.js: registration submit is currently a placeholder and the Save button is disabled. Connect POST /pet-owners/{ownerId}/pets; send name, species_code, sex, date_of_birth, birth_date_accuracy, life_stage, microchip_status, conditional microchip_number and other_species_name, optional breed. The vet UI currently uses lowercase option values and incomplete life-stage lists. Send uppercase API enums; use the complete species-specific stage list above instead of ambiguous Adult for CAT/DOG.
- PATCH /pets/{petId} accepts only veterinary fields; IDs and archived_by_owner cannot change. Switching microchip_status to NO clears the number; changing species/life stage validates the resulting profile.
- PATCH observation accepts only supplied editable fields, then validates the merged state; created_at and creator remain immutable. DELETE returns 204, no JSON body.
- List APIs must follow next_cursor until null if the UI needs the complete list. Current owner list takes only the first page.
- Keep unimplemented archive/photos/personal-details/vaccination/appointment controls disabled for the P0 demo; do not present a failed API call as a successful empty state. Use same-origin API routing or a restricted development proxy. Do not add wildcard CORS or disable authorization.

Follow-up implementation includes 3 additional API operations (vet pet PATCH, owner observation PATCH/DELETE) and 4 additional API test methods, including real Bearer login, password-change token invalidation, date boundaries and same-time pagination, cross-pet/creator isolation, and merged-state validation. These extensions are within US-04/05 ownership and avoid photo/archive or P1/P2 scope; they do not change the agreed P0 minimum. Review/CI are still required.
