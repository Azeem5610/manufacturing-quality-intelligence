from datetime import datetime, timezone
import json
import logging
import re
from typing import Any, Callable, Dict, List, Optional, TypedDict

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI
from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from app.config import (
    DEFAULT_REPORT_DAYS,
    LLM_API_KEY,
    LLM_BASE_URL,
    LLM_MODEL,
    LLM_TIMEOUT_SECONDS,
    REPEAT_DEFECT_MIN_COUNT,
)
from app.models import Inspection
from app.schemas import (
    RecurringDefectItem,
    ReportResponse,
    SectionHotspotItem,
    StatsResponse,
)
from app.services.analytics_service import (
    analyze_repeat_defects,
    compute_stats_from_records,
    fetch_inspections_in_window,
)

logger = logging.getLogger(__name__)

LLMInvoker = Callable[[str, str], str]

SYSTEM_PROMPT = """You are a senior manufacturing quality engineer writing an executive quality report for a steel surface inspection platform.

STRICT GROUNDING RULES:
1. Use ONLY the exact numbers, dates, production sections, defect classes, and repeat-defect counts provided in the JSON input.
2. NEVER invent, estimate, extrapolate, or modify any count, percentage, date, confidence score, or trend.
3. NEVER claim root causes in machinery or metallurgy unless framed strictly as general inspection follow-up checks on the observed sections.
4. If a metric is 0 or a list is empty, state that explicitly.
5. Return ONLY a valid JSON object (no surrounding markdown prose) with exactly these keys:
   - "executive_summary": concise 2-3 sentence summary citing exact supplied counts.
   - "report_markdown": clean Markdown report with sections "## Period Overview", "## Recurring Defects & Section Hotspots", and "## Human Review & Triage Status" using only supplied facts.
   - "recommendations": array of 2-4 concrete, grounded operational follow-up actions tied strictly to the observed sections, defect types, or pending review backlog."""


class ReportGraphState(TypedDict, total=False):
    days: Optional[int]
    section: Optional[str]
    repeat_threshold: int
    records: List[Inspection]
    period_start: Optional[str]
    period_end: str
    metrics: StatsResponse
    recurring_defects: List[RecurringDefectItem]
    section_hotspots: List[SectionHotspotItem]
    generation_mode: str
    llm_model: Optional[str]
    executive_summary: str
    report_markdown: str
    recommendations: List[str]


def _format_defect_display(name: str) -> str:
    return name.replace("_", " ").replace("-", "-").title()


