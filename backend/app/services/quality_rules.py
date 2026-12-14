from typing import Iterable, Mapping

from app.config import REWORK_CONFIDENCE_THRESHOLD


def suggest_decision(defects: Iterable[Mapping[str, object]]) -> str:
    """Return prototype quality suggestion based on detected defect confidences.

    Rules (prototype demo thresholds, not validated industrial acceptance criteria):
    - No detections -> PASS
    - Any detection with confidence >= 0.50 -> REWORK
    - Otherwise (detections in [0.25, 0.50)) -> REVIEW
    """
    defect_list = list(defects)
    if not defect_list:
        return "PASS"

    has_high_confidence = any(
        float(defect["confidence"]) >= REWORK_CONFIDENCE_THRESHOLD
        for defect in defect_list
    )
    if has_high_confidence:
        return "REWORK"

    return "REVIEW"
