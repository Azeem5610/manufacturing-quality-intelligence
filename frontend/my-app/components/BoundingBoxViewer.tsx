"use client";

import React, { useState } from "react";
import { resolveMediaUrl } from "@/lib/api";
import { formatDefectLabel, getDefectColor } from "@/lib/format";
import type { DefectDetection } from "@/lib/types";

interface BoundingBoxViewerProps {
  imageUrl: string;
  annotatedImageUrl: string | null;
  defects: DefectDetection[];
  highlightedIndex: number | null;
  onHighlightIndex: (idx: number | null) => void;
}

type ViewMode = "overlay" | "annotated" | "original";

export function BoundingBoxViewer({
  imageUrl,
  annotatedImageUrl,
  defects,
  highlightedIndex,
  onHighlightIndex,
}: BoundingBoxViewerProps) {
  const [mode, setMode] = useState<ViewMode>("overlay");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    null
  );

  const originalSrc = resolveMediaUrl(imageUrl);
  const annotatedSrc = resolveMediaUrl(annotatedImageUrl);
  const activeSrc =
    mode === "annotated" && annotatedSrc ? annotatedSrc : originalSrc;

  return (
    <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] px-4 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
          Optical Surface Frame
        </span>

        <div className="inline-flex overflow-hidden rounded border border-[var(--border-hairline)] bg-white">
          {(
            [
              { id: "overlay", label: "Interactive Overlay", disabled: false },
              {
                id: "annotated",
                label: "YOLO Annotated",
                disabled: !annotatedSrc,
              },
              { id: "original", label: "Original", disabled: false },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={tab.disabled}
                onClick={() => setMode(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? "bg-[var(--brand-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-inset)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Optical stage */}
      <div className="relative flex min-h-[320px] items-center justify-center bg-[#14171C] p-4">
        <div className="relative inline-block max-h-[460px] max-w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeSrc}
            alt="Inspected steel surface"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            className="block max-h-[440px] w-auto max-w-full rounded-[2px] object-contain"
          />

          {mode === "overlay" && naturalSize && defects.length > 0 && (
            <svg
              viewBox={`0 0 ${naturalSize.w} ${naturalSize.h}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
              aria-label="Detected defect bounding boxes"
            >
              {defects.map((det, idx) => {
                const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = det.box;
                const w = Math.max(0, x2 - x1);
                const h = Math.max(0, y2 - y1);
                const color = getDefectColor(det.defect);
                const isActive = highlightedIndex === idx;
                const isDimmed =
                  highlightedIndex !== null && highlightedIndex !== idx;
                const strokeW = Math.max(1.5, naturalSize.w / 160);
                const fontSize = Math.max(9, Math.round(naturalSize.w / 24));
                const labelText = `${formatDefectLabel(det.defect)} ${(
                  det.confidence * 100
                ).toFixed(0)}%`;
                const labelW = labelText.length * (fontSize * 0.56) + 8;
                const labelH = fontSize + 6;
                const labelY = y1 >= labelH + 2 ? y1 - labelH : y1 + 2;

                return (
                  <g
                    key={`${det.defect}-${idx}`}
                    opacity={isDimmed ? 0.35 : 1}
                    className="cursor-pointer"
                    onMouseEnter={() => onHighlightIndex(idx)}
                    onMouseLeave={() => onHighlightIndex(null)}
                  >
                    <rect
                      x={x1}
                      y={y1}
                      width={w}
                      height={h}
                      fill={isActive ? color : "transparent"}
                      fillOpacity={isActive ? 0.18 : 0}
                      stroke={color}
                      strokeWidth={isActive ? strokeW * 1.8 : strokeW}
                    />
                    <rect
                      x={x1}
                      y={labelY}
                      width={labelW}
                      height={labelH}
                      fill={color}
                      rx={1.5}
                    />
                    <text
                      x={x1 + 4}
                      y={labelY + fontSize}
                      fill="#FFFFFF"
                      fontSize={fontSize}
                      fontWeight="600"
                      fontFamily="monospace"
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--header-bg)] px-4 py-2 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
        <span>
          {naturalSize
            ? `Resolution: ${naturalSize.w} × ${naturalSize.h} px`
            : "Loading frame dimensions..."}
        </span>
        <span>
          {defects.length === 0
            ? "0 defects detected above 25% threshold"
            : `${defects.length} bounding box${defects.length === 1 ? "" : "es"} rendered`}
        </span>
      </div>
    </div>
  );
}