def _build_deterministic_narrative(
    period_start: Optional[str],
    period_end: str,
    days: Optional[int],
    section_filter: Optional[str],
    repeat_threshold: int,
    metrics: StatsResponse,
    recurring_defects: List[RecurringDefectItem],
    section_hotspots: List[SectionHotspotItem],
) -> Dict[str, Any]:
    window_label = f"trailing {days} day(s)" if days is not None else "all recorded history"
    scope_label = f"section '{section_filter}'" if section_filter else "all production sections"

    if metrics.total_inspections == 0:
        summary = (
            f"No steel surface inspections were recorded during the {window_label} "
            f"for {scope_label} (ending {period_end[:10]})."
        )
        markdown = (
            f"## Period Overview\n"
            f"- **Window:** {period_start[:10] if period_start else 'Beginning'} to {period_end[:10]} ({window_label})\n"
            f"- **Scope:** {scope_label}\n"
            f"- **Total Inspections:** 0\n"
            f"- **Total Defects Detected:** 0\n\n"
            f"## Recurring Defects & Section Hotspots\n"
            f"No inspection data is available in this window to evaluate recurring defects (threshold >= {repeat_threshold}).\n\n"
            f"## Human Review & Triage Status\n"
            f"0 records pending human sign-off."
        )
        recommendations = [
            "Upload steel surface images in the Inspection Workbench to begin populating quality metrics for this window.",
        ]
        return {
            "executive_summary": summary,
            "report_markdown": markdown,
            "recommendations": recommendations,
        }

    top_recurring = recurring_defects[0] if recurring_defects else None
    summary_parts = [
        f"Across {metrics.total_inspections} inspection(s) in the {window_label} ({scope_label}), "
        f"YOLO11 detected {metrics.total_defects} total defect instance(s).",
        f"AI triage suggested {metrics.suggestions.get('PASS', 0)} PASS, "
        f"{metrics.suggestions.get('REVIEW', 0)} REVIEW, and {metrics.suggestions.get('REWORK', 0)} REWORK; "
        f"{metrics.reviewed_count} inspection(s) have human sign-off and {metrics.pending_review_count} remain pending.",
    ]
    if top_recurring:
        summary_parts.append(
            f"Top recurring defect: {_format_defect_display(top_recurring.defect)} "
            f"({top_recurring.count} occurrences, {top_recurring.share_pct}% of defects)."
        )
    else:
        summary_parts.append(
            f"No defect class reached the recurring threshold of {repeat_threshold} occurrences."
        )
    summary = " ".join(summary_parts)

    recurring_lines = (
        [
            f"- **{_format_defect_display(item.defect)}**: {item.count} occurrences "
            f"({item.share_pct}% of total defects, avg confidence {(item.avg_confidence * 100):.1f}%) "
            f"across {', '.join(item.affected_sections)}"
            for item in recurring_defects
        ]
        if recurring_defects
        else [f"- No defect class reached >= {repeat_threshold} occurrences."]
    )

    hotspot_lines = (
        [
            f"- **{h.section} — {_format_defect_display(h.defect)}**: {h.count} occurrences "
            f"(avg confidence {(h.avg_confidence * 100):.1f}%, {h.rework_suggested_count} rework-suggested)"
            for h in section_hotspots
        ]
        if section_hotspots
        else [f"- No single section/defect pair reached >= {repeat_threshold} occurrences."]
    )

    markdown = "\n".join(
        [
            "## Period Overview",
            f"- **Window:** {period_start[:10] if period_start else 'Beginning'} to {period_end[:10]} ({window_label})",
            f"- **Scope:** {scope_label}",
            f"- **Total Inspections:** {metrics.total_inspections}",
            f"- **Total Defects Detected:** {metrics.total_defects}",
            "",
            f"## Recurring Defects & Section Hotspots (Threshold >= {repeat_threshold})",
            *recurring_lines,
            "",
            "### Section Hotspots",
            *hotspot_lines,
            "",
            "## Human Review & Triage Status",
            f"- **AI Triage Suggestions:** PASS={metrics.suggestions.get('PASS', 0)}, "
            f"REVIEW={metrics.suggestions.get('REVIEW', 0)}, REWORK={metrics.suggestions.get('REWORK', 0)}",
            f"- **Human Final Decisions:** PASS={metrics.final_decisions.get('PASS', 0)}, "
            f"REVIEW={metrics.final_decisions.get('REVIEW', 0)}, REWORK={metrics.final_decisions.get('REWORK', 0)}, "
            f"PENDING={metrics.final_decisions.get('PENDING', 0)}",
        ]
    )

    recommendations: List[str] = []
    if metrics.pending_review_count > 0:
        recommendations.append(
            f"Complete human quality sign-off for the {metrics.pending_review_count} pending inspection(s) in Inspection History."
        )
    if section_hotspots:
        top_spot = section_hotspots[0]
        recommendations.append(
            f"Prioritize surface audit in {top_spot.section} targeting repeated {_format_defect_display(top_spot.defect)} detections ({top_spot.count} occurrences)."
        )
    elif recurring_defects:
        recommendations.append(
            f"Monitor {_format_defect_display(recurring_defects[0].defect)} across {', '.join(recurring_defects[0].affected_sections)} ({recurring_defects[0].count} occurrences)."
        )
    if metrics.suggestions.get("REWORK", 0) > 0:
        recommendations.append(
            f"Verify disposition on all {metrics.suggestions.get('REWORK', 0)} rework-suggested inspection(s) before downstream coil/sheet processing."
        )
    if not recommendations:
        recommendations.append(
            "Continue scheduled optical surface sampling; no recurring defect clusters exceeded thresholds in this window."
        )

    return {
        "executive_summary": summary,
        "report_markdown": markdown,
        "recommendations": recommendations,
    }


def _extract_json_payload(raw_text: str) -> Dict[str, Any]:
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("LLM response JSON must be an object.")
    summary = str(parsed["executive_summary"]).strip()
    markdown = str(parsed["report_markdown"]).strip()
    recs_raw = parsed["recommendations"]
    if not isinstance(recs_raw, list):
        raise ValueError("LLM recommendations must be a list.")
    recommendations = [str(item).strip() for item in recs_raw if str(item).strip()]
    if not summary or not markdown:
        raise ValueError("LLM report fields cannot be empty.")
    return {
        "executive_summary": summary,
        "report_markdown": markdown,
        "recommendations": recommendations,
    }


def _default_llm_invoker(system_prompt: str, user_prompt: str) -> str:
    if not LLM_API_KEY:
        raise RuntimeError("No LLM API key configured.")
    client = ChatOpenAI(
        api_key=LLM_API_KEY,
        base_url=LLM_BASE_URL,
        model=LLM_MODEL,
        temperature=0.1,
        timeout=LLM_TIMEOUT_SECONDS,
    )
    response = client.invoke(
        [
            SystemMessage(content=system_prompt),
            HumanMessage(content=user_prompt),
        ]
    )
    content = response.content
    if isinstance(content, list):
        content = "".join(
            part.get("text", "") if isinstance(part, dict) else str(part)
            for part in content
        )
    return str(content)


