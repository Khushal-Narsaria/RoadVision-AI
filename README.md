# RoadVision · civic road-damage desk

A reporting and triage tool for road damage. A resident sends a geotagged photo. An object-detection model (YOLOv8, run as ONNX) marks potholes and cracks. Ward engineers then move each case from *reported* to *resolved*, with every step on record. All figures, alerts and charts are computed from the stored reports.

**Try it:** https://khushal-narsaria.github.io/RoadVision-AI/. The hosted copy is a static build that keeps its data in your browser; see "Modes" below.

![Ward engineer overview](docs/screenshots/authority-overview-desktop.png)

<p>
  <img src="docs/screenshots/report-desktop.png" alt="Report form with photo, map and severity" width="49%">
  <img src="docs/screenshots/report-detail-desktop.png" alt="Report detail with status history" width="49%">
</p>
<p>
  <img src="docs/screenshots/citizen-overview-mobile.png" alt="Resident overview on a phone" width="24%">
  <img src="docs/screenshots/queue-mobile.png" alt="Work queue on a phone" width="24%">
  <img src="docs/screenshots/login-mobile.png" alt="Sign-in on a phone" width="24%">
</p>

## What it does

**For residents**
- File a report: photo, a pin on the map (or the device location), damage type, severity and an optional note.
- The detector draws boxes on the photo and pre-fills the type and a severity guess. The guess is based on damage size, not model confidence, and the resident can change it.
- Track each report's status and read the engineer's notes. A report can be withdrawn until it has been handled.
- Plan a drive that avoids reported damage. Candidate routes come from the public OSRM router, plus two detours around the worst hazard. Each route is scored by open reports within 40 m.

**For ward engineers** (role granted only with an invite code)
- A work queue sorted by severity, then by age, with search and status filters.
- Status changes the server checks: verify or reject, start the repair with a named crew, resolve, reopen.
- Alerts for cases past their target time (2, 5, 14 or 30 days by severity), for new critical damage, and for three or more open cases inside one ~1 km grid cell.
- Analytics: monthly trend, damage mix, median and mean time to fix, and hotspots.

**Under the hood**
- Uploads are capped in size and checked as real JPEG, PNG or WebP images. They are re-encoded, which removes EXIF metadata including GPS. They are kept in the database, not on disk.
- Passwords are hashed with bcrypt and sessions use short-lived JWTs. CORS allows only the origins in `CORS_ORIGINS`. Sign-in, detection and report creation are rate limited. In production the server refuses to start without a strong `SECRET_KEY`.
- The UI is built on design tokens with no inline styles. It has keyboard focus states, labelled controls, a skip link and reduced-motion support, and works from 375 px up in dark and light themes.

## Modes

| | Server mode | Browser mode (the hosted demo) |
|---|---|---|
| Turned on by | building with `VITE_API_URL` | building without it |
| Storage | FastAPI + SQLite (or Postgres via `DATABASE_URL`) | `localStorage` |
| Sign-in | bcrypt + JWT | PBKDF2 in the browser (a demo convenience, not real security) |
| Detection | `onnxruntime` on the server | `onnxruntime-web` (about 27 MB fetched on first use) |

Both modes expose the same functions (`src/api/http.js` and `src/api/demoStore.js`) and start from the same 24 sample cases around Chennai (`backend/app/seed_reports.json`). **The sample cases are invented for the demo.** Sample logins: `citizen@example.com` and `authority@example.com`, password `roadvision-demo`.

## How it fits together

```mermaid
flowchart TB
  R[Resident / engineer] --> W[React 19 web app]
  W -->|VITE_API_URL set| A[FastAPI service]
  W -->|no API| L[(Browser store)]
  W --> X[(OSRM routes)] & T[(OSM map tiles)]
  L --> OW[onnxruntime-web]
  A --> D[(SQLModel DB)]
  A --> O[onnxruntime]
  OW & O --> M[[road-damage.onnx<br/>YOLOv8, 5 classes]]
```

The alert and statistics rules exist twice, in `backend/app/stats.py` and `src/lib/stats.js`. So does the box decoding, in `backend/app/detector.py` and `src/lib/yolo.js`. Both test suites check them against the same fixture files in `backend/tests/fixtures/`, so the two copies stay identical.

