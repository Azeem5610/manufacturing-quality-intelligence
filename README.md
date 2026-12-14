# Manufacturing Quality Intelligence Platform (MQI)

An end-to-end steel surface quality inspection and analytics platform built with **YOLO11 Nano**, **FastAPI**, **PostgreSQL**, **Next.js (React)**, and a **LangGraph** reporting workflow.

```text
Steel Surface Photo → YOLO11 Detection → Prototype Quality Rules → Human Sign-Off → PostgreSQL → Analytics Dashboard → LangGraph Report Agent
```

---

## Key Features

- **Optical Defect Detection (`POST /inspections`):** Validates uploaded JPEG/PNG/BMP images, runs a preloaded YOLO11 Nano checkpoint (`backend/models/best.pt`) once at startup via FastAPI lifespan, renders annotated images, and returns bounding boxes, defect classes, and confidence scores.
- **Rule-Based Triage + Human-in-the-Loop Sign-Off (`PATCH /inspections/{id}`):** Provisional rules classify `>= 0.50` confidence as `REWORK`, `0.25–0.49` as `REVIEW`, and `0` detections as `PASS`. Human reviewers confirm or override the final decision without overwriting the AI suggestion.
- **Swiss Metrology Light Frontend ([frontend/my-app](frontend/my-app)):**
  - **Overview Dashboard:** KPI cards, daily multi-series trend chart (`7D / 30D / 90D / ALL`), defect-type donut chart, and recent inspections ledger.
  - **Inspection Workbench:** Drag-and-drop image upload, section selector, interactive SVG bounding-box inspector, YOLO annotated view, and Approve / Hold for Review / Rework controls.
  - **Inspection History & Analytics:** Filterable/paginated history, section defect concentration bars, and human review coverage.
- **Grounded LangGraph Report Agent (`POST /report`):** Three-node graph (`fetch_metrics → analyze_repeat_defects → write_report`) that shares deterministic PostgreSQL queries with `GET /stats` so report counts always match the dashboard. An LLM explains only the supplied facts (with a deterministic fallback if offline).

---

## Repository Structure

```text
├── ml/
│   ├── prepare.py                 # Converts NEU-DET XML annotations to YOLO train/val/test splits
│   └── data.yaml                  # 6 NEU-DET steel defect classes
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI app, lifespan YOLO loading, CORS, /health, safe /uploads
│   │   ├── config.py              # Paths, thresholds, CORS, LLM & seeding configuration
│   │   ├── database.py            # SQLAlchemy engine, SessionLocal, init_db
│   │   ├── models.py              # Inspection ORM model (includes is_sample flag)
│   │   ├── schemas.py             # Pydantic v2 schemas
│   │   ├── routes/
│   │   │   ├── inspections.py     # /inspections, /inspections/{id}, /stats
│   │   │   └── reports.py         # /report
│   │   └── services/
│   │       ├── detection_service.py
│   │       ├── quality_rules.py
│   │       ├── image_storage.py
│   │       ├── analytics_service.py
│   │       ├── report_service.py  # 3-node LangGraph report workflow
│   │       └── seed_service.py    # Clearly labelled sample data seeder
│   ├── alembic/                   # Database migrations
│   ├── models/best.pt             # Trained YOLO11 Nano weights
│   ├── sample_images/             # 12 NEU-DET test samples used for demo seeding
│   ├── scripts/seed_samples.py    # CLI to seed clearly labelled sample records
│   ├── tests/                     # Pytest suite (rules, API, DB upgrades, YOLO, LangGraph)
│   ├── Dockerfile                 # CPU-ready FastAPI container (port 7860 default)
│   └── requirements.txt
└── frontend/my-app/               # Next.js 16 + Tailwind CSS v4 frontend
```

---

## Local Setup

### 1. Backend & PostgreSQL

Create a `.env` file at the project root (see `backend/.env.example`):

```env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/quality_db
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
OPENROUTER_KEY=your_openrouter_api_key
LLM_MODEL=openai/gpt-4o-mini
AUTO_SEED_SAMPLE_DATA=false
```

Run migrations, optional sample seeding, tests, and the API server from `backend/`:

```powershell
cd backend
pip install -r requirements.txt
alembic upgrade head
python -m scripts.seed_samples    # Optional: seeds 12 clearly labelled sample records
python -m pytest -v
uvicorn app.main:app --reload
```

Swagger UI is available at `http://127.0.0.1:8000/docs`.

### 2. Frontend (Next.js)

Create `frontend/my-app/.env.local` (see `frontend/my-app/.env.example`):

```env
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
```

Start the frontend:

```powershell
cd frontend\my-app
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## Model Scope & Limitations

- Trained on the public **NEU-DET** dataset covering six steel surface defect classes: `crazing`, `inclusion`, `patches`, `pitted_surface`, `rolled-in_scale`, and `scratches`.
- NEU-DET consists of close-up grayscale micrographs that all contain defects; false-positive behavior on clean factory steel photos is not established.
- Provisional confidence rules (`>= 0.50` REWORK, `0.25–0.49` REVIEW, `0` detections PASS) are demonstration thresholds, not validated industrial acceptance criteria.
- Review **NEU-DET** dataset terms and **Ultralytics YOLO** (AGPL-3.0 / Enterprise) licensing before commercial deployment.
