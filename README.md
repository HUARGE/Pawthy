# Pawthy

[![CI](https://github.com/HUARGE/Pawthy/actions/workflows/CI.yaml/badge.svg?branch=develop)](https://github.com/HUARGE/Pawthy/actions/workflows/CI.yaml)

Pawthy is a digital health record platform for pets, bringing vaccinations, veterinary visits, and medical history together in one place.

## Technology Stack

- Python 3.12 (CI environment)
- Django 6.1.4
- Django REST Framework 3.18.3
- MySQL and SQLite
- HTML, CSS and JavaScript
- GitHub Actions
- Coverage.py

## Prerequisites

- Python 3.12 or another compatible supported Python version
- Git
- MySQL Server (only if using MySQL)

## Local Installation

### 1. Clone the repository

```bash
git clone https://github.com/HUARGE/Pawthy.git
cd Pawthy
```

### 2. Create a virtual environment

Windows Git Bash:

```bash
python -m venv .venv
source .venv/Scripts/activate
```

### 3. Install dependencies

```bash
python -m pip install -r requirements.txt
python -m pip install coverage
```

### 4. Configure environment variables

```bash
cp .env.example .env
```

For local SQLite development, configure `.env`:

```env
SECRET_KEY=change-me
DEBUG=True
DB_ENGINE=sqlite
```

SQLite is used when DB_ENGINE is not set to mysql.

For MySQL, configure:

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

Make sure MySQL is running before using the MySQL configuration.

Never commit your actual `.env` file or production credentials.

### 5. Apply migrations

```bash
python manage.py migrate
```

### 6. Run the development server

```bash
python manage.py runserver
```

Application URL: http://127.0.0.1:8000/

## Running Tests

Run Django tests:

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

## Continuous Integration

GitHub Actions workflow: `.github/workflows/CI.yaml`

The workflow runs on pushes to main and develop and pull requests targeting these branches.

Pipeline steps:

1. Sets up Python 3.12.
2. Installs project dependencies.
3. Runs Django tests.
4. Measures code coverage.
5. Enforces the 50% coverage threshold.
6. Generates and uploads the coverage XML report.

## Documentation

- [Sprint 1 Project Report](docs/Pawthy_Sprint1_Team10-1.md)
- [CI/CD Plan](docs/devops/ci-cd-plan.md)
- [Contributing Guidelines](CONTRIBUTING.md)

## License

See the LICENSE file.
