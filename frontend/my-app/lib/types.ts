export type DecisionType = "PASS" | "REVIEW" | "REWORK";
export type FinalDecisionFilter = DecisionType | "PENDING";

export interface DefectDetection {
  class_id: number;
  defect: string;
  confidence: number;
  box: [number, number, number, number] | number[];
}

export interface Inspection {
  id: number;
  image_path: string;
  annotated_image_path: string | null;
  image_url: string;
  annotated_image_url: string | null;
  section: string;
  defects: DefectDetection[];
  defect_count: number;
  suggestion: DecisionType;
  final_decision: DecisionType | null;
  is_sample: boolean;
  created_at: string;
  reviewed_at: string | null;
}

export interface InspectionListResponse {
  items: Inspection[];
  total: number;
  limit: number;
  offset: number;
}

export interface DailyTrendItem {
  date: string;
  inspections: number;
  defects: number;
  pass_suggested: number;
  review_suggested: number;
  rework_suggested: number;
}

export interface StatsResponse {
  total_inspections: number;
  reviewed_count: number;
  pending_review_count: number;
  total_defects: number;
  suggestions: Record<DecisionType, number>;
  final_decisions: Record<FinalDecisionFilter, number>;
  defects_by_type: Record<string, number>;
  defects_by_section: Record<string, number>;
  inspections_by_section: Record<string, number>;
  daily_trends: DailyTrendItem[];
}

export interface HealthResponse {
  status: string;
  database: string;
  model_loaded: boolean;
}

export interface RecurringDefectItem {
  defect: string;
  count: number;
  share_pct: number;
  avg_confidence: number;
  affected_sections: string[];
}

export interface SectionHotspotItem {
  section: string;
  defect: string;
  count: number;
  avg_confidence: number;
  rework_suggested_count: number;
}

export interface ReportRequest {
  days: number | null;
  section?: string | null;
  repeat_threshold?: number;
}

export interface ReportResponse {
  generated_at: string;
  period_start: string | null;
  period_end: string;
  days: number | null;
  section_filter: string | null;
  repeat_threshold: number;
  generation_mode: "llm" | "deterministic_fallback";
  llm_model: string | null;
  executive_summary: string;
  report_markdown: string;
  recommendations: string[];
  metrics: StatsResponse;
  recurring_defects: RecurringDefectItem[];
  section_hotspots: SectionHotspotItem[];
}
