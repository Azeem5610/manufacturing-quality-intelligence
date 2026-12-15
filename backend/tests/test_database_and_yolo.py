from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, text

from app.config import MODEL_PATH, PROJECT_ROOT
from app.database import init_db
from app.services.detection_service import DetectionService


def test_init_db_upgrades_legacy_inspections_table():
    engine = create_engine("sqlite:///:memory:")
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE inspections (
                    id INTEGER PRIMARY KEY,
                    image_path VARCHAR NOT NULL,
                    section VARCHAR NOT NULL,
                    defects JSON NOT NULL,
                    suggestion VARCHAR NOT NULL,
                    final_decision VARCHAR,
                    created_at TIMESTAMP
                )
                """
            )
        )

    init_db(engine)
    cols = {col["name"] for col in inspect(engine).get_columns("inspections")}
    assert {"annotated_image_path", "image_bytes", "annotated_image_bytes", "is_sample", "reviewed_at"}.issubset(cols)


def test_real_yolo_model_inference(tmp_path: Path):
    test_images_dir = PROJECT_ROOT / "ml" / "dataset" / "images" / "test"
    sample_images = sorted(test_images_dir.glob("*.jpg"))
    if not MODEL_PATH.exists() or not sample_images:
        pytest.skip("Model checkpoint or NEU-DET test images not present.")

    service = DetectionService(model_path=MODEL_PATH)
    service.load()
    assert service.is_loaded

    annotated_path = tmp_path / "annotated.jpg"
    detections = service.detect_defects(sample_images[0], annotated_output_path=annotated_path)

    assert isinstance(detections, list)
    assert annotated_path.exists()
    assert annotated_path.stat().st_size > 0
    for det in detections:
        assert set(det.keys()) == {"class_id", "defect", "confidence", "box"}
        assert isinstance(det["class_id"], int)
        assert isinstance(det["defect"], str)
        assert 0.0 <= det["confidence"] <= 1.0
        assert len(det["box"]) == 4


def test_real_onnx_model_inference(tmp_path: Path):
    onnx_path = MODEL_PATH.parent / "best.onnx"
    sample_image = PROJECT_ROOT / "backend" / "sample_images" / "scratches_101.jpg"
    if not onnx_path.exists() or not sample_image.exists():
        pytest.skip("ONNX model or sample image not present.")

    service = DetectionService(model_path=onnx_path)
    service.load()
    assert service.is_loaded

    annotated_path = tmp_path / "annotated_onnx.jpg"
    detections = service.detect_defects(sample_image, annotated_output_path=annotated_path)

    assert isinstance(detections, list)
    assert len(detections) >= 1
    assert annotated_path.exists()
    assert annotated_path.stat().st_size > 0
    for det in detections:
        assert set(det.keys()) == {"class_id", "defect", "confidence", "box"}
        assert 0.0 <= det["confidence"] <= 1.0
        assert len(det["box"]) == 4
