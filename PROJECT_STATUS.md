# CitySaathi — Project Status

**Last Updated:** 2026-12-06  
**Tagline:** *Your city may be new, but travelling shouldn't be difficult.*

---

## Completed Milestones (Parts 1–13 + Theme, Branding & App Icon)

| Part | Scope | Status |
| :--- | :--- | :--- |
| Part 1 | Full-stack project foundation (React + Vite + TS + Tailwind + FastAPI + SQLite/SQLAlchemy) | Complete |
| Part 2 | Mobile-first UI shell & 16+ reusable components | Complete |
| Part 3 | Student Authentication (`bcrypt` + `HttpOnly` cookie JWT) & Profiles | Complete |
| Part 4 | Student Dashboard, Saved Places, Trip History & First-Week Companion (Day 0–7) | Complete |
| Part 5 | **ARRIVE** Smart Journey Planner (Origin/Dest search + Swap, OSRM Driving/Alternatives/Foot/Bike + GTFS Bus stops/shapes, `sessionStorage` refresh persistence, Zoom-to-Route) | Complete |
| Part 6 | **RIDE** Chennai Public Bus Finder + Real-Time Reclaim Chennai GTFS-RT & `mtc.zip` Integration (`LIVE` / `DELAYED` / `UNAVAILABLE`, stop ETA predictions & static fallback) | Complete |
| Part 7 | Auto Fare Calculation Engine (`tamil_nadu.json` G.O. Ms. No. 366, `Decimal` precision) | Complete |
| Part 8 | **TALK** AI Driver Communication (Gemini model check, `TalkDailyUsage` IST tracking, Neural `edge-tts` + `gTTS` `/api/talk/tts` audio, pause/resume/replay) | Backend/Frontend Implemented & Audio API Verified; Live Gemini Key & Human Device Speaker Playback Confirmation Pending |
| Part 9 | **Parent Arrival Buddy** (opt-in `256-bit` tokens, expiry, rate limit, public read-only view) | Complete |
| Part 10 | Auto Overcharge Heatmap (`leaflet.heat`, PII/plate rejection, dedup, moderation) | Complete |
| Part 11 | Full-stack integration audit, security hardening & 15-step E2E validation | Complete |
| Part 12 | Production preparation (`Dockerfile`, `nginx.conf`, `docker-compose.yml`, `README.md`) & QA | Complete |
| Part 13 | Real-world Chennai route validation, tariff honesty copy, concurrency & backup verification | Complete |
| Theme & Branding | Official Navy/Teal/Saffron palette tokens, SVG master logo, PNG/ICO/PWA & Android mipmap assets, unified screens | Complete |

---

## TALK AI & Tamil Text-to-Speech Verification Status (2026-11-30)

