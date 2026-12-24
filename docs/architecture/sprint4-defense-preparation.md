# Pawthy — final architecture defense notes (candidate)
Use this as speaking points, not a claim of final acceptance. Architecture and data flow are in [sprint4-final-integration.md](sprint4-final-integration.md).

## 90-second English opening
Pawthy is a single-clinic pet health portal with two authenticated roles and a public availability view. We use a layered modular monolith: HTML, CSS and JavaScript in the browser; Django and Django REST Framework for API, validation and authorization; a relational database for persistent, linked data. Our design separates owner-generated and veterinary clinical information. The backend, rather than the browser, enforces ownership and role permissions. The scheduling service uses exact time intervals and an atomic transaction to prevent overlaps and to keep appointment history consistent. In the Sprint 4 candidate we add durable account preferences, private image access, recoverable clinical deletion and owner-scoped notifications. The purpose is not to claim acceptance from code alone: test results, the exact integrated commit and the product owner's acceptance decision must agree.

## Likely questions and answers
1. **Why modular monolith instead of microservices?** One clinic, shared data, small team and transactional invariants. Django apps provide domain boundaries without deployment and distributed transaction overhead. Split services only if scaling needs justify it.
2. **Why REST/OpenAPI?** A language-independent contract lets browser and backend evolve in parallel. Payloads, errors, roles, date/time and resource scopes are explicit and reviewable.
3. **How do you stop an owner seeing another owner's pet?** Token authentication + API role enforcement + object query scoped by authenticated owner, not a client-supplied owner ID. Return 403 for disallowed roles and 404 for invisible objects. Test direct API calls, not only hidden buttons.
4. **How do you prevent overlapping appointments?** Minimum ten-minute duration, exact timestamp boundaries, weekly hours and blocked period checks. The singleton schedule row is locked during a database transaction; conflicting mutations are rejected, cancellation preserves history but releases occupancy. MySQL concurrency is still a separate verification gate.
5. **Why persistent notices, not just UI alerts?** Separate owner-scoped durable records mean a disconnected owner sees changes after re-login. The notice is written in the same successful appointment transaction; failures and no-ops produce no false notices. Read time is independent of appointment status.
6. **How are photos protected?** The candidate stores bounded, validated, re-encoded JPEG bytes in the database rather than a public upload directory. Backend checks owner and role before content, including direct URLs. Official photo belongs to vet workflow; personal gallery is owner-private. Database BLOB storage is simple for this MVP, but large-scale media would warrant private object storage.
7. **Why soft-delete?** Clinical history is audit-sensitive. Hide deleted records in normal queries, preserve the original data and deletion/restoration events, restore without creating a new record or cascading unrelated data.
8. **Difference between archive and deceased?** Archive is an owner visibility preference. Deceased is a veterinarian-managed clinical status. They are independent; the history is preserved and reminder visibility reflects lifecycle without marking a vaccine completed automatically.
9. **How do you count symptoms?** Distinct clinic-local dates per symptom, scoped to the pet and the date range. Two entries for the same symptom/day count once; no record is unknown, not healthy. The backend does not diagnose.
10. **How do you handle sessions?** Bearer token expiry and a first-login password gate. A successful password change revokes previous credentials; subsequent fresh sign-in uses the new password. Existing single active token policy remains. A delayed logout only revokes its own token. We do not claim that the PO's intermittent reported session defect has been reproduced.
11. **What changed after PO acceptance review?** Existing #77/#78 backend scheduling and analytics passed sampled PO checks; #82 also found owner loader/UI gaps. #89 addressed integration in main, and the new candidate fills missing persistence endpoints. Independent acceptance on a single synchronized build is required.
12. **What is still unverified?** UI integration, real MySQL locking/media behavior, full browser workflow, CI/SonarQube on the final candidate, canonical unknown-DOB/status rules, and PO acceptance. Say clearly what was tested locally rather than claiming "everything passes."

## Demonstration order
1. Context/container diagram (actors and data flow).
2. Role/object authorization and ERD boundaries.
3. Appointment update transaction and notice acknowledgement sequence.
4. Archive and clinical soft-delete independent state diagrams.
5. Current test evidence (count, environment, commit) and remaining release gates.
6. If asked about a design alternative, explain tradeoff and required validation rather than presenting unimplemented features as complete.
