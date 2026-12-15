from tests.conftest import make_image_bytes


def test_root_and_health(isolated_env):
    client = isolated_env["client"]

    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json()["status"] == "running"

    health_res = client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json() == {
        "status": "ok",
        "database": "connected",
        "model_loaded": True,
    }


def test_health_returns_503_when_model_unloaded(isolated_env):
    client = isolated_env["client"]
    isolated_env["fake_service"].is_loaded = False

    res = client.get("/health")
    assert res.status_code == 503


def test_create_inspection_and_serve_images(isolated_env):
    client = isolated_env["client"]
    img_bytes = make_image_bytes("PNG")

    res = client.post(
        "/inspections",
        data={"section": "Rolling Mill A"},
        files={"file": ("sample.png", img_bytes, "image/png")},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["section"] == "Rolling Mill A"
    assert body["suggestion"] == "REWORK"
    assert body["final_decision"] is None
    assert body["defect_count"] == 1
    assert body["defects"][0]["defect"] == "scratches"
    assert body["image_url"].startswith("/uploads/originals/")
    assert body["annotated_image_url"].startswith("/uploads/annotated/")

    orig_res = client.get(body["image_url"])
    assert orig_res.status_code == 200
    assert orig_res.headers["content-type"].startswith("image/")

    ann_res = client.get(body["annotated_image_url"])
    assert ann_res.status_code == 200
    assert ann_res.headers["content-type"].startswith("image/")


def test_create_inspection_pass_when_no_defects(isolated_env):
    client = isolated_env["client"]
    isolated_env["fake_service"].detections = []

    res = client.post(
        "/inspections",
        data={"section": "Finishing Line"},
        files={"file": ("clean.jpg", make_image_bytes("JPEG"), "image/jpeg")},
    )
    assert res.status_code == 201
    assert res.json()["suggestion"] == "PASS"
    assert res.json()["defect_count"] == 0


def test_upload_validation_rejects_spoofed_empty_oversized_and_blank_section(
    isolated_env, monkeypatch
):
    client = isolated_env["client"]
    from app.services import image_storage

    # Spoofed .jpg with non-image content
    spoof = client.post(
        "/inspections",
        data={"section": "Line 1"},
        files={"file": ("fake.jpg", b"not really a jpeg image", "image/jpeg")},
    )
    assert spoof.status_code == 400

    # Unsupported extension
    bad_ext = client.post(
        "/inspections",
        data={"section": "Line 1"},
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_ext.status_code == 400

    # Empty image
    empty_res = client.post(
        "/inspections",
        data={"section": "Line 1"},
        files={"file": ("empty.png", b"", "image/png")},
    )
    assert empty_res.status_code == 400

    # Oversized image
    monkeypatch.setattr(image_storage, "MAX_UPLOAD_BYTES", 50)
    oversized = client.post(
        "/inspections",
        data={"section": "Line 1"},
        files={"file": ("big.png", make_image_bytes("PNG"), "image/png")},
    )
    assert oversized.status_code == 413

    # Blank section
    blank_sec = client.post(
        "/inspections",
        data={"section": "   "},
        files={"file": ("ok.png", make_image_bytes("PNG"), "image/png")},
    )
    assert blank_sec.status_code == 400


def test_upload_cleans_up_files_on_inference_failure(isolated_env):
    client = isolated_env["client"]
    isolated_env["fake_service"].should_fail = True

    res = client.post(
        "/inspections",
        data={"section": "Line 2"},
        files={"file": ("sample.png", make_image_bytes("PNG"), "image/png")},
    )
    assert res.status_code == 500
    assert list(isolated_env["originals_dir"].glob("*")) == []
    assert list(isolated_env["annotated_dir"].glob("*")) == []
    assert client.get("/inspections").json()["total"] == 0


def test_list_get_patch_and_stats_workflow(isolated_env):
    client = isolated_env["client"]
    fake_service = isolated_env["fake_service"]

    # 1. REWORK suggested (scratches 0.82) on Line A
    r1 = client.post(
        "/inspections",
        data={"section": "Line A"},
        files={"file": ("a.png", make_image_bytes("PNG"), "image/png")},
    ).json()

    # 2. REVIEW suggested (crazing 0.35) on Line B
    fake_service.detections = [
        {"class_id": 0, "defect": "crazing", "confidence": 0.35, "box": [1.0, 2.0, 20.0, 25.0]}
    ]
    r2 = client.post(
        "/inspections",
        data={"section": "Line B"},
        files={"file": ("b.png", make_image_bytes("PNG"), "image/png")},
    ).json()

    # 3. PASS suggested (no defects) on Line A
    fake_service.detections = []
    r3 = client.post(
        "/inspections",
        data={"section": "Line A"},
        files={"file": ("c.png", make_image_bytes("PNG"), "image/png")},
    ).json()

    # Human reviews record 1 as REWORK and record 2 as PASS
    patch1 = client.patch(f"/inspections/{r1['id']}", json={"final_decision": "REWORK"})
    assert patch1.status_code == 200
    assert patch1.json()["final_decision"] == "REWORK"
    assert patch1.json()["suggestion"] == "REWORK"
    assert patch1.json()["reviewed_at"] is not None

    patch2 = client.patch(f"/inspections/{r2['id']}", json={"final_decision": "PASS"})
    assert patch2.status_code == 200
    assert patch2.json()["final_decision"] == "PASS"
    assert patch2.json()["suggestion"] == "REVIEW"  # AI suggestion stays untouched

    # Missing ID returns 404
    assert client.get("/inspections/99999").status_code == 404
    assert client.patch("/inspections/99999", json={"final_decision": "PASS"}).status_code == 404

    # Pagination & filters
    page1 = client.get("/inspections?limit=2&offset=0").json()
    assert page1["total"] == 3
    assert len(page1["items"]) == 2
    assert [item["id"] for item in page1["items"]] == [r3["id"], r2["id"]]

    pending = client.get("/inspections?final_decision=PENDING").json()
    assert pending["total"] == 1
    assert pending["items"][0]["id"] == r3["id"]

    by_defect = client.get("/inspections?defect=crazing").json()
    assert by_defect["total"] == 1
    assert by_defect["items"][0]["id"] == r2["id"]

    by_section = client.get("/inspections?section=Line A").json()
    assert by_section["total"] == 2

    # Stats check
    stats = client.get("/stats").json()
    assert stats["total_inspections"] == 3
    assert stats["reviewed_count"] == 2
    assert stats["pending_review_count"] == 1
    assert stats["total_defects"] == 2
    assert stats["suggestions"] == {"PASS": 1, "REVIEW": 1, "REWORK": 1}
    assert stats["final_decisions"] == {"PASS": 1, "REVIEW": 0, "REWORK": 1, "PENDING": 1}
    assert stats["defects_by_type"] == {"scratches": 1, "crazing": 1}
    assert stats["defects_by_section"] == {"Line A": 1, "Line B": 1}
    assert stats["inspections_by_section"] == {"Line A": 2, "Line B": 1}
    assert len(stats["daily_trends"]) == 1
    assert stats["daily_trends"][0]["inspections"] == 3
    assert stats["daily_trends"][0]["defects"] == 2
    assert stats["daily_trends"][0]["pass_suggested"] == 1
    assert stats["daily_trends"][0]["review_suggested"] == 1
    assert stats["daily_trends"][0]["rework_suggested"] == 1


def test_unsafe_upload_paths_rejected(isolated_env):
    client = isolated_env["client"]
    assert client.get("/uploads/unknown/abc.jpg").status_code == 404
    assert client.get("/uploads/originals/not-a-uuid.jpg").status_code == 400
    assert client.get("/uploads/originals/..%2F..%2F.env").status_code in (400, 404)


def test_upload_serves_from_db_bytes_after_ephemeral_disk_wipe(isolated_env):
    client = isolated_env["client"]
    res = client.post(
        "/inspections",
        data={"section": "Rolling Mill"},
        files={"file": ("sample.png", make_image_bytes("PNG"), "image/png")},
    )
    assert res.status_code == 201
    body = res.json()

    # Delete local files to simulate Render ephemeral disk reset
    for p in isolated_env["originals_dir"].glob("*"):
        p.unlink()
    for p in isolated_env["annotated_dir"].glob("*"):
        p.unlink()

    orig_res = client.get(body["image_url"])
    ann_res = client.get(body["annotated_image_url"])
    assert orig_res.status_code == 200
    assert ann_res.status_code == 200
    assert len(orig_res.content) > 0
    assert len(ann_res.content) > 0