- **Gemini Configuration Status:** Server-side `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-2.5-flash`), `.env` hot-reload, `.env.example` empty placeholder, and `verify_gemini_model` (`GET /v1beta/models/{model}`) verification are implemented. Currently `citysaathi/backend/.env` has an empty `GEMINI_API_KEY=`, so `/api/talk/status` accurately reports `Manual Translation Mode` (`ai_configured: false`).
- **TTS Root Cause:** The host Windows system only has `en-US` voices (`Microsoft David Desktop`, `Microsoft Zira Desktop`) and zero local `ta-IN` / `te-IN` / `hi-IN` voices. Previously `speechBrowser.ts` relied exclusively on `window.speechSynthesis` without checking `voiceschanged` or verifying a Tamil voice existed, returned `true` silently, invoked synthesis inside async translation resolution (blocked by browser autoplay policies), and lacked any backend `/api/talk/tts` audio endpoint.
- **Files Changed (TTS Fix):** `backend/requirements.txt`, `backend/app/ai/tts_service.py`, `backend/app/schemas/talk.py`, `backend/app/services/talk_service.py`, `backend/app/api/talk.py`, `backend/tests/test_talk_ai.py`, `frontend/src/types/api.ts`, `frontend/src/services/talkService.ts`, `frontend/src/utils/speechBrowser.ts`, `frontend/src/pages/TalkPage.tsx`, `frontend/src/test/routes.test.tsx`.
- **TTS Provider Used:** Primary neural `edge-tts` (`ta-IN-PallaviNeural`, `te-IN-ShrutiNeural`, `hi-IN-SwaraNeural`, `en-IN-NeerjaNeural`) + verified `gTTS` MP3 fallback via `POST /api/talk/tts` (`audio/mpeg`), with LRU caching (`128` entries) for instant replay; browser `SpeechSynthesis` (`voiceschanged` + strict locale voice matching) is used only if server TTS is unreachable and explicitly reports missing Tamil voices rather than failing silently.
- **Tamil Voice Availability:** `System.Speech` scan confirmed `0` OS-installed `ta-IN` voices on this Windows host; server-side `ta-IN-PallaviNeural` (`edge-tts`) and `gTTS` (`ta`) both synthesize live `ta-IN` MP3 audio independently of OS language packs.
- **Actual Audio Playback Test Results:**
  - Live `POST /api/talk/tts` verified on `http://127.0.0.1:8000` for: Test 1 (*"Please take me to Chennai Central."*, `23,760` bytes `audio/mpeg`, cached replay `30.4 ms`), Test 2 (*"How much is the fare?"*, `16,128` bytes `audio/mpeg`), Test 3 (*"Please stop here."*, `13,968` bytes `audio/mpeg`), and Test 4 (Driver Tamil `"250 ரூபாய் ஆகும்"` → English `"en-IN-NeerjaNeural"`, `45,360` bytes `audio/mpeg`).
  - Automated suites: Backend `pytest` `40 passed, 1 warning in 30.92s`; Frontend Vitest `13 passed (13)` (`4.11s`) covering Play/Pause/Replay, `URL.revokeObjectURL`, and explicit missing-voice error handling; `eslint .` (`0` errors), `tsc --noEmit` (`0` errors), `vite build` (`✓ built in 5.80s`).
- **Desktop Verification:** Automated frontend/backend checks and live HTTP `/api/talk/tts` MP3 synthesis passed on Windows desktop; live interactive Chrome DevTools verification could not connect (`DevToolsActivePort` missing) and physical speaker listening awaits user test at `http://localhost:8000/talk`.
- **Android Verification:** Not yet tested on a physical Android Chrome device or emulator.
- **Usage Tracking & Reverse Translation Verification:** Dedicated `TalkDailyUsage` table in `Asia/Kolkata` timezone tracks real `gemini_live` translations only; Driver Tamil→English/Telugu/Hindi reverse translation and calm ARRIVE fare comparison passed offline pytest/Vitest and live Manual Mode probes.
- **Remaining Limitations:** (1) Acoustic speaker playback + Tamil pronunciation listening must still be confirmed by a human on Desktop Chrome and Android Chrome at `http://localhost:8000/talk`; (2) Live Gemini cloud translation awaits provisioning a real `GEMINI_API_KEY` in `citysaathi/backend/.env`; (3) Offline environments without server network access and without an OS-installed `ta-IN` voice correctly surface `"Audio Playback Unavailable"`.

---

## ARRIVE Route Planning Fix & Live Verification (2026-11-30)

