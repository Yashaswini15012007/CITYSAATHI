# CitySaathi

**Your city may be new, but travelling shouldn't be difficult.**

CitySaathi is a full-stack student travel companion web application built for **Innovate India 2026**, focused on first-year and out-of-state students arriving in **Chennai**.

---

## Problem Statement

First-year out-of-state students arriving in an unfamiliar city like Chennai face four connected friction points during their critical first week:
1. Navigating multi-hub arrivals from railway stations and airports to hostels and campuses.
2. Finding appropriate public bus routes across local MTC corridors.
3. Identifying auto-rickshaw fare overcharging without knowing state-regulated tariff rules.
4. Communicating clearly with local drivers in Tamil despite language barriers, while keeping parents informed safely.

## Solution

CitySaathi unifies journey planning (**ARRIVE**), bus discovery (**RIDE**), deterministic state-wise auto fare checks, Tamil voice/text translation (**TALK**), opt-in parent live arrival sharing (**Parent Arrival Buddy**), and anonymized crowdsourced fare reporting (**Overcharge Heatmap**) inside one mobile-first student companion.

---

## Features

- **Student Authentication & Profiles:** Registration, login (email or 10-digit Indian phone), JWT session via `HttpOnly` cookie, password reset token flow, and student profile editing (`college`, `home_state`, `preferred_language`, `target_city`).
- **Student Dashboard & First-Week Companion:** Guided checklist for Day 0 (station to hostel), Day 1 (hostel to college), Days 2–3 (mess, ATM, hospital, stationery discovery), and Days 4–7 (weekend routes and safety), plus saved places and recent journey cards.
- **ARRIVE Smart Journey Planner:** Geolocation detection, OpenStreetMap Nominatim place search, Leaflet route map, real OSRM road routing, and clearly separated estimated vs station-verified modal alternatives (Auto, Bus, Metro, Suburban Train, Walking).
- **RIDE Chennai Public Bus Finder:** Search Chennai MTC stops, inspect direct and 1-transfer bus connections, view intermediate stops and interactive polylines, and bookmark saved bus routes (explicitly labelled as a static demonstration dataset).
- **Configurable Auto Fare Calculation Engine:** Deterministic `Decimal`-based fare engine (`tamil_nadu.json`, G.O. Ms. No. 366 tariff `₹50` base up to `1.8 km`, `₹25/km` extra, `1.5×` night surcharge `22:00–05:00`, provisional rounding marker) plus quote comparison and polite response suggestions.
- **TALK AI Driver Communication:** Bidirectional translation (`English`, `Telugu`, `Hindi` ↔ `Tamil`) through a server-side Gemini client with explicit `[Demo Fallback]`, numeric fare preservation, Web Speech API mic/TTS playback, and inline Part 7 tariff verification.
- **Parent Arrival Buddy:** Opt-in location sharing generating cryptographically random `256-bit` tokens (`/track/:shareToken`), public read-only parent view (no parent account required), bounded token expiration (`5–480` min), IP rate limiting (`30/min`), immediate live-coordinate wipe on stop/completion, and automatic sync to `TripHistory`.
- **Auto Overcharge Heatmap:** Interactive Leaflet heatmap (`leaflet.heat`) + area cluster summaries with filters (`area`, date range, `moderation_status`), 24h duplicate-spam rejection, regex rejection of vehicle plates and phone numbers, anonymized public responses, and moderator review (`X-Moderator-Key`).

---

## Architecture

- **Client Tier (`citysaathi/frontend`):** Single-page React + TypeScript app built with Vite and Tailwind CSS. Communicates with FastAPI over same-origin `/api/*` requests (`vite.config.ts` dev/preview proxy or Nginx reverse proxy in production) so JWT `HttpOnly` cookies remain secure and first-party.
- **API & Business Tier (`citysaathi/backend/app`):** FastAPI application structured cleanly into `api/` routers, `services/` domain logic, `repositories/` data access, `schemas/` Pydantic v2 DTOs, `models/` SQLAlchemy ORM entities, deterministic `fare_engine/`, server-side `ai/` Gemini adapter, and `tracking/` sliding-window rate limiters.
- **Data Tier:** SQLite (`citysaathi.db`) with `PRAGMA foreign_keys=ON` enforced on every connection and PostgreSQL-compatible SQLAlchemy 2.0 column/relationship definitions. External integrations (`router.project-osrm.org`, `nominatim.openstreetmap.org`, Google Gemini API) run server-side where credentials are involved (`GEMINI_API_KEY`).

---

## Technology Stack

- **Frontend:** React 18, TypeScript 5, Vite 6, Tailwind CSS 3, React Router 7, Axios, Lucide React, Leaflet + `leaflet.heat`, Vitest + Testing Library
- **Backend:** Python 3.12, FastAPI 0.115, Pydantic 2, SQLAlchemy 2.0, `PyJWT`, `bcrypt`, HTTPX, `pytest`
- **Database:** SQLite (`sqlite:///./citysaathi.db`, ready for PostgreSQL via `DATABASE_URL`)

