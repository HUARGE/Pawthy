# Pawthy CI/CD Plan

## 1. Goals
- Automatically validate pull requests before merging.
- Run Django tests on pushes and pull requests.
- Measure backend test coverage.
- Enforce a minimum coverage threshold of 50%.
- Define a future path for containerization and deployment.

## 2. Technology Stack

| Component | Technology |
|---|---|
| Backend | Django 6.1.4 |
| REST API | Django REST Framework 3.18.3 |
| Frontend | HTML, CSS and JavaScript |
| Development database | MySQL |
| Local and CI test database | SQLite |
| MySQL driver | PyMySQL |
| Environment configuration | python-dotenv |
| CI/CD platform | GitHub Actions |
| Python version in CI | 3.12 |
| Test framework | Django Test Framework |
| Coverage | Coverage.py |

## 3. Database Configuration

Pawthy supports MySQL and SQLite.

Database selection is controlled by DB_ENGINE:
- DB_ENGINE=mysql: MySQL is used.
- Otherwise: SQLite is used.

MySQL connection variables:
- DB_NAME
- DB_USER
- DB_PASSWORD
- DB_HOST
- DB_PORT

The current CI workflow uses SQLite and does not require a MySQL server.

## 4. Continuous Integration

Workflow location: `.github/workflows/CI.yaml`

Triggers:
- Push to main and develop.
- Pull requests targeting main and develop.

### Current CI Job: test

1. Checks out the repository.
2. Sets up Python 3.12.
3. Installs requirements.txt.
4. Installs Coverage.py.
5. Runs Django tests with coverage.
6. Enforces a minimum coverage threshold of 50%.
7. Generates coverage.xml.
8. Uploads the coverage report as an artifact.

Commands:

```bash
pip install -r requirements.txt
pip install coverage
coverage run manage.py test
coverage report --fail-under=50
coverage xml
```

A failed test or coverage below 50% causes the CI job to fail.

## 5. Coverage Configuration

Coverage settings are maintained in `.coveragerc`.

The configuration excludes migrations, test files, virtual environments, manage.py and selected Django configuration files.

Coverage reports are generated in terminal and XML formats. The XML report is uploaded as a GitHub Actions artifact.

## 6. Branch Protection

The current CI job is named `test`.

The `test` check should be configured as a required status check for main and develop. Pull requests should not be merged until the required check passes.

Configure the check in GitHub after it has run successfully at least once.

## 7. Continuous Delivery and Future Improvements

The following features are planned and are not currently implemented in the CI workflow:

- Backend Docker image.
- Frontend Nginx container.
- Docker Compose integration.
- Publishing images to GitHub Container Registry.
- Automatic staging deployment.
- Production deployment from version tags.
- Manual production approval.
- Deployment health checks and rollback.
- Frontend linting and API specification validation.

## 8. Security

- Never commit `.env` or production credentials.
- Use `.env.example` for placeholder configuration.
- Store production secrets in GitHub Actions secrets.
- Provide database credentials through environment variables.

## 9. Implementation Status

| Feature | Status |
|---|---|
| GitHub Actions CI | Implemented |
| Automated Django tests | Implemented |
| Coverage reporting | Implemented |
| 50% coverage threshold | Implemented |
| Coverage XML artifact | Implemented |
| Required status check | To be configured/verified |
| Docker builds | Planned |
| GHCR publishing | Planned |
| Staging deployment | Planned |
| Production deployment | Planned |
