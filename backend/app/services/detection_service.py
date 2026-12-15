from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from app.config import MODEL_PATH, YOLO_CONFIDENCE_THRESHOLD

DEFAULT_CLASS_NAMES: Dict[int, str] = {
    0: "crazing",
    1: "inclusion",
    2: "patches",
    3: "pitted_surface",
    4: "rolled-in_scale",
    5: "scratches",
}

DEFECT_PALETTE: Dict[str, Tuple[int, int, int]] = {
    "crazing": (143, 150, 160),
    "inclusion": (42, 123, 86),
    "patches": (223, 142, 43),
    "pitted_surface": (194, 59, 41),
    "rolled-in_scale": (109, 106, 148),
    "scratches": (27, 59, 90),
}


def _letterbox(
    image: Image.Image, target_size: int = 640
) -> Tuple[np.ndarray, float, float, float]:
    """Resize and pad image to (target_size, target_size) preserving aspect ratio."""
    orig_w, orig_h = image.size
    scale = min(target_size / orig_w, target_size / orig_h)
    new_w = int(round(orig_w * scale))
    new_h = int(round(orig_h * scale))

    resized = image.resize((new_w, new_h), Image.Resampling.BILINEAR)
    canvas = Image.new("RGB", (target_size, target_size), (114, 114, 114))
    pad_x = (target_size - new_w) / 2.0
    pad_y = (target_size - new_h) / 2.0
    canvas.paste(resized, (int(round(pad_x)), int(round(pad_y))))

    arr = np.asarray(canvas, dtype=np.float32) / 255.0
    arr = np.transpose(arr, (2, 0, 1))[None, ...]  # (1, 3, H, W)
    return arr, scale, pad_x, pad_y


def _nms_boxes(
    boxes: np.ndarray,
    scores: np.ndarray,
    class_ids: np.ndarray,
    iou_threshold: float = 0.45,
) -> List[int]:
    """Class-aware Non-Maximum Suppression implemented in pure NumPy."""
    if len(boxes) == 0:
        return []

    kept: List[int] = []
    for cls in np.unique(class_ids):
        cls_indices = np.where(class_ids == cls)[0]
        order = cls_indices[np.argsort(-scores[cls_indices])]

        while order.size > 0:
            i = int(order[0])
            kept.append(i)
            if order.size == 1:
                break

            rest = order[1:]
            xx1 = np.maximum(boxes[i, 0], boxes[rest, 0])
            yy1 = np.maximum(boxes[i, 1], boxes[rest, 1])
            xx2 = np.minimum(boxes[i, 2], boxes[rest, 2])
            yy2 = np.minimum(boxes[i, 3], boxes[rest, 3])

            inter_w = np.maximum(0.0, xx2 - xx1)
            inter_h = np.maximum(0.0, yy2 - yy1)
            intersection = inter_w * inter_h

            area_i = max(0.0, (boxes[i, 2] - boxes[i, 0]) * (boxes[i, 3] - boxes[i, 1]))
            area_rest = np.maximum(
                0.0, (boxes[rest, 2] - boxes[rest, 0]) * (boxes[rest, 3] - boxes[rest, 1])
            )
            union = area_i + area_rest - intersection + 1e-6
            iou = intersection / union

            order = rest[iou <= iou_threshold]

    kept.sort(key=lambda idx: float(scores[idx]), reverse=True)
    return kept


def _draw_annotations(
    image: Image.Image,
    detections: List[Dict[str, Any]],
    output_path: Path,
) -> None:
    annotated = image.convert("RGB").copy()
    draw = ImageDraw.Draw(annotated)
    font = ImageFont.load_default()

    for det in detections:
        x1, y1, x2, y2 = det["box"]
        label = f"{det['defect']} {det['confidence']:.2f}"
        color = DEFECT_PALETTE.get(det["defect"], (27, 59, 90))
        draw.rectangle([x1, y1, x2, y2], outline=color, width=2)

        text_bbox = draw.textbbox((x1, y1), label, font=font)
        text_w = text_bbox[2] - text_bbox[0] + 6
        text_h = text_bbox[3] - text_bbox[1] + 4
        label_y = max(0.0, y1 - text_h)
        draw.rectangle([x1, label_y, x1 + text_w, label_y + text_h], fill=color)
        draw.text((x1 + 3, label_y + 2), label, fill=(255, 255, 255), font=font)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    annotated.save(output_path, format="JPEG", quality=92)


