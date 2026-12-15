import importlib.util
from pathlib import Path
import os

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent

# Load backend/.env first if present, then project-root .env without overriding already-set vars.
load_dotenv(BACKEND_DIR / ".env", override=False)
load_dotenv(PROJECT_ROOT / ".env", override=False)

DATABASE_URL = os.getenv("DATABASE_URL")

_raw_model_path = os.getenv("YOLO_MODEL_PATH")
if _raw_model_path:
    _candidate = Path(_raw_model_path)
    MODEL_PATH = (
        _candidate if _candidate.is_absolute() else (BACKEND_DIR / _candidate)
    ).resolve()
else:
    _pt_path = BACKEND_DIR / "models" / "best.pt"
    _onnx_path = BACKEND_DIR / "models" / "best.onnx"
    _has_ultralytics = importlib.util.find_spec("ultralytics") is not None
    MODEL_PATH = (_pt_path if (_has_ultralytics and _pt_path.exists()) else _onnx_path).resolve()
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(BACKEND_DIR / "uploads"))).resolve()
ORIGINALS_DIR = UPLOAD_DIR / "originals"
ANNOTATED_DIR = UPLOAD_DIR / "annotated"

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))  # 10 MB
YOLO_CONFIDENCE_THRESHOLD = float(os.getenv("YOLO_CONFIDENCE_THRESHOLD", "0.25"))
REWORK_CONFIDENCE_THRESHOLD = float(os.getenv("REWORK_CONFIDENCE_THRESHOLD", "0.50"))

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}
ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/bmp",
    "image/x-ms-bmp",
    "image/x-bmp",
}
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "BMP"}

_raw_cors = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
CORS_ORIGINS = [origin.strip() for origin in _raw_cors.split(",") if origin.strip()]

# Phase 5: Report generation & repeat-defect thresholds
OPENROUTER_API_KEY = os.getenv("OPENROUTER_KEY") or os.getenv("OPENROUTER_API_KEY")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
LLM_API_KEY = OPENROUTER_API_KEY or OPENAI_API_KEY

_default_base_url = "https://openrouter.ai/api/v1" if OPENROUTER_API_KEY else ""
LLM_BASE_URL = os.getenv("LLM_BASE_URL", _default_base_url).strip() or None
LLM_MODEL = os.getenv(
    "LLM_MODEL",
    "openai/gpt-4o-mini" if OPENROUTER_API_KEY else "gpt-4o-mini",
)
LLM_TIMEOUT_SECONDS = float(os.getenv("LLM_TIMEOUT_SECONDS", "30"))

DEFAULT_REPORT_DAYS = int(os.getenv("DEFAULT_REPORT_DAYS", "7"))
REPEAT_DEFECT_MIN_COUNT = int(os.getenv("REPEAT_DEFECT_MIN_COUNT", "2"))
AUTO_SEED_SAMPLE_DATA = os.getenv("AUTO_SEED_SAMPLE_DATA", "false").lower() == "true"
