from app.services.quality_rules import suggest_decision


def test_no_defects_returns_pass():
    assert suggest_decision([]) == "PASS"


def test_low_confidence_returns_review():
    defects = [
        {"class_id": 0, "defect": "crazing", "confidence": 0.25, "box": [0, 0, 10, 10]},
        {"class_id": 1, "defect": "inclusion", "confidence": 0.4999, "box": [1, 1, 5, 5]},
    ]
    assert suggest_decision(defects) == "REVIEW"


def test_threshold_or_higher_returns_rework():
    assert suggest_decision([{"defect": "patches", "confidence": 0.50}]) == "REWORK"
    assert suggest_decision(
        [
            {"defect": "crazing", "confidence": 0.30},
            {"defect": "scratches", "confidence": 0.87},
        ]
    ) == "REWORK"
