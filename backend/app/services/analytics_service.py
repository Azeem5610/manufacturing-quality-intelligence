from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models import Inspection
from app.schemas import (
    DailyTrendItem,
    RecurringDefectItem,
    SectionHotspotItem,
    StatsResponse,
)


def fetch_inspections_in_window(
    db: Session,
    days: Optional[int] = None,
    section: Optional[str] = None,
    now_utc: Optional[datetime] = None,
) -> Tuple[List[Inspection], Optional[datetime], datetime]:
    """Deterministically fetch inspection records within an optional trailing day window."""
    end_dt = now_utc or datetime.now(timezone.utc)
    start_dt = end_dt - timedelta(days=days) if days is not None else None

    query = db.query(Inspection)
    if start_dt is not None:
        query = query.filter(Inspection.created_at >= start_dt)

    if section is not None and section.strip():
        query = query.filter(Inspection.section == section.strip())

    records = query.order_by(Inspection.created_at.asc(), Inspection.id.asc()).all()
    return records, start_dt, end_dt


def compute_stats_from_records(inspections: List[Inspection]) -> StatsResponse:
    """Compute exact dashboard/report metrics from persisted inspection rows."""
    suggestions_counter = Counter({"PASS": 0, "REVIEW": 0, "REWORK": 0})
    final_counter = Counter({"PASS": 0, "REVIEW": 0, "REWORK": 0, "PENDING": 0})
    defects_by_type: Counter[str] = Counter()
    defects_by_section: Counter[str] = Counter()
    inspections_by_section: Counter[str] = Counter()
    daily_buckets: dict[str, dict[str, int]] = defaultdict(
        lambda: {
            "inspections": 0,
            "defects": 0,
            "pass_suggested": 0,
            "review_suggested": 0,
            "rework_suggested": 0,
        }
    )

    reviewed_count = 0
    total_defects = 0

    for record in inspections:
        suggestions_counter[record.suggestion] += 1

        if record.final_decision is None:
            final_counter["PENDING"] += 1
        else:
            final_counter[record.final_decision] += 1
            reviewed_count += 1

        inspections_by_section[record.section] += 1

        record_defects = record.defects or []
        defect_len = len(record_defects)
        total_defects += defect_len
        defects_by_section[record.section] += defect_len

        for item in record_defects:
            defect_name = item.get("defect")
            if defect_name:
                defects_by_type[defect_name] += 1

        if record.created_at is not None:
            dt = record.created_at
            day_key = (
                dt.astimezone(timezone.utc).date().isoformat()
                if dt.tzinfo is not None
                else dt.date().isoformat()
            )
            daily_buckets[day_key]["inspections"] += 1
            daily_buckets[day_key]["defects"] += defect_len
            if record.suggestion == "PASS":
                daily_buckets[day_key]["pass_suggested"] += 1
            elif record.suggestion == "REVIEW":
                daily_buckets[day_key]["review_suggested"] += 1
            elif record.suggestion == "REWORK":
                daily_buckets[day_key]["rework_suggested"] += 1

    daily_trends = [
        DailyTrendItem(date=day_key, **daily_buckets[day_key])
        for day_key in sorted(daily_buckets.keys())
    ]

    return StatsResponse(
        total_inspections=len(inspections),
        reviewed_count=reviewed_count,
        pending_review_count=len(inspections) - reviewed_count,
        total_defects=total_defects,
        suggestions=dict(suggestions_counter),
        final_decisions=dict(final_counter),
        defects_by_type=dict(defects_by_type.most_common()),
        defects_by_section=dict(defects_by_section.most_common()),
        inspections_by_section=dict(inspections_by_section.most_common()),
        daily_trends=daily_trends,
    )


def compute_inspection_stats(
    db: Session,
    days: Optional[int] = None,
    section: Optional[str] = None,
) -> StatsResponse:
    """Shared deterministic entry point used by both GET /stats and POST /report."""
    records, _, _ = fetch_inspections_in_window(db=db, days=days, section=section)
    return compute_stats_from_records(records)


def analyze_repeat_defects(
    inspections: List[Inspection],
    total_defects: int,
    repeat_threshold: int = 2,
) -> Dict[str, Any]:
    """Identify recurring defect classes and (section, defect) hotspots deterministically."""
    defect_confidences: Dict[str, List[float]] = defaultdict(list)
    defect_sections: Dict[str, set[str]] = defaultdict(set)

    cluster_confidences: Dict[Tuple[str, str], List[float]] = defaultdict(list)
    cluster_rework_inspections: Dict[Tuple[str, str], set[int]] = defaultdict(set)

    for record in inspections:
        for item in record.defects or []:
            defect_name = item.get("defect")
            if not defect_name:
                continue
            conf = float(item.get("confidence", 0.0))
            defect_confidences[defect_name].append(conf)
            defect_sections[defect_name].add(record.section)

            key = (record.section, defect_name)
            cluster_confidences[key].append(conf)
            if record.suggestion == "REWORK":
                cluster_rework_inspections[key].add(record.id)

    recurring_defects: List[RecurringDefectItem] = []
    for defect_name, confs in defect_confidences.items():
        count = len(confs)
        if count >= repeat_threshold:
            share_pct = round((count / total_defects) * 100, 1) if total_defects > 0 else 0.0
            recurring_defects.append(
                RecurringDefectItem(
                    defect=defect_name,
                    count=count,
                    share_pct=share_pct,
                    avg_confidence=round(sum(confs) / count, 4),
                    affected_sections=sorted(defect_sections[defect_name]),
                )
            )
    recurring_defects.sort(key=lambda item: (-item.count, item.defect))

    section_hotspots: List[SectionHotspotItem] = []
    for (section_name, defect_name), confs in cluster_confidences.items():
        count = len(confs)
        if count >= repeat_threshold:
            section_hotspots.append(
                SectionHotspotItem(
                    section=section_name,
                    defect=defect_name,
                    count=count,
                    avg_confidence=round(sum(confs) / count, 4),
                    rework_suggested_count=len(cluster_rework_inspections[(section_name, defect_name)]),
                )
            )
    section_hotspots.sort(key=lambda item: (-item.count, item.section, item.defect))

    return {
        "recurring_defects": recurring_defects,
        "section_hotspots": section_hotspots,
    }
