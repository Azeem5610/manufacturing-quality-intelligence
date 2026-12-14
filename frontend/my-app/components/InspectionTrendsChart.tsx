"use client";

import React, { useState } from "react";
import type { DailyTrendItem } from "@/lib/types";
import { formatShortDate } from "@/lib/format";

export type TrendWindow = 7 | 30 | 90 | undefined;

interface InspectionTrendsChartProps {
  trends: DailyTrendItem[];
  selectedDays: TrendWindow;
  onSelectDays: (days: TrendWindow) => void;
  loading?: boolean;
}

const SERIES = [
  { key: "inspections", label: "Total", color: "#1B3B5A" },
  { key: "pass_suggested", label: "Passed", color: "#1B6B46" },
  { key: "review_suggested", label: "Review", color: "#D98A2B" },
  { key: "rework_suggested", label: "Rework", color: "#C23B29" },
] as const;

export function InspectionTrendsChart({
  trends,
  selectedDays,
  onSelectDays,
  loading = false,
}: InspectionTrendsChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 640;
  const height = 228;
  const pad = { top: 18, right: 20, bottom: 32, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    4,
    ...trends.map((d) =>
      Math.max(d.inspections, d.pass_suggested, d.review_suggested, d.rework_suggested)
    )
  );
  const yCeiling = Math.ceil(maxVal / 4) * 4;
  const yTicks = [0, yCeiling * 0.25, yCeiling * 0.5, yCeiling * 0.75, yCeiling];

  const getX = (index: number) => {
    if (trends.length <= 1) return pad.left + plotW / 2;
    return pad.left + (index / (trends.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    if (yCeiling === 0) return pad.top + plotH;
    return pad.top + plotH - (val / yCeiling) * plotH;
  };

  const labelStep = Math.max(1, Math.ceil(trends.length / 5));

  return (
    <div className="flex h-full flex-col rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--surface-inset)] text-[var(--brand-primary)]">
            <svg viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M2 13H14M3.5 11V7M7.5 11V4M11.5 11V6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </span>
          <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
            Inspection Trends
          </h2>
        </div>

        <div className="inline-flex overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--header-bg)]">
          {(
            [
              { label: "7D", value: 7 },
              { label: "30D", value: 30 },
              { label: "90D", value: 90 },
              { label: "ALL", value: undefined },
            ] as const
          ).map((opt) => {
            const active = selectedDays === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => onSelectDays(opt.value)}
                className={`px-3 py-1 font-mono text-xs font-medium transition-colors ${
                  active
                    ? "bg-[var(--brand-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-inset)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-4 text-xs text-[var(--ink-secondary)]">
        {SERIES.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      <div className="relative mt-2 flex-1">
        {loading ? (
          <div className="flex h-[228px] items-center justify-center font-mono text-xs text-[var(--ink-muted)]">
            Loading inspection trend telemetry...
          </div>
        ) : trends.length === 0 ? (
          <div className="flex h-[228px] flex-col items-center justify-center rounded border border-dashed border-[var(--border-hairline)] bg-[var(--header-bg)] text-center">
            <p className="text-sm font-medium text-[var(--ink-secondary)]">
              No inspection trends recorded yet
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Upload steel surface images in the Workbench to plot real daily inspection trends.
            </p>
          </div>
        ) : (
          <div className="relative">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-[228px] w-full overflow-visible"
              role="img"
              aria-label="Daily inspection trends line chart"
            >
              {yTicks.map((tick) => {
                const y = getY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={width - pad.right}
                      y2={y}
                      stroke="#E5E1D8"
                      strokeWidth="1"
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-[#7D838E] font-mono text-[11px]"
                    >
                      {Math.round(tick)}
                    </text>
                  </g>
                );
              })}

              {trends.map((item, idx) => {
                if (idx % labelStep !== 0 && idx !== trends.length - 1) return null;
                return (
                  <text
                    key={item.date}
                    x={getX(idx)}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-[#7D838E] font-mono text-[11px]"
                  >
                    {formatShortDate(item.date)}
                  </text>
                );
              })}

              {SERIES.map((series) => {
                const points = trends
                  .map((d, idx) => `${getX(idx)},${getY(d[series.key])}`)
                  .join(" ");
                return (
                  <g key={series.key}>
                    {trends.length > 1 && (
                      <polyline
                        fill="none"
                        stroke={series.color}
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={points}
                      />
                    )}
                    {trends.map((d, idx) => (
                      <circle
                        key={`${series.key}-${d.date}`}
                        cx={getX(idx)}
                        cy={getY(d[series.key])}
                        r={hoveredIdx === idx ? 4.5 : 3.2}
                        fill={series.color}
                        stroke="#FFFFFF"
                        strokeWidth="1.2"
                      />
                    ))}
                  </g>
                );
              })}

              {/* Invisible hover columns for crisp interaction */}
              {trends.map((d, idx) => {
                const x = getX(idx);
                const colWidth = trends.length > 1 ? plotW / trends.length : plotW;
                return (
                  <g key={`hover-${d.date}`}>
                    {hoveredIdx === idx && (
                      <line
                        x1={x}
                        y1={pad.top}
                        x2={x}
                        y2={pad.top + plotH}
                        stroke="#1B3B5A"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                        opacity="0.45"
                      />
                    )}
                    <rect
                      x={Math.max(pad.left, x - colWidth / 2)}
                      y={pad.top}
                      width={colWidth}
                      height={plotH}
                      fill="transparent"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    />
                  </g>
                );
              })}
            </svg>

            {hoveredIdx !== null && trends[hoveredIdx] && (
              <div className="pointer-events-none absolute right-3 top-2 rounded border border-[var(--border-hairline)] bg-white/95 px-3 py-2 text-xs shadow-sm">
                <div className="font-mono font-semibold text-[var(--ink-primary)]">
                  {trends[hoveredIdx].date}
                </div>
                <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono text-[11px] tabular-nums">
                  <span className="text-[#1B3B5A]">
                    Total: {trends[hoveredIdx].inspections}
                  </span>
                  <span className="text-[#1B6B46]">
                    Pass: {trends[hoveredIdx].pass_suggested}
                  </span>
                  <span className="text-[#B5670E]">
                    Review: {trends[hoveredIdx].review_suggested}
                  </span>
                  <span className="text-[#C23B29]">
                    Rework: {trends[hoveredIdx].rework_suggested}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
