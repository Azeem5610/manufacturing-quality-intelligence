"use client";

import React, { useState } from "react";
import { ApiError, reviewInspection } from "@/lib/api";
import {
  formatDefectLabel,
  formatInspectionCode,
  formatTimestamp,
  getDefectColor,
} from "@/lib/format";
import type { DecisionType, Inspection } from "@/lib/types";
import { BoundingBoxViewer } from "./BoundingBoxViewer";
import { DecisionText, StatusBadge } from "./StatusBadge";

interface InspectionReviewPanelProps {
  inspection: Inspection;
  onUpdated?: (updated: Inspection) => void;
}

const DECISION_ACTIONS: {
  value: DecisionType;
  label: string;
  hint: string;
  activeClass: string;
  idleClass: string;
}[] = [
  {
    value: "PASS",
    label: "Approve (Pass)",
    hint: "Release coil / sheet",
    activeClass: "border-[#1B6B46] bg-[#1B6B46] text-white",
    idleClass:
      "border-[#B8DEC9] bg-[#E6F2EC] text-[#1B6B46] hover:bg-[#1B6B46] hover:text-white",
  },
  {
    value: "REVIEW",
    label: "Hold for Review",
    hint: "Secondary QC check",
    activeClass: "border-[#B5670E] bg-[#B5670E] text-white",
    idleClass:
      "border-[#EBD0A4] bg-[#FBF1E1] text-[#B5670E] hover:bg-[#B5670E] hover:text-white",
  },
  {
    value: "REWORK",
    label: "Send to Rework",
    hint: "Reject / reprocess",
    activeClass: "border-[#C23B29] bg-[#C23B29] text-white",
    idleClass:
      "border-[#ECC0B9] bg-[#FBEAE7] text-[#C23B29] hover:bg-[#C23B29] hover:text-white",
  },
];

export function InspectionReviewPanel({
  inspection,
  onUpdated,
}: InspectionReviewPanelProps) {
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState<DecisionType | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleDecision(decision: DecisionType) {
    setSubmitting(decision);
    setSaveMessage(null);
    setErrorMessage(null);
    try {
      const updated = await reviewInspection(inspection.id, decision);
      setSaveMessage(`Human decision saved as ${decision}.`);
      onUpdated?.(updated);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Failed to save human decision."
      );
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Record Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-3.5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Inspection ID
            </div>
            <div className="flex items-center gap-2 font-mono text-sm font-semibold tabular-nums text-[var(--brand-primary)]">
              <span>{formatInspectionCode(inspection.id)}</span>
              {inspection.is_sample && (
                <span className="rounded border border-[var(--border-hairline)] bg-[var(--header-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Sample Data
                </span>
              )}
            </div>
          </div>

          <div className="h-7 w-px bg-[var(--border-subtle)] hidden sm:block" />

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Section
            </div>
            <div className="text-sm font-semibold text-[var(--ink-primary)]">
              {inspection.section}
            </div>
          </div>

          <div className="h-7 w-px bg-[var(--border-subtle)] hidden sm:block" />

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Captured
            </div>
            <div className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
              {formatTimestamp(inspection.created_at)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-[var(--ink-secondary)]">Status:</span>
          <StatusBadge decision={inspection.final_decision} />
        </div>
      </div>

      {/* Main Split: Optical Viewer (7) + Decision & Defect Telemetry (5) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <BoundingBoxViewer
            imageUrl={inspection.image_url}
            annotatedImageUrl={inspection.annotated_image_url}
            defects={inspection.defects}
            highlightedIndex={highlightedIndex}
            onHighlightIndex={setHighlightedIndex}
          />
        </div>

        <div className="space-y-4 xl:col-span-5">
          {/* AI Suggestion Card */}
          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                AI Rule Suggestion
              </span>
              <StatusBadge decision={inspection.suggestion} />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Provisional rule output based on YOLO11 detections (no detection =
              PASS, 25–49% = REVIEW, &ge;50% = REWORK). Final disposition requires
              operator sign-off.
            </p>
          </div>

          {/* Human Sign-off Controls */}
          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Human Quality Sign-Off
              </span>
              <DecisionText decision={inspection.final_decision} />
            </div>

            {inspection.reviewed_at && (
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                Reviewed: {formatTimestamp(inspection.reviewed_at)}
              </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3 xl:grid-cols-1">
              {DECISION_ACTIONS.map((action) => {
                const isSelected = inspection.final_decision === action.value;
                const isBusy = submitting === action.value;
                return (
                  <button
                    key={action.value}
                    type="button"
                    disabled={submitting !== null}
                    onClick={() => handleDecision(action.value)}
                    className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 text-left transition-colors disabled:opacity-60 ${
                      isSelected ? action.activeClass : action.idleClass
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold">
                        {isBusy ? "Saving..." : action.label}
                      </div>
                      <div
                        className={`text-[11px] ${
                          isSelected ? "text-white/85" : "opacity-80"
                        }`}
                      >
                        {action.hint}
                      </div>
                    </div>
                    {isSelected && (
                      <span className="font-mono text-[11px] font-semibold uppercase">
                        Confirmed
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {saveMessage && (
              <div className="mt-3 rounded border border-[#B8DEC9] bg-[#E6F2EC] px-3 py-2 text-xs font-medium text-[#1B6B46]">
                {saveMessage}
              </div>
            )}
            {errorMessage && (
              <div className="mt-3 rounded border border-[#ECC0B9] bg-[#FBEAE7] px-3 py-2 text-xs font-medium text-[#C23B29]">
                {errorMessage}
              </div>
            )}
          </div>

          {/* Detected Defects Breakdown */}
          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Detected Defects ({inspection.defects.length})
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                Hover row to highlight box
              </span>
            </div>

            {inspection.defects.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-[var(--ink-secondary)]">
                No surface defects detected above the 25% confidence threshold.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {inspection.defects.map((det, idx) => {
                  const color = getDefectColor(det.defect);
                  const active = highlightedIndex === idx;
                  return (
                    <div
                      key={`${det.defect}-${idx}`}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onMouseLeave={() => setHighlightedIndex(null)}
                      className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors ${
                        active ? "bg-[var(--canvas)]" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--ink-primary)]">
                            {formatDefectLabel(det.defect)}
                          </div>
                          <div className="truncate font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                            Box: [{det.box.map((v) => Math.round(v)).join(", ")}]
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="inline-block rounded border border-[var(--border-hairline)] bg-[var(--header-bg)] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                          {(det.confidence * 100).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
