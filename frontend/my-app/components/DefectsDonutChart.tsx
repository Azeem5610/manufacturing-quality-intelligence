"use client";

import React, { useState } from "react";
import { DEFECT_CLASSES, formatDefectLabel, getDefectColor } from "@/lib/format";
import { DonutIcon } from "./icons";

interface DefectsDonutChartProps {
  defectsByType: Record<string, number>;
  totalDefects: number;
}

export function DefectsDonutChart({
  defectsByType,
  totalDefects,
}: DefectsDonutChartProps) {
  const [hoveredDefect, setHoveredDefect] = useState<string | null>(null);

  const orderedClasses = Array.from(
    new Set([...Object.keys(defectsByType), ...DEFECT_CLASSES])
  );

  const entries = orderedClasses
    .map((name) => ({
      name,
      count: defectsByType[name] ?? 0,
      color: getDefectColor(name),
      pct: totalDefects > 0 ? ((defectsByType[name] ?? 0) / totalDefects) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const radius = 58;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;

  const segments = entries
    .filter((e) => e.count > 0)
    .reduce<
      Array<{
        name: string;
        count: number;
        color: string;
        pct: number;
        dashLength: number;
        dashOffset: number;
        cumulativeAfter: number;
      }>
    >((acc, entry) => {
      const prevFraction = acc.length > 0 ? acc[acc.length - 1].cumulativeAfter : 0;
      const fraction = totalDefects > 0 ? entry.count / totalDefects : 0;
      const dashLength = fraction * circumference;
      const dashOffset = -prevFraction * circumference;
      acc.push({
        ...entry,
        dashLength,
        dashOffset,
        cumulativeAfter: prevFraction + fraction,
      });
      return acc;
    }, []);

  const activeEntry = hoveredDefect
    ? entries.find((e) => e.name === hoveredDefect)
    : null;

  return (
    <div className="flex h-full flex-col rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--surface-inset)] text-[var(--brand-primary)]">
          <DonutIcon className="h-3.5 w-3.5" />
        </span>
        <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
          Defects by Type
        </h2>
      </div>

      <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-6 sm:flex-row sm:justify-between">
        <div className="relative flex h-[170px] w-[170px] shrink-0 items-center justify-center">
          <svg
            viewBox="0 0 160 160"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label="Defects by type distribution"
          >
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="transparent"
              stroke="#EAE7E0"
              strokeWidth={strokeWidth}
            />
            {segments.map((seg) => {
              const isDimmed = hoveredDefect !== null && hoveredDefect !== seg.name;
              return (
                <circle
                  key={seg.name}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth={hoveredDefect === seg.name ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${Math.max(0, seg.dashLength - 1.5)} ${circumference}`}
                  strokeDashoffset={seg.dashOffset}
                  opacity={isDimmed ? 0.35 : 1}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHoveredDefect(seg.name)}
                  onMouseLeave={() => setHoveredDefect(null)}
                />
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[24px] font-bold leading-none tabular-nums text-[var(--ink-primary)]">
              {activeEntry ? activeEntry.count.toLocaleString() : totalDefects.toLocaleString()}
            </span>
            <span className="mt-1 max-w-[92px] truncate text-[11px] font-medium text-[var(--ink-secondary)]">
              {activeEntry ? formatDefectLabel(activeEntry.name) : "Total Defects"}
            </span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-2.5">
          {entries.map((entry) => (
            <div
              key={entry.name}
              onMouseEnter={() => setHoveredDefect(entry.name)}
              onMouseLeave={() => setHoveredDefect(null)}
              className={`flex items-center justify-between gap-3 rounded px-1.5 py-0.5 text-xs transition-colors ${
                hoveredDefect === entry.name ? "bg-[var(--canvas)]" : ""
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="truncate font-medium text-[var(--ink-primary)]">
                  {formatDefectLabel(entry.name)}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[12px] tabular-nums text-[var(--ink-secondary)]">
                {entry.pct.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
