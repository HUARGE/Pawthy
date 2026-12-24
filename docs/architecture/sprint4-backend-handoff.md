# Sprint 4 backend → frontend handoff (candidate)
**Baseline:** originally verified against main 5a94c0b (including #89); equivalent backend-only changes are now open in [#90](https://github.com/HUARGE/Pawthy/pull/90) against develop d84bca9. Team synchronization of main into develop remains required for the combined acceptance build.
**Implementation scope:** Python/Django, models/migrations, OpenAPI, regression tests. No team UI rewrite or upstream merge. Full scope: [#82](https://github.com/HUARGE/Pawthy/issues/82), [#64](https://github.com/HUARGE/Pawthy/issues/64), [#66](https://github.com/HUARGE/Pawthy/issues/66), [#70](https://github.com/HUARGE/Pawthy/issues/70), [#50](https://github.com/HUARGE/Pawthy/issues/50).
All paths below are under /api/v1; send Bearer token on protected calls and handle standard 401/403/404/422 problem responses.

| Scope | API | Request/response and UI integration |
|---|---|---|
| S4-09 private notes | GET/PATCH /pets/{petId}/personal-details | PATCH {personal_notes: string}, max 10k characters; response same. Owner-only. Enable form once integrated; retain notes during tab switch. |
| S4-09 gallery | GET/POST /pets/{petId}/photos; GET/DELETE /pets/{petId}/photos/{photoId} | List array of {id,pet_id,image_url,created_at}; upload multipart **image**; DELETE 204. Images are normalized JPEG; fetch with Bearer. Other owners and veterinarian denied. |
| S4-09 phone | PATCH /me/contact | {phone_number: string}, normalized; stable owner ID. Owner-only. |
| S4-10 notices | GET /me/appointment-notifications; PATCH /me/appointment-notifications/{noticeId} | {items,next_cursor}, fields id,appointment_id,kind UPDATED/CANCELLED, starts_at,ends_at,status,created_at,read_at. PATCH {read:true}; repeated acknowledgement retains timestamp. No creation notice or vet-only note notice. |
| S4-11 theme | GET/PATCH /me/theme | {theme:"LIGHT"} or {theme:"DARK"}. Both roles. On authenticated load, server preference is authoritative; convert to lowercase data-theme value. |
| S4-12 tour | GET/PATCH /me/guided-tour | GET {status:"NOT_STARTED"/"COMPLETED"/"SKIPPED"}; PATCH terminal state only. Show first-run when status NOT_STARTED after password gate. Help replay does not PATCH/reset terminal state. |
| S4-13 clinical deletion | DELETE /pets/{petId}/medical-records/{recordId}; GET /pets/{petId}/medical-records/deleted; POST /pets/{petId}/medical-records/{recordId}/restore | Vet-only confirmation and deleted/history view. 204 delete, 200 restore. Paginated deleted list includes deleted_at and deleted_by_id; normal history excludes deleted. Owner read-only. |
| S4-14 official photo | GET/PUT/DELETE /pets/{petId}/clinical-photo | GET authorized JPEG for vet and own owner; vet multipart PUT {image}, response Pet with clinical_photo_url. DELETE 204 resets placeholder. Owner cannot mutate. |
| S4-15 Archive | PATCH /pets/{petId}/archive | {archived:true/false}; response Pet. Owner-only. GET /pets?include_archived=true includes archived. Vet still sees personally archived pet. Clinical status separate, changed only by existing vet PATCH /pets/{petId}. |
| S4-03 / S4-15 reminder acknowledgement | PATCH /vaccination-reminders/{reminderId}/read | {read:true}; response reminder with read_at, status unchanged. Due update resets read flag, no double-completion. |
| S4-16 birthday | Existing Pet response field birthday_today | Boolean; true only exact birthday, clinic-local date, active and not archived. Show greeting based on returned flag. Do not invent a date if estimated/unknown. |

### Media example
The image URLs do not contain credentials. The browser must use an authenticated blob fetch and release object URLs on switch/logout. Keep the request bound to selected pet/account context; ignore or abort obsolete responses. Example (illustrative, not inserted into teammate's UI):

```js
const response = await fetch(`/api/v1/pets/${encodeURIComponent(petId)}/photos/${encodeURIComponent(photoId)}`, {
  headers: { Authorization: `Bearer ${getToken()}` },
  cache: "no-store",
  signal: abortController.signal
});
if (!response.ok) throw new Error("Could not load photo");
const url = URL.createObjectURL(await response.blob());
// Assign only if same selected pet/account. Keep the URL for cleanup.
imageElement.src = url;
// on replacement, tab/pet change, logout or teardown: URL.revokeObjectURL(url).
```

### Session guidance
Change-password success is 204 and invalidates the old token intentionally. Clear local session, show confirmation, sign in again using the **new** password and Owner ID. A 401 from an obsolete request must not clear a newer token; #89 already checks request token equality in api.js. Preserve generic login errors, lockout and expiry. Single active token per account remains the existing policy (a new login intentionally replaces the old token); no claim that the tester's specific incident has been reproduced.

### Integration gate
1. Team lead reconciles main/develop. No developer should rebuild on stale develop and overwrite #89.
2. Review #90, install requirements, and run migrations on the integrated branch. Check the current base and review the backend packages independently before merging.
3. Owner/vet UI developers connect the above endpoints, preserve owner-vet access boundaries, show loading/error/empty states, and validate stale responses.
4. QA tests on one commit: two owners, fresh account, media direct URLs, failed appointment/no-op mutations, archive/deceased, read vs completion, deletion/restore, both themes and viewports, cross-session preference/tour.
5. Release requirement remains PO sign-off and independent QA. Candidate tests cannot substitute for final browser or MySQL concurrency verification.
