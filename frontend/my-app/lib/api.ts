import type {
  DecisionType,
  FinalDecisionFilter,
  HealthResponse,
  Inspection,
  InspectionListResponse,
  ReportRequest,
  ReportResponse,
  StatsResponse,
} from "./types";

const RAW_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://127.0.0.1:8000";

export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function resolveMediaUrl(relativeOrAbsolute: string | null | undefined): string {
  if (!relativeOrAbsolute) return "";
  if (
    relativeOrAbsolute.startsWith("http://") ||
    relativeOrAbsolute.startsWith("https://")
  ) {
    return relativeOrAbsolute;
  }
  const normalized = relativeOrAbsolute.startsWith("/")
    ? relativeOrAbsolute
    : `/${relativeOrAbsolute}`;
  return `${API_BASE_URL}${normalized}`;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
      return body.detail[0].msg;
    }
  } catch {
    // Fallback to HTTP status text
  }
  return response.statusText || `Request failed (${response.status})`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      `Cannot reach FastAPI backend at ${API_BASE_URL}. Verify the backend server is running.`,
      0
    );
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiError(message, response.status);
  }

  return (await response.json()) as T;
}

export function getHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/health");
}

export function getStats(days?: number): Promise<StatsResponse> {
  const query = days ? `?days=${encodeURIComponent(String(days))}` : "";
  return requestJson<StatsResponse>(`/stats${query}`);
}

export interface InspectionQueryParams {
  limit?: number;
  offset?: number;
  section?: string;
  suggestion?: DecisionType;
  final_decision?: FinalDecisionFilter;
  defect?: string;
}

export function getInspections(
  params: InspectionQueryParams = {}
): Promise<InspectionListResponse> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  if (params.section) search.set("section", params.section);
  if (params.suggestion) search.set("suggestion", params.suggestion);
  if (params.final_decision) search.set("final_decision", params.final_decision);
  if (params.defect) search.set("defect", params.defect);

  const qs = search.toString();
  return requestJson<InspectionListResponse>(qs ? `/inspections?${qs}` : "/inspections");
}

export function getInspectionById(id: number): Promise<Inspection> {
  return requestJson<Inspection>(`/inspections/${id}`);
}

export function createInspection(
  section: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<Inspection> {
  // Use XMLHttpRequest when progress reporting is requested so large uploads show real transfer progress.
  if (onProgress && typeof XMLHttpRequest !== "undefined") {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE_URL}/inspections`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const pct = Math.min(95, Math.round((event.loaded / event.total) * 100));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        onProgress(100);
        try {
          const parsed = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed as Inspection);
          } else {
            const detail =
              typeof parsed?.detail === "string"
                ? parsed.detail
                : `Upload failed (${xhr.status})`;
            reject(new ApiError(detail, xhr.status));
          }
        } catch {
          reject(new ApiError(`Unexpected response (${xhr.status})`, xhr.status));
        }
      };

      xhr.onerror = () => {
        reject(
          new ApiError(
            `Cannot reach FastAPI backend at ${API_BASE_URL}. Verify the backend server is running.`,
            0
          )
        );
      };

      const formData = new FormData();
      formData.append("section", section);
      formData.append("file", file);
      xhr.send(formData);
    });
  }

  const formData = new FormData();
  formData.append("section", section);
  formData.append("file", file);
  return requestJson<Inspection>("/inspections", {
    method: "POST",
    body: formData,
  });
}

export function reviewInspection(
  id: number,
  finalDecision: DecisionType
): Promise<Inspection> {
  return requestJson<Inspection>(`/inspections/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ final_decision: finalDecision }),
  });
}

export function generateReport(payload: ReportRequest): Promise<ReportResponse> {
  return requestJson<ReportResponse>("/report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
