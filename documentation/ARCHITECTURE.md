# CitySaathi Architecture & Foundation Guide

## 1. System Architecture

CitySaathi follows a decoupled client-server architecture:

```text
[React + Vite + Leaflet SPA]  <-- JSON over HTTPS (CORS) -->  [FastAPI Backend]
                                                                  ├── /api/* Routers
                                                                  ├── Services & Fare Engine
                                                                  ├── AI Adapter (Gemini)
                                                                  ├── Tracking Module
                                                                  └── SQLAlchemy ORM -> SQLite / PostgreSQL
```

### Design Principles

- **Frontend-Backend Separation:** All sensitive secrets (`GEMINI_API_KEY`, `JWT_SECRET_KEY`, routing API keys) remain strictly on the backend. The frontend communicates exclusively via `apiClient` (`src/services/apiClient.ts`).
- **Database Portability:** SQLAlchemy 2.0 (`DeclarativeBase` in `backend/app/database/session.py`) handles SQLite-specific `check_same_thread=False` conditionally, allowing zero-code migration to PostgreSQL by updating `DATABASE_URL`.
- **Modular Domain Boundaries:**
  - `backend/app/fare_engine` + `fare_rules/`: State-wise fare calculation rules.
  - `backend/app/ai`: Backend-only Gemini API orchestration for TALK.
  - `backend/app/tracking`: Parent Arrival Buddy live trip checkpoints.
  - `frontend/src/features`: Feature-sliced UI modules for ARRIVE, RIDE, TALK, and Companion views.

## 2. Folder Structure

- `citysaathi/frontend/src/assets`: Static images, icons, and branding assets.
- `citysaathi/frontend/src/components`: Reusable UI primitives (`Navbar`, `ModuleCard`, `LeafletMapShell`).
- `citysaathi/frontend/src/layouts`: Application shell (`AppLayout`) with responsive navigation and footer.
- `citysaathi/frontend/src/pages`: Route-level page components.
- `citysaathi/frontend/src/features`: Domain-specific feature slices (Part 2+).
- `citysaathi/frontend/src/services`: Axios instance (`apiClient.ts`) and endpoint services (`healthService.ts`).
- `citysaathi/frontend/src/hooks`: Custom React hooks (`useHealthCheck.ts`).
- `citysaathi/frontend/src/contexts`: Global React contexts (`AppContext.tsx`).
- `citysaathi/frontend/src/types`: Shared TypeScript interfaces.
- `citysaathi/frontend/src/utils`: Typed environment config and utility helpers.
- `citysaathi/backend/app/api`: FastAPI routers (`/api/health` and future endpoints).
- `citysaathi/backend/app/core`: Pydantic settings (`config.py`) and JWT/password utilities (`security.py`).
- `citysaathi/backend/app/models`: SQLAlchemy ORM models.
- `citysaathi/backend/app/schemas`: Pydantic request/response schemas.
- `citysaathi/backend/app/services`: Business logic layer.
- `citysaathi/backend/app/repositories`: Database query repositories.
- `citysaathi/backend/app/fare_engine`: Fare computation rules engine.
- `citysaathi/backend/app/ai`: Gemini integration layer.
- `citysaathi/backend/app/tracking`: Arrival tracking and safety notifications.
- `citysaathi/backend/app/database`: Engine, `SessionLocal`, `Base`, and `init_db()`.
- `citysaathi/fare_rules`: Externalized state/city fare rule datasets.

## 3. Environment Configuration

### Frontend (`frontend/.env.example`)

| Variable | Purpose | Default |
|---|---|---|
| `VITE_APP_NAME` | Application display name | `CitySaathi` |
| `VITE_API_BASE_URL` | Backend FastAPI base URL | `http://localhost:8000` |
| `VITE_DEFAULT_CITY` | Initial target city | `Chennai` |
| `VITE_MAP_TILE_URL` | OpenStreetMap tile URL template | `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png` |
| `VITE_MAP_ATTRIBUTION` | Map attribution text | `&copy; OpenStreetMap contributors` |

### Backend (`backend/.env.example`)

| Variable | Purpose | Default |
|---|---|---|
| `APP_NAME` | Service identifier | `CitySaathi` |
| `API_VERSION` | API semantic version | `0.1.0` |
| `ENVIRONMENT` | Runtime environment | `development` |
| `DEBUG` | Debug flag | `true` |
| `DATABASE_URL` | SQLAlchemy DB connection string | `sqlite:///./citysaathi.db` |
| `CORS_ORIGINS` | Allowed frontend origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `JWT_SECRET_KEY` | Signing secret for JWT tokens | *(set locally)* |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | Access token TTL | `60` |
| `GEMINI_API_KEY` | Google Gemini API key | *(set locally)* |
| `ROUTING_PROVIDER_API_KEY` | Optional routing provider key | *(optional)* |

## 4. Verification Endpoints

- `GET /api/health` returns JSON with `application_name`, `status`, `api_version`, `database_status`, and `environment`.