def build_report_graph(
    db: Session,
    llm_invoker: Optional[LLMInvoker] = None,
    llm_model_name: Optional[str] = None,
):
    """Build the 3-node LangGraph report pipeline: fetch_metrics -> analyze_repeat_defects -> write_report."""

    def fetch_metrics_node(state: ReportGraphState) -> ReportGraphState:
        days = state.get("days", DEFAULT_REPORT_DAYS)
        section = state.get("section")
        records, start_dt, end_dt = fetch_inspections_in_window(
            db=db,
            days=days,
            section=section,
        )
        metrics = compute_stats_from_records(records)
        return {
            "records": records,
            "period_start": start_dt.isoformat() if start_dt is not None else None,
            "period_end": end_dt.isoformat(),
            "metrics": metrics,
        }

    def analyze_repeat_defects_node(state: ReportGraphState) -> ReportGraphState:
        records = state["records"]
        metrics = state["metrics"]
        threshold = state.get("repeat_threshold", REPEAT_DEFECT_MIN_COUNT)
        analysis = analyze_repeat_defects(
            inspections=records,
            total_defects=metrics.total_defects,
            repeat_threshold=threshold,
        )
        return {
            "recurring_defects": analysis["recurring_defects"],
            "section_hotspots": analysis["section_hotspots"],
        }

    def write_report_node(state: ReportGraphState) -> ReportGraphState:
        metrics = state["metrics"]
        recurring = state["recurring_defects"]
        hotspots = state["section_hotspots"]
        days = state.get("days")
        section_filter = state.get("section")
        period_start = state.get("period_start")
        period_end = state["period_end"]
        threshold = state.get("repeat_threshold", REPEAT_DEFECT_MIN_COUNT)

        facts_payload = {
            "period_start": period_start,
            "period_end": period_end,
            "days": days,
            "section_filter": section_filter,
            "repeat_threshold": threshold,
            "metrics": metrics.model_dump(),
            "recurring_defects": [item.model_dump() for item in recurring],
            "section_hotspots": [item.model_dump() for item in hotspots],
        }

        invoker = llm_invoker or (_default_llm_invoker if LLM_API_KEY else None)
        resolved_model = llm_model_name or (LLM_MODEL if LLM_API_KEY else None)

        if metrics.total_inspections > 0 and invoker is not None:
            user_prompt = (
                "Generate the quality intelligence report using ONLY these verified database facts:\n\n"
                + json.dumps(facts_payload, indent=2)
            )
            try:
                raw_response = invoker(SYSTEM_PROMPT, user_prompt)
                parsed = _extract_json_payload(raw_response)
                return {
                    "generation_mode": "llm",
                    "llm_model": resolved_model,
                    **parsed,
                }
            except Exception as exc:
                logger.warning("LLM report generation fell back to deterministic mode: %s", exc)

        fallback = _build_deterministic_narrative(
            period_start=period_start,
            period_end=period_end,
            days=days,
            section_filter=section_filter,
            repeat_threshold=threshold,
            metrics=metrics,
            recurring_defects=recurring,
            section_hotspots=hotspots,
        )
        return {
            "generation_mode": "deterministic_fallback",
            "llm_model": None,
            **fallback,
        }

    graph = StateGraph(ReportGraphState)
    graph.add_node("fetch_metrics", fetch_metrics_node)
    graph.add_node("analyze_repeat_defects", analyze_repeat_defects_node)
    graph.add_node("write_report", write_report_node)

    graph.add_edge(START, "fetch_metrics")
    graph.add_edge("fetch_metrics", "analyze_repeat_defects")
    graph.add_edge("analyze_repeat_defects", "write_report")
    graph.add_edge("write_report", END)

    return graph.compile()


def generate_quality_report(
    db: Session,
    days: Optional[int] = DEFAULT_REPORT_DAYS,
    section: Optional[str] = None,
    repeat_threshold: int = REPEAT_DEFECT_MIN_COUNT,
    llm_invoker: Optional[LLMInvoker] = None,
    llm_model_name: Optional[str] = None,
) -> ReportResponse:
    cleaned_section = section.strip() if section and section.strip() else None
    compiled = build_report_graph(
        db=db,
        llm_invoker=llm_invoker,
        llm_model_name=llm_model_name,
    )
    final_state = compiled.invoke(
        {
            "days": days,
            "section": cleaned_section,
            "repeat_threshold": repeat_threshold,
        }
    )

    return ReportResponse(
        generated_at=datetime.now(timezone.utc),
        period_start=final_state.get("period_start"),
        period_end=final_state["period_end"],
        days=days,
        section_filter=cleaned_section,
        repeat_threshold=repeat_threshold,
        generation_mode=final_state["generation_mode"],
        llm_model=final_state.get("llm_model"),
        executive_summary=final_state["executive_summary"],
        report_markdown=final_state["report_markdown"],
        recommendations=final_state["recommendations"],
        metrics=final_state["metrics"],
        recurring_defects=final_state["recurring_defects"],
        section_hotspots=final_state["section_hotspots"],
    )
