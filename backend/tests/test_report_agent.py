from datetime import datetime, timedelta, timezone
import json

from app.models import Inspection
from app.services.report_service import generate_quality_report
from tests.conftest import make_image_bytes


def test_report_metrics_match_dashboard_and_repeat_defects(isolated_env, monkeypatch):
    client = isolated_env["client"]
    fake_service = isolated_env["fake_service"]
    session_factory = isolated_env["session_factory"]

    # 1. Rolling Mill: 2 scratches (0.80, 0.60) -> REWORK
    fake_service.detections = [
        {"class_id": 5, "defect": "scratches", "confidence": 0.80, "box": [1, 1, 20, 20]},
        {"class_id": 5, "defect": "scratches", "confidence": 0.60, "box": [25, 25, 40, 40]},
    ]
    client.post(
        "/inspections",
        data={"section": "Rolling Mill"},
        files={"file": ("s1.png", make_image_bytes("PNG"), "image/png")},
    )

    # 2. Rolling Mill: 1 scratches (0.40) + 1 crazing (0.35) -> REVIEW
    fake_service.detections = [
        {"class_id": 5, "defect": "scratches", "confidence": 0.40, "box": [2, 2, 15, 15]},
        {"class_id": 0, "defect": "crazing", "confidence": 0.35, "box": [10, 10, 30, 30]},
    ]
    r2 = client.post(
        "/inspections",
        data={"section": "Rolling Mill"},
        files={"file": ("s2.png", make_image_bytes("PNG"), "image/png")},
    ).json()
    client.patch(f"/inspections/{r2['id']}", json={"final_decision": "PASS"})

    # 3. Annealing: 0 defects -> PASS
    fake_service.detections = []
    client.post(
        "/inspections",
        data={"section": "Annealing"},
        files={"file": ("s3.png", make_image_bytes("PNG"), "image/png")},
    )

    # 4. Old record (20 days ago) excluded by 7-day report/stats window
    with session_factory() as db:
        old_row = Inspection(
            image_path="originals/old.png",
            annotated_image_path="annotated/old.jpg",
            section="Galvanizing",
            defects=[{"class_id": 2, "defect": "patches", "confidence": 0.90, "box": [0, 0, 10, 10]}],
            suggestion="REWORK",
            final_decision=None,
            created_at=datetime.now(timezone.utc) - timedelta(days=20),
        )
        db.add(old_row)
        db.commit()

    # Disable external LLM call in isolated API test to verify deterministic baseline
    monkeypatch.setattr("app.services.report_service.LLM_API_KEY", None)

    stats_7d = client.get("/stats?days=7").json()
    report_res = client.post("/report", json={"days": 7, "repeat_threshold": 2})
    assert report_res.status_code == 200
    report = report_res.json()

    assert report["generation_mode"] == "deterministic_fallback"
    assert report["metrics"] == stats_7d
    assert report["metrics"]["total_inspections"] == 3
    assert report["metrics"]["total_defects"] == 4
    assert report["metrics"]["reviewed_count"] == 1
    assert report["metrics"]["pending_review_count"] == 2

    # Only scratches (count=3) reached repeat_threshold=2; crazing (count=1) did not
    assert len(report["recurring_defects"]) == 1
    rec = report["recurring_defects"][0]
    assert rec["defect"] == "scratches"
    assert rec["count"] == 3
    assert rec["share_pct"] == 75.0
    assert rec["affected_sections"] == ["Rolling Mill"]

    assert len(report["section_hotspots"]) == 1
    spot = report["section_hotspots"][0]
    assert spot["section"] == "Rolling Mill"
    assert spot["defect"] == "scratches"
    assert spot["count"] == 3
    assert spot["rework_suggested_count"] == 1

    # 30-day window includes the older record and matches GET /stats?days=30
    stats_30d = client.get("/stats?days=30").json()
    report_30d = client.post("/report", json={"days": 30, "repeat_threshold": 2}).json()
    assert report_30d["metrics"] == stats_30d
    assert report_30d["metrics"]["total_inspections"] == 4


def test_langgraph_llm_node_receives_grounded_facts_and_handles_fallback(isolated_env):
    client = isolated_env["client"]
    fake_service = isolated_env["fake_service"]
    session_factory = isolated_env["session_factory"]

    fake_service.detections = [
        {"class_id": 1, "defect": "inclusion", "confidence": 0.72, "box": [5, 5, 25, 25]},
        {"class_id": 1, "defect": "inclusion", "confidence": 0.61, "box": [30, 30, 50, 50]},
    ]
    client.post(
        "/inspections",
        data={"section": "Cold Rolling"},
        files={"file": ("inc.png", make_image_bytes("PNG"), "image/png")},
    )

    captured_prompts = {}

    def fake_llm(system_prompt: str, user_prompt: str) -> str:
        captured_prompts["system"] = system_prompt
        captured_prompts["user"] = user_prompt
        return json.dumps(
            {
                "executive_summary": "1 inspection in Cold Rolling found 2 inclusion defects.",
                "report_markdown": "## Period Overview\n- Total Inspections: 1\n- Total Defects: 2",
                "recommendations": ["Inspect Cold Rolling surface guides for inclusion sources."],
            }
        )

    with session_factory() as db:
        llm_report = generate_quality_report(
            db=db,
            days=7,
            repeat_threshold=2,
            llm_invoker=fake_llm,
            llm_model_name="mock-model",
        )

    assert "NEVER invent" in captured_prompts["system"]
    assert '"total_inspections": 1' in captured_prompts["user"]
    assert '"total_defects": 2' in captured_prompts["user"]
    assert llm_report.generation_mode == "llm"
    assert llm_report.llm_model == "mock-model"
    assert llm_report.metrics.total_inspections == 1
    assert llm_report.recurring_defects[0].defect == "inclusion"

    # Verify graceful fallback when LLM raises
    def failing_llm(_sys: str, _usr: str) -> str:
        raise TimeoutError("Simulated upstream timeout")

    with session_factory() as db:
        fallback_report = generate_quality_report(
            db=db,
            days=7,
            repeat_threshold=2,
            llm_invoker=failing_llm,
        )

    assert fallback_report.generation_mode == "deterministic_fallback"
    assert fallback_report.metrics.total_inspections == 1
    assert fallback_report.metrics.total_defects == 2


def test_post_report_empty_window_does_not_hallucinate(isolated_env):
    client = isolated_env["client"]
    res = client.post("/report", json={})
    assert res.status_code == 200
    body = res.json()
    assert body["metrics"]["total_inspections"] == 0
    assert body["metrics"]["total_defects"] == 0
    assert body["recurring_defects"] == []
    assert body["generation_mode"] == "deterministic_fallback"
