# RiverGuard AI

**Predict Pollution. Protect Communities.**

RiverGuard AI is a full-stack, AI-powered river water quality monitoring, downstream contamination prediction, and early warning prototype built for a 24-hour national hackathon.

> **Prototype & Demo Data Notice:** All 12 monitoring stations, 5 downstream towns, water-quality sensor streams, and satellite records in this prototype are **simulated demo data** representing the fictional Aurelia River Basin.

---

## Architecture Overview

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, React Router, Recharts, React Leaflet (OpenStreetMap), and Three.js (hero flowing water particle canvas).
- **Backend (`backend/`)**: FastAPI, SQLAlchemy, SQLite (`riverguard.db`), Pydantic v2, Scikit-learn, NumPy, Pandas, ReportLab.
- **AI / ML Engine (`backend/app/ml_engine.py`)**:
  - **Model A (Anomaly Detection)**: `IsolationForest` trained on 1,200 simulated normal baseline river readings (`dissolved_oxygen`, `turbidity`, `ph`, `temperature`, `conductivity`). Returns anomaly status, 0–1 score, out-of-range parameters, and plain-English explanation.
  - **Model B (Risk Classification)**: `RandomForestClassifier` trained on 1,600 labelled synthetic samples across 4 risk tiers (`low`, `moderate`, `high`, `critical`), evaluated on a 25% stratified holdout split. Explicitly distinguishes unusual sensor readings from confirmed contamination signatures.
  - *Note*: Synthetic training metrics do not prove real-world sensor accuracy.
- **Downstream Propagation Model (`backend/app/downstream_model.py`)**:
  - Physically interpretable 1D advection-dispersion/dilution river-flow model.
  - Computes segment travel times, exponential dilution, town drinking-water intake arrival windows with ±18% hydraulic uncertainty, and plain-English authority summaries.
  - Responds dynamically to **rainfall (mm/hr)** and **dam release (m³/s)** inputs.

---

## Setup & Run Instructions

### 1. Backend (FastAPI)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
- API Docs (Swagger UI): `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/api/health`

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
- Frontend URL: `http://localhost:5173`

### 3. Environment Variables (Optional)
Copy `.env.example` to `.env` if you wish to customize:
- `DATABASE_URL` (default: `sqlite:///./riverguard.db`)
- `CORS_ORIGINS` (default: `http://localhost:5173,http://127.0.0.1:5173`)
- `VITE_API_BASE_URL` (default: `http://localhost:8000`)

---

## Running Automated Tests
```bash
cd backend
.venv/bin/pytest -v tests/test_api.py
```

---

## Key API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Backend & ML model readiness check |
| `GET` | `/api/stations` | 12 monitoring stations with latest readings |
| `GET` | `/api/towns` | 5 downstream towns & intake coordinates |
| `GET` | `/api/readings/history/{station_id}` | Historical time-series for a station |
| `POST` | `/api/simulation/control` | `start`, `pause`, `step`, `reset` simulation |
| `POST` | `/api/simulation/pollution-event` | Trigger simulated pollution event |
| `POST` | `/api/ai/anomaly` | Run Isolation Forest anomaly detection |
| `POST` | `/api/ai/risk` | Run Random Forest risk classification |
| `GET` | `/api/ai/downstream` | Compute downstream propagation & town exposure |
| `GET` | `/api/ai/explain` | Plain-English AI incident briefing |
| `GET` | `/api/alerts` | List early warning alerts |
| `PATCH` | `/api/alerts/{alert_id}` | Acknowledge or resolve an alert |
| `POST` | `/api/environment/lab-upload` | Upload & validate laboratory CSV |
| `POST` | `/api/environment/rainfall` | Update basin rainfall (mm/hr) |
| `POST` | `/api/environment/dam-release` | Update dam release (m³/s) |
| `GET/POST` | `/api/environment/satellite` | View or log demo satellite observations |
| `GET` | `/api/reports/incident-pdf` | Download ReportLab PDF incident report |

---

## Demo Instructions: Simulating a Pollution Emergency

1. Open `http://localhost:5173` and click **Explore Dashboard**.
2. In the **Command Centre**, select **ST-03 · North Industrial Weir**, choose **Chemical Spill** and **Critical** severity, and click **Simulate Pollution Event**.
3. Observe:
   - The **Red Emergency Banner** slides in with the earliest affected town and arrival window.
   - The **Interactive River Map** highlights ST-03 and downstream segments in red/orange/yellow.
   - The **AI Incident Explanation** panel translates the Isolation Forest + Random Forest + Downstream model outputs into plain English.
4. Click **Step +1 Hr** (or **Start Live Sim**) to watch the contamination plume propagate downstream over simulated time.
5. Open **AI & Downstream** to adjust rainfall and dam release sliders and inspect concentration decay.
6. Open **Authority & Data** to acknowledge alerts, upload a lab CSV, or download the **PDF Incident Report**.

---

## Known Limitations

- Uses synthetic training data and simulated river-basin telemetry rather than live hardware sensors or external satellite feeds.
- 1D river-flow propagation model assumes uniform channel cross-section per segment and is intended for prototype demonstration.
- Role switcher (`Administrator`, `Monitoring Officer`, `Public Viewer`) is a demo UI control without production authentication.
