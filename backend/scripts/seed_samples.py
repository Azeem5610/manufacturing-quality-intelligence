import argparse
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import MODEL_PATH  # noqa: E402
from app.database import SessionLocal, init_db  # noqa: E402
from app.services.detection_service import DetectionService  # noqa: E402
from app.services.seed_service import seed_sample_inspections  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed sample NEU-DET inspection records.")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Seed even if inspections table already contains rows.",
    )
    args = parser.parse_args()

    init_db()
    service = DetectionService(model_path=MODEL_PATH)
    service.load()

    with SessionLocal() as db:
        count = seed_sample_inspections(
            db=db,
            detection_service=service,
            only_if_empty=not args.force,
        )
    print(f"Seeded {count} sample inspection(s).")


if __name__ == "__main__":
    main()
