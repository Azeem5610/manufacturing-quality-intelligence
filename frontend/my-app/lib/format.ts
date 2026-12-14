import type { DecisionType } from "./types";

export const DEFECT_CLASSES = [
  "crazing",
  "inclusion",
  "patches",
  "pitted_surface",
  "rolled-in_scale",
  "scratches",
] as const;

export const PRODUCTION_SECTIONS = [
  "Rolling Mill",
  "Cold Rolling",
  "Annealing",
  "Galvanizing",
  "Finishing Line",
] as const;

export const DEFECT_COLOR_MAP: Record<string, string> = {
  scratches: "#1B3B5A",
  inclusion: "#2A7B56",
  patches: "#DF8E2B",
  pitted_surface: "#C23B29",
  "rolled-in_scale": "#6D6A94",
  crazing: "#8F96A0",
};

export function getDefectColor(defectName: string): string {
  return DEFECT_COLOR_MAP[defectName] ?? "#4A5568";
}

export function formatDefectLabel(defectName: string): string {
  return defectName
    .split("_")
    .map((part) =>
      part
        .split("-")
        .map((sub) => (sub ? sub[0].toUpperCase() + sub.slice(1) : ""))
        .join("-")
    )
    .join(" ");
}

export function formatInspectionCode(id: number): string {
  return `MQI-${String(id).padStart(8, "0")}`;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
  }).format(parsed);
}

export function getDecisionStyle(decision: DecisionType | null | undefined): {
  label: string;
  textColor: string;
  bgColor: string;
  borderColor: string;
  barColor: string;
} {
  switch (decision) {
    case "PASS":
      return {
        label: "Pass",
        textColor: "#1B6B46",
        bgColor: "#E6F2EC",
        borderColor: "#B8DEC9",
        barColor: "#1B6B46",
      };
    case "REVIEW":
      return {
        label: "Review",
        textColor: "#B5670E",
        bgColor: "#FBF1E1",
        borderColor: "#EBD0A4",
        barColor: "#B5670E",
      };
    case "REWORK":
      return {
        label: "Rework",
        textColor: "#C23B29",
        bgColor: "#FBEAE7",
        borderColor: "#ECC0B9",
        barColor: "#C23B29",
      };
    default:
      return {
        label: "Pending",
        textColor: "#595E68",
        bgColor: "#EAE7E0",
        borderColor: "#D4D0C7",
        barColor: "#8F96A0",
      };
  }
}