class DetectionService:
    """Supports lightweight ONNX Runtime inference (.onnx) and Ultralytics YOLO (.pt)."""

    def __init__(
        self,
        model_path: Path = MODEL_PATH,
        conf_threshold: float = YOLO_CONFIDENCE_THRESHOLD,
        model: Optional[Any] = None,
        iou_threshold: float = 0.45,
    ) -> None:
        self.model_path = Path(model_path)
        self.conf_threshold = conf_threshold
        self.iou_threshold = iou_threshold
        self.model = model
        self._onnx_session: Optional[Any] = None
        self._onnx_input_name: Optional[str] = None
        self._onnx_input_size: int = 640
        self.class_names: Dict[int, str] = dict(DEFAULT_CLASS_NAMES)

    def load(self) -> None:
        if self.is_loaded:
            return
        if not self.model_path.exists():
            raise FileNotFoundError(f"Model file not found at: {self.model_path}")

        if self.model_path.suffix.lower() == ".onnx":
            import onnxruntime as ort

            opts = ort.SessionOptions()
            opts.intra_op_num_threads = 2
            opts.inter_op_num_threads = 1
            self._onnx_session = ort.InferenceSession(
                str(self.model_path),
                sess_options=opts,
                providers=["CPUExecutionProvider"],
            )
            input_meta = self._onnx_session.get_inputs()[0]
            self._onnx_input_name = input_meta.name
            if len(input_meta.shape) >= 4 and isinstance(input_meta.shape[2], int):
                self._onnx_input_size = int(input_meta.shape[2])
            return

        from ultralytics import YOLO

        self.model = YOLO(str(self.model_path))

    @property
    def is_loaded(self) -> bool:
        return self.model is not None or self._onnx_session is not None

    def detect_defects(
        self,
        image_path: Path,
        annotated_output_path: Optional[Path] = None,
    ) -> List[Dict[str, Any]]:
        if not self.is_loaded:
            raise RuntimeError("Detection model is not loaded. Initialize via application lifespan.")

        if self._onnx_session is not None:
            return self._detect_onnx(image_path, annotated_output_path)

        return self._detect_ultralytics(image_path, annotated_output_path)

    def _detect_ultralytics(
        self,
        image_path: Path,
        annotated_output_path: Optional[Path] = None,
    ) -> List[Dict[str, Any]]:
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

    def _detect_onnx(
        self,
        image_path: Path,
        annotated_output_path: Optional[Path] = None,
    ) -> List[Dict[str, Any]]:
        with Image.open(image_path) as img:
            rgb_img = img.convert("RGB")
            orig_w, orig_h = rgb_img.size
            blob, scale, pad_x, pad_y = _letterbox(rgb_img, self._onnx_input_size)

            outputs = self._onnx_session.run(None, {self._onnx_input_name: blob})
            # Output shape: (1, 4 + num_classes, N) -> transpose to (N, 4 + num_classes)
            preds = np.squeeze(outputs[0], axis=0).T

            class_scores = preds[:, 4:]
            class_ids = np.argmax(class_scores, axis=1)
            confidences = class_scores[np.arange(len(preds)), class_ids]

            mask = confidences >= self.conf_threshold
            filtered_preds = preds[mask]
            filtered_scores = confidences[mask]
            filtered_classes = class_ids[mask]

            detections: List[Dict[str, Any]] = []
            if len(filtered_preds) > 0:
                cx = filtered_preds[:, 0]
                cy = filtered_preds[:, 1]
                bw = filtered_preds[:, 2]
                bh = filtered_preds[:, 3]

                x1 = np.clip((cx - bw / 2.0 - pad_x) / scale, 0.0, float(orig_w))
                y1 = np.clip((cy - bh / 2.0 - pad_y) / scale, 0.0, float(orig_h))
                x2 = np.clip((cx + bw / 2.0 - pad_x) / scale, 0.0, float(orig_w))
                y2 = np.clip((cy + bh / 2.0 - pad_y) / scale, 0.0, float(orig_h))

                boxes_xyxy = np.stack([x1, y1, x2, y2], axis=1)
                keep_indices = _nms_boxes(
                    boxes_xyxy,
                    filtered_scores,
                    filtered_classes,
                    iou_threshold=self.iou_threshold,
                )

                for idx in keep_indices:
                    cls_id = int(filtered_classes[idx])
                    conf = float(filtered_scores[idx])
                    coords = [round(float(v), 2) for v in boxes_xyxy[idx].tolist()]
                    detections.append(
                        {
                            "class_id": cls_id,
                            "defect": self.class_names.get(cls_id, str(cls_id)),
                            "confidence": round(conf, 4),
                            "box": coords,
                        }
                    )

            if annotated_output_path is not None:
                _draw_annotations(rgb_img, detections, annotated_output_path)

            return detections
