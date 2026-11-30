# STUDYFLOW — Installation Guide

STUDYFLOW is a student productivity web application built with Node.js, Express, SQLite, and a responsive vanilla JavaScript frontend. This guide explains how to download, install, run, and test the project locally.

## 1. Prerequisites

Install the following:

- **Node.js 20 or newer** (npm is included with Node.js).
- **Git** (recommended for cloning the repository).
- **Visual Studio Code** or another code editor.
- A modern web browser.

Verify your installation in a terminal:

```bash
node --version
npm --version
git --version
```

## 2. Download the project

Clone the repository:

```bash
git clone https://github.com/prashikgudade7-in/STUDYFLOW.git
cd STUDYFLOW
```

Alternatively, open the repository on GitHub, choose **Code → Download ZIP**, extract the archive, and open the extracted `STUDYFLOW` folder in VS Code.

## 3. Install dependencies

Open **Terminal → New Terminal** in VS Code and run:

```bash
npm install
```

This installs the packages declared in `package.json`, including Express, better-sqlite3, express-rate-limit, and pdf-parse.

## 4. Configure environment variables (optional)

The project includes an `.env.example` template. Copy it if you want to use it as a reference:

**Windows PowerShell**
```powershell
Copy-Item .env.example .env
```

**macOS / Linux**
```bash
cp .env.example .env
```

The application uses these environment variables:

| Variable | Default / example | Purpose |
|---|---|---|
| `PORT` | `3000` | Local server port |
| `NODE_ENV` | `development` | Runtime environment |
| `APP_ORIGIN` | `http://localhost:3000` | Expected browser origin |
| `TRUST_PROXY` | Empty | Optional trusted proxy configuration |
| `STUDYFLOW_DB_PATH` | `data/studyflow.db` | SQLite database path |

**Important:** Node.js does not automatically load a `.env` file. To run with values from that file, use Node's environment-file option:

```bash
node --env-file=.env server.js
```

For a standard local run, the default settings work without creating a `.env` file. Do not commit real secrets or credentials.

## 5. Start STUDYFLOW

For development (automatically restarts when server files change):

```bash
npm run dev
```

For a normal run:

```bash
npm start
```

When the server starts, open:

**http://localhost:3000**

Keep the terminal running while using the application. To stop the server, press **Ctrl + C**.

## 6. Database setup

STUDYFLOW uses SQLite through `better-sqlite3`. The database and required tables are initialized by the application. By default, the database is stored at:

```text
data/studyflow.db
```

The database contains local account, session, study-record, and challenge data. Keep a backup before deleting or replacing it. The repository does not include your personal database.

## 7. Run the automated tests

Run the project's Node.js test suite:

```bash
npm test
```

The tests use temporary test data; see `docs/TESTING_REPORT.md` for the project's testing notes.

## 8. Troubleshooting

| Problem | What to try |
|---|---|
| `node` or `npm` is not recognized | Install Node.js 20+ and reopen the terminal. |
| Port 3000 is already in use | Stop the other process or set a different `PORT` environment variable. |
| Dependency installation fails | Check your internet connection, Node.js version, and npm output; then retry `npm install`. |
| Native SQLite package fails to install | Use a supported Node.js 20+ release and retry `npm install`. |
| Browser cannot connect | Confirm the server is running and visit `http://localhost:3000`. |
| API requests return an origin error | Make sure the browser address matches `APP_ORIGIN` exactly, including the port. |

## 9. AI and privacy notes

The AI interface includes multiple provider integrations. Provider connection tests and student-data AI requests are subject to the approval controls documented in `docs/AI_PROVIDER_APPROVAL_REGISTER.md`. A provider API key is not required for the core account, dashboard, challenge, notification, or PDF workflows.

Review the project's privacy, security, and prototype documentation before using it with real student information. This repository is intended for local prototype demonstration and is not a ready-to-deploy public production service.

## Project documentation

- `docs/SYSTEM_ARCHITECTURE.md` — application architecture.
- `docs/PROTOTYPE_DEMO_GUIDE.md` — demonstration walkthrough.
- `docs/TESTING_REPORT.md` — test notes.
- `docs/SECURITY_DOCUMENTATION.md` — security considerations.
- `docs/AI_PROVIDER_APPROVAL_REGISTER.md` — AI approval status.

---
**STUDYFLOW** — Plan smarter, learn consistently, and track your progress.
