from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import AUTO_SEED_SAMPLE_DATA, CORS_ORIGINS, MODEL_PATH
from app.database import SessionLocal, get_db, init_db
from app.models import Inspection
from app.routes.inspections import router as inspections_router
from app.routes.reports import router as reports_router
from app.services.detection_service import DetectionService
from app.services.image_storage import ensure_upload_directories, validate_upload_target
from app.services.seed_service import seed_sample_inspections


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    ensure_upload_directories()

    detection_service = DetectionService(model_path=MODEL_PATH)
    detection_service.load()
    app.state.detection_service = detection_service

    if AUTO_SEED_SAMPLE_DATA:
        with SessionLocal() as db:
            seed_sample_inspections(db=db, detection_service=detection_service, only_if_empty=True)

    yield


app = FastAPI(
    title="Manufacturing Quality Intelligence Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(inspections_router)
app.include_router(reports_router)


@app.get("/", tags=["System"])
def home():
    return {
        "message": "Quality Intelligence API",
        "status": "running",
        "version": app.version,
    }


@app.get("/health", tags=["System"])
def health_check(request: Request, db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Database connection failed.",
        ) from exc

    service: DetectionService | None = getattr(request.app.state, "detection_service", None)
    model_loaded = bool(service and service.is_loaded)
    if not model_loaded:
        raise HTTPException(
            status_code=503,
            detail="YOLO model is not loaded.",
        )

    return {
        "status": "ok",
        "database": "connected",
        "model_loaded": True,
    }


@app.get("/uploads/{category}/{filename}", tags=["Images"])
def serve_upload(category: str, filename: str, db: Session = Depends(get_db)):
    file_path = validate_upload_target(category, filename)
    if file_path.is_file():
        return FileResponse(path=file_path)

    # Ephemeral cloud host fallback (e.g., Render free tier restarts): restore from DB bytes.
    storage_key = f"{category}/{filename}"
    if category == "originals":
        row = db.query(Inspection).filter(Inspection.image_path == storage_key).first()
        raw_bytes = row.image_bytes if row else None
    else:
        row = db.query(Inspection).filter(Inspection.annotated_image_path == storage_key).first()
        raw_bytes = row.annotated_image_bytes if row else None

    if not raw_bytes:
        raise HTTPException(status_code=404, detail="Image not found.")

    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_bytes(raw_bytes)
    ext = file_path.suffix.lower()
    media_type = "image/png" if ext == ".png" else "image/bmp" if ext == ".bmp" else "image/jpeg"
    return Response(content=raw_bytes, media_type=media_type)
