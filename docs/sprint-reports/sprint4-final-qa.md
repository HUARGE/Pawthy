# Pawthy · Final QA report

**SENG 321 · Team 10** | Sıla Gevrek · Quality Assurance | 26 December 2026

**Recommendation — ready for code review.** The automated checks passed on the local candidate. Final release approval remains with the Product Owner after integration and review of the remaining visual criteria.

## Build and results

Baseline [develop at b4ad0d2](https://github.com/HUARGE/Pawthy/commit/b4ad0d27909b3c968dc4dc7022b2885e6b3d07e7) includes PRs #92, #93 and #94. This follow-up to [#82](https://github.com/HUARGE/Pawthy/issues/82) preserves the earlier QA and PO reports. The backend was unchanged. The final browser run used the baseline with the local logout change in `frontend/js/auth.js` and the accompanying E2E files.

| Suite | Passed / run | Failed | Skipped | Run time |
|---|---:|---:|---:|---:|
| Django · SQLite | 245 / 245 | 0 | 0 | 315.414 s |
| Django · MySQL 8.4.13 | 245 / 245 | 0 | 0 | 377.917 s |
| Playwright · Chromium · SQLite | 20 / 20 | 0 | 0 | 122.072 s |
| Node · calendar intervals | 4 / 4 | 0 | 0 | 0.740 s |

**269 distinct tests, 514 executions.** The same 245 Django tests ran on both databases. Counts exclude exploratory runs and retries. The Django suite includes 78 accounts, 19 clinic, 112 pets and 36 vaccination tests. These include the four existing Sprint 4 API integration tests and six acceptance tests. Each is counted once per database.

Django system checks found no issues. The migration drift check found no changes. Both clean databases migrated successfully. Local coverage.py statement coverage on the MySQL run was **96%** under the repository configuration. This is a Python measurement. It does not measure browser coverage.

[Execution index](sprint4-test-results.csv) · [Regression matrix and manual follow-up](sprint4-regression-matrix.md)

## Release risks from #82

| Scenario | Observed result on the candidate |
|---|---|
| R-01 · reminders | The owner received HTTP 200 and saw four active items. +7 and +1 days displayed Upcoming, day 0 Due Today and day −1 Overdue. +8 days, no due date and another owner's vaccine were absent. A linked previous dose moved to completed history. |
| R-02 · appointments | The vet fixture created two visits through the API, rescheduled one to 11:00–11:30 and cancelled the other. Owner A saw the new end time, statuses and both notifications after reload. Vet-only notes were absent. Owner B saw an empty list. Django also verified 403 for owner booking and changes and 404 for a foreign appointment. |
| R-03 · calendar | The signed-in owner opened Appointments & Clinic Calendar. The calendar returned 200 and displayed availability without pet names, owner IDs or vet notes. Django and Node verified schedule restrictions and minute boundaries. |
| R-04 · password and session | A fresh account signed in by owner ID with a temporary password (200), changed it (204), saw confirmation, received 401 for the old password and 200 for the replacement. The tour supported Next, Back and Finish. After logout (204) and another login, completion persisted and Help reopened the tour. Three archive on/off cycles returned six 200 responses. |

The browser suite also exercises forced HTTP 503 responses for the reminder and appointment feeds. Both show explicit errors and recover on retry. These two fault injections are intentional. Normal data flows use the local Django service. The schedule and booster fixtures use Django REST Framework's authenticated test client. The fixture does not exercise the vet scheduling form.

## Defect found during QA

**Intentional sign-out could display a false expiry alert.** The first nine-test browser run passed eight tests. A rapid sign-out returned 204 while pending dashboard requests returned 401 and the browser reported an aborted navigation. An isolated retry passed. A controlled regression then delayed a real pet request until the server had revoked the session and held back the logout response. The baseline displayed an alert. This identifies a reproducible sign-out race without attributing the original archive-filter incident to it.

The candidate starts the logout request while the current token is available, clears the local session immediately and avoids redirecting over a replacement login. The controlled test now verifies a 204 logout, a 401 late response, no alert, no stored session token and the login screen. Regular sign-out also passed. The deliberate 401s in the test output are expected. The local server also logged a closed browser connection during the injected-error test. The recovery assertions passed.

## Reproduction

Python 3.12.16, Django 6.1.4, SQLite 3.55.0, MySQL Community 8.4.13, Playwright 1.62.0, Chromium 158.0.8127.0 headless and Node 24.24.0. Run from the project root in a clean test environment. Use a dedicated database account for MySQL with permission to create and drop the Django test database.

```sh
python -m pip install -r requirements.txt playwright==1.62.0 coverage==7.18.0
python -m playwright install chromium
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test -v 2
node --test frontend/tests/calendar-intervals.test.cjs
python e2e/run_final.py
```

Leave DB_ENGINE unset for SQLite. For the second Django run, set DB_ENGINE=mysql and provide DB_NAME, DB_USER, DB_PASSWORD, DB_HOST and DB_PORT for an empty disposable schema. Run the following commands in that environment.

```sh
python manage.py migrate
python -m coverage run manage.py test -v 2
python -m coverage report --fail-under=50
```

The E2E runner always uses temporary SQLite storage. It generates credentials, seeds synthetic accounts, starts a local server on port 8001 and removes the temporary database on exit. Leave that port free. CHROMIUM_PATH can point to an installed Chromium executable, as used in this run. QA_SCREENSHOTS optionally selects an output directory for layout evidence.

## Sign-off boundary

The layout sample covered the owner clinical tab with long text and the vet dashboard in light and dark themes at 390, 768 and 1440 px. It checks horizontal overflow only. The [matrix](sprint4-regression-matrix.md) lists the remaining visual, catalogue and browser checks. No new GitHub CI or SonarQube decision is claimed. The team should review the logout change, rerun on the merged SHA, attach CI and current quality-gate evidence, then record the PO decision in #82.
