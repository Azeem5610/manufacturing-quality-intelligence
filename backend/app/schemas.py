from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, computed_field

DecisionType = Literal["PASS", "REVIEW", "REWORK"]


class DefectDetection(BaseModel):
    class_id: int
    defect: str
    confidence: float
    box: List[float]


class InspectionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    image_path: str
    annotated_image_path: Optional[str] = None
    section: str
    defects: List[DefectDetection]
    suggestion: str
    final_decision: Optional[str] = None
    is_sample: bool = False
    created_at: datetime
    reviewed_at: Optional[datetime] = None

    @computed_field
    @property
    def image_url(self) -> str:
        return _to_upload_url(self.image_path)

    @computed_field
    @property
    def annotated_image_url(self) -> Optional[str]:
        if not self.annotated_image_path:
            return None
        return _to_upload_url(self.annotated_image_path)

    @computed_field
    @property
    def defect_count(self) -> int:
        return len(self.defects)


def _to_upload_url(stored_path: str) -> str:
    normalized = stored_path.replace("\\", "/").lstrip("/")
    if normalized.startswith("uploads/"):
        return f"/{normalized}"
    return f"/uploads/{normalized}"


class InspectionReviewRequest(BaseModel):
    final_decision: DecisionType = Field(
        ...,
        description="Human reviewer final decision: PASS, REVIEW, or REWORK.",
    )


class InspectionListResponse(BaseModel):
    items: List[InspectionResponse]
    total: int
    limit: int
    offset: int


class DailyTrendItem(BaseModel):
    date: str
    inspections: int
    defects: int
    pass_suggested: int = 0
    review_suggested: int = 0
    rework_suggested: int = 0


class StatsResponse(BaseModel):
    total_inspections: int
    reviewed_count: int
    pending_review_count: int
    total_defects: int
    suggestions: Dict[str, int]
    final_decisions: Dict[str, int]
    defects_by_type: Dict[str, int]
    defects_by_section: Dict[str, int]
    inspections_by_section: Dict[str, int]
    daily_trends: List[DailyTrendItem]


class RecurringDefectItem(BaseModel):
    defect: str
    count: int
    share_pct: float
    avg_confidence: float
    affected_sections: List[str]


class SectionHotspotItem(BaseModel):
    section: str
    defect: str
    count: int
    avg_confidence: float
    rework_suggested_count: int


class ReportRequest(BaseModel):
    days: Optional[int] = Field(
        default=7,
        ge=1,
        le=365,
        description="Trailing number of days to include (null for all time). Defaults to 7 days.",
    )
    section: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Optional production section filter.",
    )
    repeat_threshold: int = Field(
        default=2,
        ge=2,
        le=50,
        description="Minimum occurrences required to classify a defect as recurring.",
    )


class ReportResponse(BaseModel):
    generated_at: datetime
    period_start: Optional[str]
    period_end: str
    days: Optional[int]
    section_filter: Optional[str]
    repeat_threshold: int
    generation_mode: Literal["llm", "deterministic_fallback"]
    llm_model: Optional[str] = None
    executive_summary: str
    report_markdown: str
    recommendations: List[str]
    metrics: StatsResponse
    recurring_defects: List[RecurringDefectItem]
    section_hotspots: List[SectionHotspotItem]
