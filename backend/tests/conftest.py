from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi.testclient import TestClient
from PIL import Image
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db, init_db
import app.main as main_module
from app.services import image_storage


class FakeDetectionService:
    def __init__(self, detections: Optional[List[Dict[str, Any]]] = None, should_fail: bool = False):
        self.detections = detections if detections is not None else []
        self.should_fail = should_fail
        self.is_loaded = True

    def load(self) -> None:
        self.is_loaded = True

    def detect_defects(
        self,
        image_path: Path,
        annotated_output_path: Optional[Path] = None,
    ) -> List[Dict[str, Any]]:
        if self.should_fail:
            raise RuntimeError("Simulated inference error")

        if annotated_output_path is not None:
            annotated_output_path.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(image_path) as img:
                img.convert("RGB").save(annotated_output_path, format="JPEG")

        return list(self.detections)


def make_image_bytes(fmt: str = "PNG", size=(64, 64), color=(120, 120, 120)) -> bytes:
    buf = BytesIO()
    Image.new("RGB", size, color=color).save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    uploads_dir = tmp_path / "uploads"
    originals_dir = uploads_dir / "originals"
    annotated_dir = uploads_dir / "annotated"

    monkeypatch.setattr(image_storage, "ORIGINALS_DIR", originals_dir)
    monkeypatch.setattr(image_storage, "ANNOTATED_DIR", annotated_dir)

    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    fake_service = FakeDetectionService(
        detections=[
            {
                "class_id": 5,
                "defect": "scratches",
                "confidence": 0.82,
                "box": [10.0, 12.0, 45.0, 50.0],
            }
        ]
    )

    monkeypatch.setattr(main_module, "init_db", lambda: init_db(test_engine))
    monkeypatch.setattr(main_module, "AUTO_SEED_SAMPLE_DATA", False)
    monkeypatch.setattr(main_module, "DetectionService", lambda model_path=None: fake_service)
    main_module.app.dependency_overrides[get_db] = override_get_db

    with TestClient(main_module.app) as client:
        yield {
            "client": client,
            "fake_service": fake_service,
            "originals_dir": originals_dir,
            "annotated_dir": annotated_dir,
            "session_factory": TestingSessionLocal,
        }

    main_module.app.dependency_overrides.clear()
