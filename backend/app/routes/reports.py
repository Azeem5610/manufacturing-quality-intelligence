from fastapi import APIRouter, Body, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import ReportRequest, ReportResponse
from app.services.report_service import generate_quality_report

router = APIRouter(tags=["Reports"])


@router.post(
    "/report",
    response_model=ReportResponse,
    summary="Generate a grounded quality report using the LangGraph workflow",
)
def create_report(
    payload: ReportRequest = Body(default_factory=ReportRequest),
    db: Session = Depends(get_db),
):
    return generate_quality_report(
        db=db,
        days=payload.days,
        section=payload.section,
        repeat_threshold=payload.repeat_threshold,
    )