## Getting started

Requirements: Python 3.11 and Node 20 or newer.

```bash
# 1. API
cd backend
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
export CORS_ORIGINS=http://localhost:5173
uvicorn main:app --reload --port 8000        # interactive docs: /docs

# 2. Web app (second terminal, repo root)
npm install
VITE_API_URL=http://localhost:8000 VITE_SHOW_DEMO_LOGIN=true npm run dev
```

Leave out `VITE_API_URL` to run the browser-only mode. The app is served at http://localhost:5173/RoadVision-AI/.

**Configuration.** `backend/.env.example` documents every setting:

- `APP_ENV`, `SECRET_KEY`, `DATABASE_URL`, `CORS_ORIGINS`
- `MAX_UPLOAD_MB`, `TOKEN_TTL_MINUTES`
- `SEED_DEMO`, `DEMO_PASSWORD`
- `AUTHORITY_INVITE_CODE`: empty means nobody can sign up as an engineer
- `RATE_LIMIT_ENABLED`, `MODEL_PATH`

The web app reads `VITE_API_URL` and `VITE_SHOW_DEMO_LOGIN` (`.env.example`).

## Endpoints

- `POST /api/auth/register` · `POST /api/auth/login` · `GET /api/auth/me`
- `GET /api/reports` (filters: `status`, `severity`, `open`, `mine`) · `POST /api/reports` (multipart, sign-in required)
- `GET /api/reports/{id}` (with history) · `GET /api/reports/{id}/photo` · `DELETE /api/reports/{id}` (own, unhandled reports only)
- `PATCH /api/reports/{id}/status`: engineers only; returns 409 on a disallowed change
- `GET /api/stats/summary` (public) · `GET /api/stats/me` · `GET /api/stats/alerts` (engineers)
- `POST /api/detect`: runs the model on one image and stores nothing
- `GET /api/health`

Reporter identities never appear in public responses.

## Testing

```bash
cd backend && pytest && ruff check .     # 34 tests
npm run lint && npm test                 # 20 Vitest tests
npm run test:e2e                         # 8 Playwright journeys, browser mode
E2E_API_URL=http://localhost:8000 npm run test:e2e   # same journeys against a running API
```

GitHub Actions (`ci.yml`) runs all of the above on every push and pull request.

## Hosting

- `pages.yml` builds the browser mode and publishes it to GitHub Pages from `main`.
- `render.yaml` describes the API for Render's free plan. The image is small because there is no PyTorch. **The API is not hosted yet.** The free tier has no persistent disk, so use a managed Postgres through `DATABASE_URL` (and add `psycopg[binary]`) if the data must survive restarts.

## Credits

- **Detection weights:** [`ozair23/yolov8-road-damage-detector`](https://huggingface.co/ozair23/yolov8-road-damage-detector) at revision `22f923c`. Their `data.yaml` references the [RDD2022](https://github.com/sekilab/RoadDamageDetector) dataset. They were not trained here and their accuracy has not been measured here. The source repository states no licence. The exported file carries Ultralytics' AGPL-3.0 notice. `backend/tools/export_onnx.py` fetches the pinned weights, verifies them and produces the ONNX file.
- **Libraries:** [Ultralytics](https://github.com/ultralytics/ultralytics) (AGPL-3.0, export only) and [ONNX Runtime](https://onnxruntime.ai) (MIT).
- **Maps and routing:** map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Routing comes from the [OSRM](https://project-osrm.org) demo server, which is subject to fair use with no availability guarantee.
- **Extra folder:** `yolov8_webcam_detection/` holds an unrelated desktop webcam script for generic COCO objects. The app does not use it.

## Known limits

- How well the model performs on any given city's roads is unknown. Its output is a hint for a human.
- Browser mode stores everything per browser. Storage quotas limit how many photos it can hold.
- Rate limiting lives in process memory.
- Routing relies on a public demo server and only knows about damage that has already been reported.
- There is no email verification and no password reset.

## Licence

AGPL-3.0, see `LICENSE`. © Khushal Narsaria.
