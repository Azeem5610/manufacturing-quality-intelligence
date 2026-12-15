from datetime import datetime, timezone
import logging
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Inspection
from app.schemas import (
    DecisionType,
    InspectionListResponse,
    InspectionResponse,
    InspectionReviewRequest,
    StatsResponse,
)
from app.services.analytics_service import compute_inspection_stats
from app.services.detection_service import DetectionService
from app.services.image_storage import remove_file_quietly, validate_and_save_upload
from app.services.quality_rules import suggest_decision

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Inspections & Analytics"])


def get_detection_service(request: Request) -> DetectionService:
    service: Optional[DetectionService] = getattr(request.app.state, "detection_service", None)
    if service is None or not service.is_loaded:
        raise HTTPException(
            status_code=503,
            detail="Defect detection model is not loaded.",
        )
    return service


@router.post(
    "/inspections",
    response_model=InspectionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a steel surface image and run defect detection",
)
def create_inspection(
    section: str = Form(..., description="Production section identifier, e.g. Rolling Mill A"),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    detection_service: DetectionService = Depends(get_detection_service),
):
    cleaned_section = section.strip()
    if not cleaned_section or len(cleaned_section) > 100:
        raise HTTPException(
            status_code=400,
            detail="Section must be a non-empty string up to 100 characters.",
        )

    original_key, original_path, annotated_key, annotated_path = validate_and_save_upload(file)

    try:
        defects = detection_service.detect_defects(
            image_path=original_path,
            annotated_output_path=annotated_path,
        )
        suggestion = suggest_decision(defects)

        saved_annotated_key = annotated_key if annotated_path.exists() else None
        original_bytes = original_path.read_bytes() if original_path.exists() else None
        annotated_bytes = annotated_path.read_bytes() if annotated_path.exists() else None

        inspection = Inspection(
            image_path=original_key,
            annotated_image_path=saved_annotated_key,
            image_bytes=original_bytes,
            annotated_image_bytes=annotated_bytes,
            section=cleaned_section,
            defects=defects,
            suggestion=suggestion,
            final_decision=None,
        )

        db.add(inspection)
        db.commit()
        db.refresh(inspection)
        return inspection
    except HTTPException:
        db.rollback()
        remove_file_quietly(original_path)
        remove_file_quietly(annotated_path)
        raise
    except Exception as exc:
        db.rollback()
        remove_file_quietly(original_path)
        remove_file_quietly(annotated_path)
        logger.exception("Inspection processing failed: %s", exc)
        raise HTTPException(
            status_code=500,
            detail="Failed to process inspection image.",
        ) from exc


@router.get(
    "/inspections",
    response_model=InspectionListResponse,
    summary="List inspection records with pagination and optional filters",
)
def list_inspections(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    section: Optional[str] = Query(None, description="Filter by production section"),
    suggestion: Optional[DecisionType] = Query(None, description="Filter by AI suggestion"),
    final_decision: Optional[Literal["PASS", "REVIEW", "REWORK", "PENDING"]] = Query(
        None,
        description="Filter by human final decision, or PENDING for unreviewed records",
    ),
    defect: Optional[str] = Query(None, description="Filter records containing a defect class"),
    db: Session = Depends(get_db),
):
    query = db.query(Inspection)

    if section is not None and section.strip():
        query = query.filter(Inspection.section == section.strip())

    if suggestion is not None:
        query = query.filter(Inspection.suggestion == suggestion)

    if final_decision == "PENDING":
        query = query.filter(Inspection.final_decision.is_(None))
    elif final_decision is not None:
        query = query.filter(Inspection.final_decision == final_decision)

    ordered_query = query.order_by(Inspection.created_at.desc(), Inspection.id.desc())

    if defect is not None and defect.strip():
        target_defect = defect.strip()
        all_rows = ordered_query.all()
        matched_rows = [
            row
            for row in all_rows
            if any(item.get("defect") == target_defect for item in (row.defects or []))
        ]
        total = len(matched_rows)
        items = matched_rows[offset : offset + limit]
    else:
        total = ordered_query.count()
        items = ordered_query.offset(offset).limit(limit).all()

    return InspectionListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/inspections/{inspection_id}",
    response_model=InspectionResponse,
    summary="Retrieve a single inspection record by ID",
)
def get_inspection(inspection_id: int, db: Session = Depends(get_db)):
    inspection = db.query(Inspection).filter(Inspection.id == inspection_id).first()
    if inspection is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")
    return inspection


@router.patch(
    "/inspections/{inspection_id}",
    response_model=InspectionResponse,
    summary="Record or update a human reviewer's final decision",
)
def review_inspection(
    inspection_id: int,
    payload: InspectionReviewRequest,
    db: Session = Depends(get_db),
):
    inspection = db.query(Inspection).filter(Inspection.id == inspection_id).first()
    if inspection is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")

    inspection.final_decision = payload.final_decision
    inspection.reviewed_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(inspection)
    return inspection


@router.get(
    "/stats",
    response_model=StatsResponse,
    summary="Get aggregated quality metrics and defect breakdowns for dashboard",
)
def get_stats(
    days: Optional[int] = Query(None, ge=1, le=365, description="Optional trailing day window"),
    db: Session = Depends(get_db),
):
    return compute_inspection_stats(db=db, days=days)
