"use client";

import React, { useEffect, useState } from "react";
import { ApiError, getStats } from "@/lib/api";
import { formatDefectLabel, getDefectColor } from "@/lib/format";
import type { StatsResponse } from "@/lib/types";
import { DefectsDonutChart } from "@/components/DefectsDonutChart";
import {
  InspectionTrendsChart,
  type TrendWindow,
} from "@/components/InspectionTrendsChart";

export default function AnalyticsPage() {
  const [selectedDays, setSelectedDays] = useState<TrendWindow>(30);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getStats(selectedDays)
      .then((data) => {
        if (!active) return;
        setStats(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load analytics metrics."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDays]);

  function handleSelectDays(days: TrendWindow) {
    setLoading(true);
    setSelectedDays(days);
  }

  const sectionEntries = Object.entries(stats?.inspections_by_section ?? {});
  const maxSectionCount = Math.max(
    1,
    ...sectionEntries.map(([sec, count]) =>
      Math.max(count, stats?.defects_by_section[sec] ?? 0)
    )
  );

  const defectEntries = Object.entries(stats?.defects_by_type ?? {});
  const maxDefectCount = Math.max(1, ...defectEntries.map(([, c]) => c));

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-[6px] border border-[#ECC0B9] bg-[#FBEAE7] px-4 py-3 text-sm text-[#9B2C1E]">
          {error}
        </div>
      )}

      {/* Top Row: Trends & Donut */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <InspectionTrendsChart
            trends={stats?.daily_trends ?? []}
            selectedDays={selectedDays}
            onSelectDays={handleSelectDays}
            loading={loading}
          />
        </div>
        <div className="lg:col-span-5">
          <DefectsDonutChart
            defectsByType={stats?.defects_by_type ?? {}}
            totalDefects={stats?.total_defects ?? 0}
          />
        </div>
      </div>

      {/* Bottom Row: Section Concentration & Defect Class Bars */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Defects & Inspections by Section */}
        <section className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)] lg:col-span-6">
          <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
            Defects by Production Section
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Comparison of inspection volume vs. total detected surface defects per line.
          </p>

          {sectionEntries.length === 0 ? (
            <div className="mt-6 rounded border border-dashed border-[var(--border-hairline)] bg-[var(--header-bg)] py-10 text-center text-xs text-[var(--ink-muted)]">
              No section telemetry recorded yet.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {sectionEntries.map(([section, inspectionCount]) => {
                const defectCount = stats?.defects_by_section[section] ?? 0;
                return (
                  <div key={section} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {section}
                      </span>
                      <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
                        {inspectionCount} inspections · {defectCount} defects
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-inset)]">
                        <div
                          className="h-full bg-[#1B3B5A]"
                          style={{
                            width: `${Math.max(
                              4,
                              (inspectionCount / maxSectionCount) * 100
                            )}%`,
                          }}
                          title={`Inspections: ${inspectionCount}`}
                        />
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-inset)]">
                        <div
                          className="h-full bg-[#C23B29]"
                          style={{
                            width: `${
                              defectCount === 0
                                ? 0
                                : Math.max(4, (defectCount / maxSectionCount) * 100)
                            }%`,
                          }}
                          title={`Defects: ${defectCount}`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center gap-5 pt-2 text-[11px] text-[var(--ink-secondary)]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1B3B5A]" />
                  Inspections
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#C23B29]" />
                  Defects Detected
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Defect Counts & Decision Matrix */}
        <section className="space-y-4 lg:col-span-6">
          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Defect Instance Counts
            </h2>
            {defectEntries.length === 0 ? (
              <div className="mt-4 rounded border border-dashed border-[var(--border-hairline)] bg-[var(--header-bg)] py-8 text-center text-xs text-[var(--ink-muted)]">
                No defect instances logged yet.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {defectEntries.map(([name, count]) => (
                  <div key={name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[var(--ink-primary)]">
                        {formatDefectLabel(name)}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--ink-secondary)]">
                        {count}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-inset)]">
                      <div
                        className="h-full"
                        style={{
                          width: `${(count / maxDefectCount) * 100}%`,
                          backgroundColor: getDefectColor(name),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Human Review Coverage
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { label: "Confirmed Pass", key: "PASS", color: "#1B6B46" },
                  { label: "Confirmed Review", key: "REVIEW", color: "#B5670E" },
                  { label: "Confirmed Rework", key: "REWORK", color: "#C23B29" },
                  { label: "Pending Review", key: "PENDING", color: "#595E68" },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--header-bg)] p-3"
                >
                  <div className="text-[11px] font-medium text-[var(--ink-secondary)]">
                    {item.label}
                  </div>
                  <div
                    className="mt-1 font-mono text-xl font-bold tabular-nums"
                    style={{ color: item.color }}
                  >
                    {stats?.final_decisions[item.key] ?? 0}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