---

## Database Design

All 15 tables are defined in `citysaathi/backend/app/models/` and initialized on startup (`init_db()`):

| Table | Purpose | Key Constraints / Relationships |
| :--- | :--- | :--- |
| `users` | Student credentials & account state | Unique `email`, unique `phone_number`, `bcrypt` hash in `password_hash` |
| `student_profiles` | Academic & language preferences | `user_id` FK → `users.id` (`ON DELETE CASCADE`, `UNIQUE`) |
| `password_reset_tokens` | Single-use hashed reset tokens | `user_id` FK → `users.id` (`CASCADE`), unique SHA-256 `token_hash` |
| `saved_locations` | Student bookmarked places (Hostel, College, etc.) | `user_id` FK → `users.id` (`CASCADE`) |
| `trip_history` | Historical & completed trips | `user_id` FK → `users.id` (`CASCADE`) |
| `first_week_progress` | Day 0–7 checklist completion state | Unique `(user_id, task_key)` |
| `parent_tracking_status` | Latest parent sharing badge summary | `user_id` FK → `users.id` (`CASCADE`, `UNIQUE`) |
| `journeys` | ARRIVE planned/active/completed routes | `user_id` FK → `users.id` (`CASCADE`), `trip_history_id` FK → `trip_history.id` (`SET NULL`) |
| `bus_stops` | Chennai MTC stop catalog | Unique `code`, seeded from Chennai demo catalog |
| `transport_routes` | Chennai MTC route definitions | Unique `bus_number` |
| `route_stops` | Ordered route-stop sequences | FKs → `transport_routes.id` & `bus_stops.id`, unique `(route_id, stop_sequence)` |
| `saved_bus_routes` | Bookmarked MTC bus routes per student | Unique `(user_id, route_id)` |
| `talk_messages` | Driver-student translation history & quota tracking | `user_id` FK → `users.id` (`CASCADE`) |
| `parent_share_sessions` | Active opt-in parent tracking sessions | `user_id` FK (`CASCADE`), optional `journey_id` FK (`SET NULL`), unique `share_token` |
| `overcharge_reports` | Crowd-sourced anonymized fare overcharge reports | `user_id` FK (`CASCADE`), moderation status (`unverified` \| `reviewed` \| `rejected`) |

---

## API Endpoints

Interactive OpenAPI/Swagger documentation is available automatically when the backend runs at `http://localhost:8000/docs` (and ReDoc at `http://localhost:8000/redoc`).

| Module | Method & Path | Auth |
| :--- | :--- | :--- |
| Health | `GET /api/health` | Public |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` | Public (rate-limited) |
| Auth | `GET /api/auth/me` | Student Cookie / Bearer JWT |
| Profile | `GET /api/students/profile`, `PUT /api/students/profile` | Student Cookie / Bearer JWT |
| Dashboard | `GET /api/dashboard` | Student Cookie / Bearer JWT |
| Locations | `GET /api/locations`, `POST /api/locations`, `PUT /api/locations/{location_id}`, `DELETE /api/locations/{location_id}` | Student Cookie / Bearer JWT |
| Trips | `GET /api/trips`, `POST /api/trips`, `PATCH /api/trips/{trip_id}` | Student Cookie / Bearer JWT |
| First Week | `GET /api/first-week`, `PUT /api/first-week/{task_key}` | Student Cookie / Bearer JWT |
| ARRIVE | `GET /api/journeys/places`, `POST /api/journeys/plan`, `GET /api/journeys`, `POST /api/journeys`, `PATCH /api/journeys/{journey_id}/status`, `POST /api/journeys/{journey_id}/share` | Student Cookie / Bearer JWT |
| ARRIVE Shared | `GET /api/journeys/shared/{share_token}` | Public (rate-limited; returns `410` after terminal status) |
| RIDE | `GET /api/transport/stops`, `GET /api/transport/routes/search`, `GET /api/transport/routes/{route_id}`, `GET /api/transport/saved-routes`, `POST /api/transport/saved-routes`, `DELETE /api/transport/saved-routes/{route_id}` | Student Cookie / Bearer JWT |
| Fare Engine | `GET /api/fare/rules`, `GET /api/fare/rules/{state}`, `POST /api/fare/calculate` | Public |
| TALK AI | `GET /api/talk/status`, `POST /api/talk/translate`, `GET /api/talk/history`, `DELETE /api/talk/history` | Student Cookie / Bearer JWT |
| Parent Buddy | `GET /api/tracking/status`, `POST /api/tracking/share/start`, `POST /api/tracking/share/location`, `POST /api/tracking/share/stop`, `POST /api/tracking/share/complete` | Student Cookie / Bearer JWT |
| Parent Buddy Public | `GET /api/tracking/public/{share_token}` | Public (IP rate-limited, read-only, no PII) |
| Heatmap | `POST /api/heatmap/reports`, `GET /api/heatmap/reports`, `GET /api/heatmap/my-reports` | Student Cookie / Bearer JWT |
| Heatmap Moderation | `PATCH /api/heatmap/reports/{report_id}/moderation` | `X-Moderator-Key` header (rate-limited) |

---

## Local Installation & Running

### 1. Backend Setup

```powershell
cd citysaathi/backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1   # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
Copy-Item .env.example .env    # Linux/macOS: cp .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup

```powershell
cd citysaathi/frontend
npm install
Copy-Item .env.example .env    # Linux/macOS: cp .env.example .env
npm run dev
```

Open `http://localhost:5173`. All `/api/*` requests proxy cleanly to `http://127.0.0.1:8000`.

### 3. Running Tests & Checks

```powershell
# Backend tests (from citysaathi/backend)
.\.venv\Scripts\pytest.exe -v

# Frontend lint, typecheck, unit/route tests, and production build (from citysaathi/frontend)
npm run lint
npm run typecheck
npm test
npm run build
```

---

## Environment Setup

- **`citysaathi/backend/.env`:**
  - `ENVIRONMENT` (`development` or `production`) & `DEBUG` (`true` / `false`)
  - `DATABASE_URL` (default `sqlite:///./citysaathi.db`; swap to `postgresql+psycopg://...` for PostgreSQL)
  - `CORS_ORIGINS` (comma-separated frontend origins)
  - `JWT_SECRET_KEY`, `JWT_ALGORITHM` (`HS256`/`HS384`/`HS512`), `JWT_ACCESS_TOKEN_EXPIRE_MINUTES`, `MODERATOR_API_KEY`
  - `COOKIE_SECURE` (`true` over HTTPS in production), `COOKIE_SAMESITE` (`lax`)
  - `GEMINI_API_KEY` (optional; backend-only; if omitted, TALK uses its clearly labelled Demo Fallback)
- **`citysaathi/frontend/.env`:**
  - Keep `VITE_API_BASE_URL` empty when using same-origin `/api` proxy (recommended for `HttpOnly` auth cookies).

---

## Deployment

### Option A: Docker Compose (`citysaathi/docker-compose.yml`)

```powershell
cd citysaathi
$env:JWT_SECRET_KEY="replace-with-random-secret"
$env:MODERATOR_API_KEY="replace-with-moderator-key"
docker compose up --build -d
```

- `frontend` serves the compiled Vite production bundle via Nginx (`nginx.conf`) on port `8080` and proxies `/api/` to `backend:8000`.
- `backend` stores SQLite persistently inside the named `citysaathi_data` Docker volume (`/app/data/citysaathi.db`).

### Option B: Standalone Host (Nginx + Uvicorn)

1. Build `citysaathi/frontend` with `npm run build` (`dist/`).
2. Configure Nginx with `try_files $uri $uri/ /index.html;` for SPA routes and `proxy_pass http://127.0.0.1:8000/api/;`.
3. Start FastAPI behind HTTPS with `ENVIRONMENT=production`, `DEBUG=false`, `COOKIE_SECURE=true`, strong `JWT_SECRET_KEY` and `MODERATOR_API_KEY`:
   `uvicorn app.main:app --host 127.0.0.1 --port 8000`
   *(Use `--workers 1` when pairing SQLite with in-memory rate limiters; use PostgreSQL + shared rate limiter storage before scaling workers.)*

---

## Known Limitations

- **Chennai Bus Dataset (RIDE):** Uses a static demonstration dataset (`chennai_bus_seed.py`) explicitly labelled non-live in UI and API responses until integrated with an official live MTC feed.
- **Tamil Nadu Tariff Rounding:** [tamil_nadu.json](fare_rules/tamil_nadu.json) reproduces G.O. Ms. No. 366 (25 Aug 2013) rates (`₹50` minimum / `₹25/km` extra) and keeps `rounding_policy` flagged as provisional.
- **TALK Gemini Integration:** Live Gemini translation activates when `GEMINI_API_KEY` is configured in `backend/.env`; without a valid key, TALK runs in clearly badged `[Demo Fallback]` mode for core phrases.
- **Password Reset Delivery:** `POST /api/auth/forgot-password` generates and persists hashed reset tokens and anti-enumeration responses, while outbound email/SMS dispatch is stubbed (`development` logging only).
- **Schema Evolution & Rate Limiting:** Tables initialize via `Base.metadata.create_all` without Alembic migrations yet, and sliding-window rate limiters are in-memory (`1` worker process).