- **Root Cause:** (1) `ArrivePage` lacked an origin search UI, swap origin/destination control, and refresh persistence (clearing route state on reload); (2) `routing_provider.py` queried OSRM driving without `alternatives=true` or `steps=true`, did not connect OSRM `foot`/`bike` profiles or GTFS bus stop routing, and `journey_service.py` cloned driving polylines onto Bus and Walking options; (3) `MapContainer.tsx` tore down the Leaflet map when center/zoom props re-rendered, lacked a Zoom-to-Route control, and did not render intermediate transit stops cleanly.
- **Files Modified:** `backend/app/schemas/journey.py`, `backend/app/services/chennai_transit_catalog.py`, `backend/app/services/mtc_gtfs_store.py`, `backend/app/services/routing_provider.py`, `backend/app/services/journey_service.py`, `backend/tests/test_arrive_journeys.py`, `frontend/src/types/api.ts`, `frontend/src/components/LocationSelector.tsx`, `frontend/src/components/MapContainer.tsx`, `frontend/src/features/arrive/TransportAlternativesList.tsx`, `frontend/src/pages/ArrivePage.tsx`, `frontend/src/test/routes.test.tsx`.
- **Routing Provider & Data Sources:** `router.project-osrm.org/route/v1/driving` (Fastest/Shortest/Alternative road routes with turn-by-turn steps), `routing.openstreetmap.de/routed-bike` & `routed-foot` (cycling/walking geometries), OpenStreetMap Nominatim (`countrycodes=in`) + Chennai Transit Catalog + local SQLite MTC GTFS (`mtc_gtfs.sqlite`) stops/shapes.
- **API Response Status (`http://127.0.0.1:8000/api/journeys/plan`):** All 5 live Chennai journeys returned HTTP `200`; `GET /arrive` SPA returned HTTP `200`; backend `pytest` (`41 passed, 1 warning in 41.57s`), Vitest (`15 passed (15)` in `4.27s`), ESLint (`0` errors), TypeScript (`0` errors), Vite build (`✓ built in 5.84s`).
- **Successful Journey Tests (Actual Live API Responses):**
  1. `Chennai Central Railway Station` (`13.0827, 80.2707`) → `Saveetha University` (`13.0574, 80.1232`): `18.77 km`, `19.7 min`, `526` polyline pts, `18` steps (`auto-0`).
  2. `Chennai Central Railway Station` (`13.0827, 80.2707`) → `Chennai International Airport` (`12.9941, 80.1709`): `22.11 km`, `22.6 min`, `521` polyline pts, `18` steps, plus Metro (`2` station pins) & Suburban Rail (`2` station pins).
  3. `Chennai Central Railway Station` (`13.0827, 80.2707`) → `Tambaram Railway Station` (`12.9254, 80.1169`): Fastest `35.72 km` (`32.7 min`, `617` pts) + Shortest Road Route `28.95 km` (`34.0 min`, `647` pts) + MTC Corridor + Suburban Rail (`2` station pins).
  4. `Chennai Central Railway Station` (`13.0827, 80.2707`) → `Anna University / Guindy Hostel Zone` (`13.0108, 80.2354`): Auto `13.58 km` (`15.9 min`, `443` pts), Cycling (`routed-bike`) `11.11 km` (`47.5 min`, `340` pts), MTC Corridor, Metro (`2` pins), Suburban Rail (`2` pins).
  5. `Current GPS (13.0694, 80.2063)` → `IIT Madras Main Gate / Adyar` (`12.9915, 80.2336`): Auto `14.0 km` (`21.6 min`, `338` pts), Cycling `12.53 km` (`53.6 min`, `317` pts), MTC Corridor, Metro (`2` pins).
- **Failed Journey Tests:** Unknown destination `TotallyNonExistentPlace999XYZ` → HTTP `422` (`Invalid destination: Could not find coordinates...`); Null-island `(0.0, 0.0)` → HTTP `422`; OSRM `NoRoute` → HTTP `404`; OSRM timeout / malformed JSON → HTTP `503`.
- **Alternative Route Availability:** Returns distinct OSRM road alternatives when upstream provides them (e.g., Central → Tambaram Fastest vs. Shortest), dedicated Cycling (`<= 15 km`) and Walking (`<= 4 km`) profiles when reachable, static GTFS direct bus matches with stop pins when direct stop pairs match within `1.8 km`, plus verified Metro/Suburban station pairs — without ever duplicating routes or inventing schedules.
- **Remaining Limitations:** (1) Live Chrome browser interactive map/GPS permission verification could not run in this environment (`DevToolsActivePort` inactive); (2) Sequential OSRM + bike/foot profile queries can take `10–23s` depending on public OSM routing server latency; (3) Transfers (1-stop bus changes) and live Metro train schedules require opening **RIDE** or connecting an official CMRL feed.

---

## Brand Identity & Icon Assets

