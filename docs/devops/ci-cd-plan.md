# Pawthy CI/CD Plan

## 1. Objectives

- Automatically validate code changes before merging.
- Run Django tests on pushes and pull requests.
- Measure backend test coverage.
- Enforce a minimum test coverage threshold of 50%.
- Establish a foundation for future containerization and deployment.

## 2. Technology Stack

| Component | Technology |
|---|---|
| Backend | Django 6.1.4 |
| REST API | Django REST Framework 3.18.3 |
| Frontend | HTML, CSS, and JavaScript |
| Development Database | MySQL |
| Local and CI Test Database | SQLite |
| MySQL Driver | PyMySQL |
| Environment Configuration | python-dotenv |
| CI/CD Platform | GitHub Actions |
| Python Version in CI | 3.12 |
| Testing Framework | Django Test Framework |
| Code Coverage | Coverage.py |

## 3. Database Configuration

Pawthy supports both MySQL and SQLite.

Database selection is controlled by the DB_ENGINE environment variable:

- DB_ENGINE=mysql: Uses MySQL.
- Any other value or an unset variable: Uses SQLite.

The MySQL configuration requires the following environment variables:

- DB_NAME
- DB_USER
- DB_PASSWORD
- DB_HOST
- DB_PORT

The current CI workflow uses SQLite and does not require a MySQL server.

## 4. Continuous Integration

Workflow file: `.github/workflows/CI.yaml`

The workflow is triggered by:

- Pushes to the main and develop branches.
- Pull requests targeting the main and develop branches.

### Current CI Job: test

The current workflow performs the following steps:

1. Checks out the repository.
2. Sets up Python 3.12.
3. Installs project dependencies from requirements.txt.
4. Installs Coverage.py.
5. Runs Django tests with coverage measurement.
6. Enforces a minimum coverage threshold of 50%.
7. Generates a coverage.xml report.
8. Uploads the coverage report as a GitHub Actions artifact.

The commands executed by the workflow are:

```bash
pip install -r requirements.txt
pip install coverage
coverage run manage.py test
coverage report --fail-under=50
coverage xml
```

The CI job fails if a test fails or the coverage threshold is not met.

## 5. Code Coverage Configuration

Coverage settings are maintained in `.coveragerc`.

The configuration excludes:

- Database migration files.
- Test files.
- Virtual environment files.
- manage.py.
- Selected Django configuration files.

Coverage.py generates terminal and XML reports. The XML report is uploaded as a GitHub Actions artifact.

## 6. Branch Protection

The current GitHub Actions job is named `test`.

The `test` status check should be configured as a required status check for the main and develop branches.

Pull requests should not be merged until the required check passes.

The required status check must be selected in GitHub after the workflow has run successfully at least once.

## 7. Continuous Delivery and Future Improvements

The following features are planned but are not currently implemented in the CI workflow:

- Backend Docker image creation.
- Frontend Nginx containerization.
- Docker Compose integration.
- Publishing container images to GitHub Container Registry.
- Automated staging deployment.
- Production deployment using version tags.
- Manual production deployment approval.
- Deployment health checks and rollback mechanisms.
- Frontend linting.
- API specification validation.

## 8. Security

- Never commit `.env` files or production credentials.
- Use `.env.example` to provide placeholder configuration.
- Store production credentials in GitHub Actions secrets.
- Pass database credentials through environment variables.

## 9. Implementation Status

| Feature | Status |
|---|---|
| GitHub Actions CI | Implemented |
| Automated Django Tests | Implemented |
| Code Coverage Reporting | Implemented |
| 50% Coverage Threshold | Implemented |
| Coverage XML Artifact | Implemented |
| Required Status Check | To Be Configured / Verified |
| Docker Builds | Planned |
| GHCR Publishing | Planned |
| Staging Deployment | Planned |
| Production Deployment | Planned |
