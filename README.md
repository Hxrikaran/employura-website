# Employura — Job Discovery Platform

Full-stack job discovery platform featuring a vanilla HTML/CSS/JavaScript frontend connected to a Node.js, Express, and MongoDB (Mongoose) backend with real-time Server-Sent Events (SSE) updates, JWT authentication, saved roles, application tracking, company profiles, and candidate profile management.

---

## Folder Structure

```text
employura website/
├── frontend/                  # Browser-side HTML, CSS, JavaScript, and static assets
│   ├── assets/                # Brand logos and favicon
│   ├── css/                   # Design tokens, base styles, layout, and auth stylesheets
│   ├── js/                    # API config, auth guard, shared utilities, and page controllers
│   ├── index.html             # Job discovery board & search
│   ├── company.html           # Company directory & profile pages
│   ├── saved.html             # Saved jobs page
│   ├── applications.html      # My Applications & tracking timeline
│   ├── profile.html           # Candidate profile & resume metadata
│   ├── login.html             # Sign in, registration, & password recovery
│   ├── dev-server.js          # Optional standalone static dev server (port 5173)
│   └── package.json
├── backend/                   # Node.js, Express, and MongoDB API server
│   ├── data/
│   │   └── jobs.json          # Initial seed data for empty MongoDB collections
│   ├── src/
│   │   ├── config/            # Environment loader, MongoDB connection, & seed script
│   │   ├── controllers/       # Route handlers (auth, jobs, companies, saved, applications, profile, notifications)
│   │   ├── middleware/        # JWT auth guards, input sanitization, & centralized error handler
│   │   ├── models/            # Mongoose schemas (User, Job, Application, CandidateProfile, JobReport, Notification)
│   │   ├── routes/            # Express API routers
│   │   ├── utils/             # SSE broadcast helper
│   │   ├── app.js             # Express app, CORS, Morgan logging, API routes, & frontend static hosting
│   │   └── server.js          # Server entry point
│   ├── .env.example           # Required backend environment variables template
│   └── package.json
├── package.json               # Root workspace scripts
├── .gitignore
└── README.md
```

---

## Environment Variables

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and configure:

| Variable | Description | Default / Example |
|---|---|---|
| `PORT` | HTTP port for the Express server | `3000` |
| `NODE_ENV` | Runtime environment (`development` or `production`) | `development` |
| `MONGO_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/employura` |
| `JWT_SECRET` | Secret key used to sign JWT tokens | `replace-with-a-secure-random-secret` |
| `JWT_EXPIRES_IN` | JWT token expiration window | `7d` |
| `CORS_ORIGIN` | Comma-separated allowed browser origins | `http://localhost:3000,http://localhost:5173` |
| `SEED_ON_EMPTY` | Seeds `backend/data/jobs.json` and demo user when collections are empty | `true` |
| `SMTP_HOST` / `SMTP_FROM` | Optional SMTP settings required for password recovery emails | *(unset)* |

### Frontend (`frontend/js/config.js`)

By default, the Express backend serves `frontend/` directly on the same origin (`API_BASE_URL = ""`).
If you host `frontend/` separately (for example via `npm run dev:frontend` on port `5173`), configure the API URL using either:
- `<meta name="employura-api-url" content="http://localhost:3000">` in HTML `<head>`, or
- `localStorage.setItem('employura_api_base_url', 'http://localhost:3000')` in the browser console.

---

## Setup & Running Locally

### 1. Install Dependencies

```bash
npm run install:all
```

*(On Windows PowerShell if script execution policy blocks `npm`, use `npm.cmd run install:all`.)*

### 2. Configure Environment Variables

```bash
cp backend/.env.example backend/.env
```

Update `MONGO_URI` and `JWT_SECRET` in `backend/.env`.

### 3. Start MongoDB

- **Local MongoDB Community Server:** Ensure `mongod` is running on `127.0.0.1:27017`.
- **Docker:** `docker run -d -p 27017:27017 --name employura-mongo mongo:7`
- **MongoDB Atlas:** Paste your `mongodb+srv://...` connection string into `MONGO_URI` in `backend/.env`.

### 4. Start the Backend (also serves the Frontend on port 3000)

```bash
npm start
# or with auto-reload during development:
npm run dev
```

Open `http://localhost:3000` in your browser. When `SEED_ON_EMPTY=true`, the server seeds the initial jobs from `backend/data/jobs.json` and creates a demo candidate account (`harish@employura.com` / `CraftSystems2026!`).

### 5. Optional: Run the Frontend Separately

```bash
npm run dev:frontend
```

This serves `frontend/` on `http://localhost:5173` (CORS is pre-configured in `backend/.env.example` for port `5173`).

---

## API Routes Summary

- `GET /api/health` — Server and MongoDB connection health check
- `POST /api/auth/register` — Register user and initialize `CandidateProfile`
- `POST /api/auth/login` — Authenticate user and issue JWT
- `GET /api/auth/me` — Fetch authenticated user *(Bearer token)*
- `POST /api/auth/logout` — Stateless sign-out acknowledgement
- `POST /api/auth/forgot-password` — Password reset request acknowledgement
- `GET /api/jobs` — Search, filter, sort, and paginate jobs
- `GET /api/jobs/stream` — SSE stream (`init`, `job_added`, `job_removed`)
- `GET /api/jobs/recommended` — Skill-matched active roles
- `GET /api/jobs/:id` — Single job detail
- `POST /api/jobs` — Publish new job listing (broadcasts via SSE)
- `POST /api/jobs/simulate` — Create simulated live opening (broadcasts via SSE)
- `PUT /api/jobs/:id` / `DELETE /api/jobs/:id` — Update/delete owned job *(Bearer token)*
- `POST /api/jobs/:id/report` — Report a job listing
- `GET /api/companies` / `GET /api/companies/:name` — Aggregated company listings
- `GET /api/saved-jobs`, `POST /api/saved-jobs/:jobId/toggle`, `DELETE /api/saved-jobs/:jobId`, `DELETE /api/saved-jobs` — Manage saved jobs *(Bearer token)*
- `GET /api/applications`, `POST /api/applications`, `PATCH /api/applications/:id`, `DELETE /api/applications/:id` — Submit and track applications
- `GET /api/profile`, `PUT /api/profile` — Read and update candidate profile & completion *(Bearer token)*
- `GET /api/notifications`, `PATCH /api/notifications/preferences`, `DELETE /api/notifications` — Notification preferences and activity *(Bearer token)*
