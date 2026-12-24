# Pawthy

[![CI](https://github.com/HUARGE/Pawthy/actions/workflows/CI.yaml/badge.svg?branch=develop)](https://github.com/HUARGE/Pawthy/actions/workflows/CI.yaml)

Pawthy is a digital health record platform for pets. It brings vaccination records, veterinary visits, and medical history together in one place.

## Technology Stack

- Python 3.12 (CI environment)
- Django 6.1.4
- Django REST Framework 3.18.3
- MySQL and SQLite
- HTML, CSS, and JavaScript
- GitHub Actions
- Coverage.py

## Prerequisites

- Python 3.12 (recommended to match the CI environment)
- Git
- MySQL Server (only if using MySQL)

## Run with Docker (recommended)

Requires Git and Docker Desktop (running). No local Python or MySQL is needed.

```bash
git clone https://github.com/HUARGE/Pawthy.git
cd Pawthy
docker compose up --build -d
```

Open http://localhost:8000/frontend/index.html for the landing page, or use the role-specific login pages:

- Veterinarian: http://localhost:8000/frontend/vet-login.html
- Pet owner: http://localhost:8000/frontend/login.html

The root URL (`/`) returns 404 because no page is mapped to it. Database migrations run automatically. On a fresh, empty development database, provision the initial veterinarian account once with the following command (enter the password interactively):

```bash
docker compose exec web python manage.py create_vet vet@example.test
```

Then sign in as the veterinarian and create an owner account through the veterinarian portal. The owner uses the generated Owner ID and temporary password, and must replace that password on first login. Do not reset an existing database merely to prepare a demonstration.

| Task | Command |
|---|---|
| Check status | `docker compose ps` |
| View logs | `docker compose logs -f web` |
| Run tests | `docker compose exec web python manage.py test` |
| Stop (keeps data) | `docker compose down` |
| Stop and delete all volumes | `docker compose down -v` |

The credentials in `docker-compose.yml` are for local development only.

## Local Installation

### 1. Clone the Repository

```bash
git clone https://github.com/HUARGE/Pawthy.git
cd Pawthy
```

### 2. Create and Activate a Virtual Environment

For Windows Git Bash:

```bash
python -m venv .venv
source .venv/Scripts/activate
```

### 3. Install Dependencies

```bash
python -m pip install -r requirements.txt
python -m pip install coverage
```

### 4. Configure Environment Variables

Create a local environment file:

```bash
cp .env.example .env
```

For local SQLite development, use the following configuration in `.env`:

```env
SECRET_KEY=change-me
DEBUG=True
DB_ENGINE=sqlite
```

SQLite is used whenever DB_ENGINE is not set to mysql.

To use MySQL, configure `.env` as follows:

```env
SECRET_KEY=your-secret-key
DEBUG=True
DB_ENGINE=mysql
DB_NAME=pawthy
DB_USER=root
DB_PASSWORD=your-database-password
DB_HOST=localhost
DB_PORT=3306
```

Make sure the MySQL server is running before using the MySQL configuration.

Never commit your actual `.env` file or production credentials.

### 5. Apply Database Migrations

```bash
python manage.py migrate
```

### 6. Start the Development Server

```bash
python manage.py runserver
```

Open http://127.0.0.1:8000/frontend/index.html (the root URL returns 404). If this is a fresh database, provision the initial veterinarian account once with `python manage.py create_vet vet@example.test` and follow the role-specific onboarding steps above.

## Running Tests

Run the Django test suite:

```bash
python manage.py test
```

Run tests with coverage:

```bash
coverage run manage.py test
coverage report
coverage xml
```

The CI pipeline enforces a minimum coverage threshold of 50%.

The calendar JavaScript unit tests can also be run locally with Node.js installed:

```bash
node --test frontend/tests/calendar-intervals.test.cjs
```

For a release candidate, run migrations against a backup or synthetic populated database, verify both portal workflows in a browser, and repeat tests with the target MySQL configuration. The CI Django test result alone does not establish final product acceptance.

## Continuous Integration

GitHub Actions workflow: `.github/workflows/CI.yaml`

The workflow runs on pushes to the main and develop branches and on pull requests targeting these branches.

The pipeline:

1. Sets up Python 3.12.
2. Installs project dependencies.
3. Runs Django tests.
4. Measures code coverage.
5. Enforces the 50% coverage threshold.
6. Generates and uploads the coverage XML report.

## Documentation

- [Sprint 1 Project Report](docs/sprint-reports/Pawthy_Sprint1_Team10-1.md)
- [Sprint 4 Architecture](docs/architecture/sprint4-final-integration.md)
- [Sprint 4 Backend Handoff](docs/architecture/sprint4-backend-handoff.md)
- [Sprint 4 Verification and Delivery Checklist](docs/architecture/sprint4-candidate-verification.md)
- [Sprint 4 Architecture Defense Preparation](docs/architecture/sprint4-defense-preparation.md)
- [OpenAPI contract](api/openapi.yaml)
- [CI/CD Plan](docs/devops/ci-cd-plan.md)
- [Contributing Guidelines](CONTRIBUTING.md)

## License

See the LICENSE file for license information.
