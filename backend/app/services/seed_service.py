from datetime import datetime, timedelta, timezone
import logging
from pathlib import Path
import shutil
import uuid

from sqlalchemy.orm import Session

from app.config import ANNOTATED_DIR, BACKEND_DIR, ORIGINALS_DIR
from app.models import Inspection
from app.services.detection_service import DetectionService
from app.services.image_storage import ensure_upload_directories
from app.services.quality_rules import suggest_decision

logger = logging.getLogger(__name__)

SAMPLE_IMAGES_DIR = BACKEND_DIR / "sample_images"

# Curated mapping for deterministic, realistic portfolio demo distribution across sections & days.
SAMPLE_PLAN = [
    ("crazing_101.jpg", "Rolling Mill", 6, True),
    ("inclusion_102.jpg", "Cold Rolling", 6, True),
    ("patches_108.jpg", "Annealing", 5, True),
    ("pitted_surface_10.jpg", "Galvanizing", 5, True),
    ("rolled-in_scale_102.jpg", "Rolling Mill", 4, True),
    ("scratches_101.jpg", "Finishing Line", 4, True),
    ("crazing_11.jpg", "Rolling Mill", 3, True),
    ("inclusion_117.jpg", "Cold Rolling", 2, True),
    ("patches_127.jpg", "Galvanizing", 2, True),
    ("pitted_surface_113.jpg", "Annealing", 1, False),
    ("rolled-in_scale_109.jpg", "Rolling Mill", 1, False),
    ("scratches_110.jpg", "Finishing Line", 0, False),
]


def seed_sample_inspections(
    db: Session,
    detection_service: DetectionService,
    only_if_empty: bool = True,
) -> int:
    """Seed clearly labelled sample inspections using real YOLO11 inference on NEU-DET test images."""
    if only_if_empty and db.query(Inspection).count() > 0:
        return 0

    if not SAMPLE_IMAGES_DIR.exists():
        logger.warning("Sample images directory not found: %s", SAMPLE_IMAGES_DIR)
        return 0

    ensure_upload_directories()
    now_utc = datetime.now(timezone.utc)
    inserted = 0

    for idx, (filename, section, days_ago, mark_reviewed) in enumerate(SAMPLE_PLAN):
        src_path = SAMPLE_IMAGES_DIR / filename
        if not src_path.exists():
            logger.warning("Sample image missing, skipping: %s", src_path)
            continue

        file_id = uuid.uuid4().hex
        orig_name = f"{file_id}.jpg"
        ann_name = f"{file_id}.jpg"
        orig_path = ORIGINALS_DIR / orig_name
        ann_path = ANNOTATED_DIR / ann_name

        shutil.copyfile(src_path, orig_path)

        defects = detection_service.detect_defects(
            image_path=orig_path,
            annotated_output_path=ann_path,
        )
        suggestion = suggest_decision(defects)

        created_at = now_utc - timedelta(days=days_ago, hours=(idx % 5) + 1)
        final_decision = None
        reviewed_at = None
        if mark_reviewed:
            # Keep most confirmed to AI suggestion; override one REVIEW to PASS for realism.
            final_decision = "PASS" if (idx == 6 and suggestion == "REVIEW") else suggestion
            reviewed_at = created_at + timedelta(minutes=18)

        record = Inspection(
            image_path=f"originals/{orig_name}",
            annotated_image_path=f"annotated/{ann_name}" if ann_path.exists() else None,
            image_bytes=orig_path.read_bytes() if orig_path.exists() else None,
            annotated_image_bytes=ann_path.read_bytes() if ann_path.exists() else None,
            section=section,
            defects=defects,
            suggestion=suggestion,
            final_decision=final_decision,
            is_sample=True,
            created_at=created_at,
            reviewed_at=reviewed_at,
        )
        db.add(record)
        inserted += 1

    db.commit()
    logger.info("Seeded %d sample inspection records.", inserted)
    return inserted
