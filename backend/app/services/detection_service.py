from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image
from ultralytics import YOLO

from app.config import MODEL_PATH, YOLO_CONFIDENCE_THRESHOLD


class DetectionService:
    """Wraps Ultralytics YOLO inference so the model loads once per process."""

    def __init__(
        self,
        model_path: Path = MODEL_PATH,
        conf_threshold: float = YOLO_CONFIDENCE_THRESHOLD,
        model: Optional[Any] = None,
    ) -> None:
        self.model_path = Path(model_path)
        self.conf_threshold = conf_threshold
        self.model = model

    def load(self) -> None:
        if self.model is not None:
            return
        if not self.model_path.exists():
            raise FileNotFoundError(f"YOLO model file not found at: {self.model_path}")
        self.model = YOLO(str(self.model_path))

    @property
    def is_loaded(self) -> bool:
        return self.model is not None

    def detect_defects(
        self,
        image_path: Path,
        annotated_output_path: Optional[Path] = None,
    ) -> List[Dict[str, Any]]:
        if self.model is None:
            raise RuntimeError("YOLO model is not loaded. Initialize via application lifespan.")

        results = self.model.predict(
            source=str(image_path),
            conf=self.conf_threshold,
            verbose=False,
        )

        detections: List[Dict[str, Any]] = []
        for result in results:
            for box in result.boxes:
                class_id = int(box.cls[0])
                confidence = float(box.conf[0])
                coordinates = [round(float(v), 2) for v in box.xyxy[0].tolist()]
                defect_name = self.model.names[class_id]

                detections.append(
                    {
                        "class_id": class_id,
                        "defect": defect_name,
                        "confidence": round(confidence, 4),
                        "box": coordinates,
                    }
                )

        if annotated_output_path is not None and results:
            annotated_bgr = results[0].plot()
            annotated_rgb = annotated_bgr[:, :, ::-1]
            annotated_output_path.parent.mkdir(parents=True, exist_ok=True)
            Image.fromarray(annotated_rgb).save(annotated_output_path, format="JPEG", quality=92)

        return detections