- **Official Palette:** Primary Navy `#12304A`, Primary Teal `#0F766E`, Secondary Teal `#DDF3EF`, Saffron Accent `#F4A340`, Background `#F7F9F8`, Surface `#FFFFFF`, Text `#172B3A`, Secondary Text `#637381`, Border `#E3EAE8`, Success `#21865B`, Warning `#D99024`, Error `#D9534F`.
- **Master Vector Icon:** `branding/citysaathi-icon-master.svg`, `frontend/public/icons/citysaathi-icon.svg`, `frontend/public/favicon.svg`.
- **Raster Web & PWA Assets:** `frontend/public/icons/app-icon-1024.png`, `pwa-512x512.png`, `pwa-192x192.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`, `favicon-32x32.png`, `favicon.ico`, linked via `frontend/index.html` and `frontend/public/manifest.webmanifest`.
- **Android Adaptive & Launcher Resources:** Generated under `android/res/` (`mipmap-mdpi` through `mipmap-xxxhdpi` `ic_launcher.png`, `ic_launcher_round.png`, `ic_launcher_foreground.png`, `values/ic_launcher_background.xml`, and `mipmap-anydpi-v26/`). *(Note: generated as standard Android resource assets; physical Android APK packaging/installation was not tested here.)*

---

## Student Travel Companion UI & Real DB Integration Upgrade (2026-12-06)

- **Backend Real Travel Statistics & Live Parent Sync:** Added `TravelStatisticsSummary` (`total_trips`, `completed_trips`, `active_journeys`, `total_distance_km`, `talk_translations_count`, `overcharge_reports_count`, `community_reports_count`) computed directly from SQLite (`TripHistory`, `Journey`, `TalkMessage`, `OverchargeReport`), and synced `DashboardResponse.parent_sharing` with live `ParentShareSession` records (`share_token`, `destination`, active status).
- **Dashboard & Module Navigation:** Upgraded `DashboardPage.tsx` with teal-and-white hero styling, student context badges, 4 DB-backed KPI cards (`Trips Logged`, `Distance Planned`, `Saved Places`, `Driver Translations`), clickable Chennai emergency helplines, and `FeatureCard.tsx` cards (`Explore ARRIVE`, `Explore RIDE`, `Explore TALK`, `Explore Fare Checker`, `Explore Overcharge Map`).
- **Parent Buddy Consent & Emergency Assistance:** Added `Consent & Privacy Guarantees`, native/copy link sharing, `24×7 Emergency Assistance` (`tel:112`, `tel:18004255430`, `tel:108`, `tel:139`), and **Copy Safety Alert & GPS Summary** in `ParentTrackingPage.tsx` plus read-only safety context in `PublicParentTrackPage.tsx`.
- **Honest API Health & Error Recovery:** Updated `useHealthCheck.ts` and `AppHeader.tsx` to re-probe `/api/health` on focus/online/`30s` intervals, display `API Offline · Retry` when unreachable (and `API Online` strictly when `status === "healthy"`), and wired retry actions on `SettingsPage.tsx` and `FareCheckerPage.tsx`.
- **Verification Results (2026-12-06):** Backend `pytest` `41 passed, 1 warning in 26.12s`; Frontend Vitest `18 passed (18)` in `7.12s`; `eslint .` (`0` errors), `tsc --noEmit` (`0` errors), `vite build` (`✓ built in 11.29s`); live E2E HTTP checks passed across `/api/health`, `/api/dashboard` (`travel_stats` + Parent Buddy live sync), `/api/journeys/plan`, `/api/transport/live/overview`, `/api/fare/calculate`, `/api/talk/status`, `/api/heatmap/reports`, and all `11` SPA routes on `http://127.0.0.1:8001`. Live Chrome DevTools interactive UI inspection could not attach (`DevToolsActivePort` not active).

---

## Known Open Prerequisites Before Live Public Launch

1. Provision production `.env` secrets (`JWT_SECRET_KEY`, `MODERATOR_API_KEY`, `GEMINI_API_KEY`, `COOKIE_SECURE=true`).
2. Run live interactive Chrome desktop/mobile DevTools inspection (`DevToolsActivePort`) + Web Speech microphone hardware checks + human student/parent user tests.
3. Deploy behind HTTPS (e.g., via `docker-compose.yml` or Nginx + Uvicorn) and add Alembic migrations before schema changes.
