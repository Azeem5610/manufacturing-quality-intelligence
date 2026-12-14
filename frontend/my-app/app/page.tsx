"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, getInspections, getStats } from "@/lib/api";
import { formatInspectionCode, formatTimestamp } from "@/lib/format";
import type { Inspection, StatsResponse } from "@/lib/types";
import { DefectsDonutChart } from "@/components/DefectsDonutChart";
import {
  InspectionTrendsChart,
  type TrendWindow,
} from "@/components/InspectionTrendsChart";
import { KpiCard } from "@/components/KpiCard";
import { DecisionText, StatusBadge } from "@/components/StatusBadge";
import {
  CheckSolidIcon,
  ClipboardIcon,
  CrossSolidIcon,
  HistoryIcon,
  WarningSolidIcon,
} from "@/components/icons";

export default function OverviewPage() {
  const router = useRouter();
  const [selectedDays, setSelectedDays] = useState<TrendWindow>(30);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [recent, setRecent] = useState<Inspection[]>([]);
  const [loading, setLoading] = useState(true);
  const [trendsLoading, setTrendsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = useCallback(async (days: TrendWindow) => {
    try {
      const [statsRes, recentRes] = await Promise.all([
        getStats(days),
        getInspections({ limit: 6, offset: 0 }),
      ]);
      return { statsRes, recentRes };
    } catch (err) {
      throw err;
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchOverview(selectedDays)
      .then(({ statsRes, recentRes }) => {
        if (!active) return;
        setStats(statsRes);
        setRecent(recentRes.items);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        const message =
          err instanceof ApiError
            ? err.message
            : "Unable to load quality telemetry from the backend.";
        setError(message);
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setTrendsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchOverview, selectedDays]);

  function handleSelectDays(days: TrendWindow) {
    setTrendsLoading(true);
    setSelectedDays(days);
  }

  function handleRetry() {
    setLoading(true);
    setError(null);
    fetchOverview(selectedDays)
      .then(({ statsRes, recentRes }) => {
        setStats(statsRes);
        setRecent(recentRes.items);
      })
      .catch((err) => {
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load quality telemetry from the backend."
        );
      })
      .finally(() => {
        setLoading(false);
        setTrendsLoading(false);
      });
  }

  const total = stats?.total_inspections ?? 0;
  const passCount = stats?.suggestions.PASS ?? 0;
  const reviewCount = stats?.suggestions.REVIEW ?? 0;
  const reworkCount = stats?.suggestions.REWORK ?? 0;
  const reviewedCount = stats?.reviewed_count ?? 0;
  const pendingCount = stats?.pending_review_count ?? 0;

  return (
    <div className="space-y-5">
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#ECC0B9] bg-[#FBEAE7] px-4 py-3 text-sm text-[#9B2C1E]">
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRetry}
            className="rounded border border-[#C23B29] bg-white px-3 py-1 text-xs font-medium text-[#C23B29] hover:bg-[#FBEAE7]"
          >
            Retry Connection
          </button>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Inspections"
          value={total}
          sublabel={loading ? "Syncing..." : `${reviewedCount} reviewed`}
          accentColor="#1B3B5A"
          iconColor="#1B3B5A"
          icon={<ClipboardIcon className="h-7 w-7" />}
        />
        <KpiCard
          label="Passed"
          value={passCount}
          sublabel={
            total > 0
              ? `${((passCount / total) * 100).toFixed(0)}% triage`
              : "0% triage"
          }
          accentColor="#1B6B46"
          iconColor="#1B6B46"
          icon={<CheckSolidIcon className="h-7 w-7" />}
        />
        <KpiCard
          label="Review"
          value={reviewCount}
          sublabel={`${pendingCount} awaiting sign-off`}
          accentColor="#D98A2B"
          iconColor="#D98A2B"
          icon={<WarningSolidIcon className="h-7 w-7" />}
        />
        <KpiCard
          label="Rework"
          value={reworkCount}
          sublabel={
            total > 0
              ? `${((reworkCount / total) * 100).toFixed(0)}% triage`
              : "0% triage"
          }
          accentColor="#C23B29"
          iconColor="#C23B29"
          icon={<CrossSolidIcon className="h-7 w-7" />}
        />
      </section>

      {/* Trends Line Chart & Defects Donut */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <InspectionTrendsChart
            trends={stats?.daily_trends ?? []}
            selectedDays={selectedDays}
            onSelectDays={handleSelectDays}
            loading={loading || trendsLoading}
          />
        </div>
        <div className="lg:col-span-5">
          <DefectsDonutChart
            defectsByType={stats?.defects_by_type ?? {}}
            totalDefects={stats?.total_defects ?? 0}
          />
        </div>
      </section>

      {/* Recent Inspections Table */}
      <section className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--surface-inset)] text-[var(--brand-primary)]">
              <HistoryIcon className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Recent Inspections
            </h2>
          </div>
          <Link
            href="/history"
            className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
          >
            View All →
          </Link>
        </div>

        {loading ? (
          <div className="px-5 py-10 text-center font-mono text-xs text-[var(--ink-muted)]">
            Loading recent inspection records...
          </div>
        ) : recent.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
            <p className="text-sm font-medium text-[var(--ink-primary)]">
              No steel surface inspections recorded yet
            </p>
            <p className="mt-1 max-w-md text-xs text-[var(--ink-secondary)]">
              Upload a surface image in the Inspection Workbench to run YOLO11 defect detection and store the first record in PostgreSQL.
            </p>
            <Link
              href="/workbench"
              className="mt-4 inline-flex items-center rounded-md bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--brand-primary-hover)]"
            >
              Open Inspection Workbench
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--header-bg)] text-[12px] font-semibold text-[var(--ink-secondary)]">
                  <th className="px-5 py-2.5">ID</th>
                  <th className="px-4 py-2.5">Date &amp; Time</th>
                  <th className="px-4 py-2.5">Section</th>
                  <th className="px-4 py-2.5">Defects</th>
                  <th className="px-4 py-2.5">AI Suggestion</th>
                  <th className="px-4 py-2.5">Final Decision</th>
                  <th className="px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {recent.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => router.push(`/inspections/${row.id}`)}
                    className="cursor-pointer transition-colors hover:bg-[var(--canvas)]/60"
                  >
                    <td className="px-5 py-3 font-mono text-xs font-medium tabular-nums text-[var(--brand-primary)]">
                      <span className="inline-flex items-center gap-2">
                        <span>{formatInspectionCode(row.id)}</span>
                        {row.is_sample && (
                          <span className="rounded border border-[var(--border-hairline)] bg-[var(--header-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                            Sample
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                      {formatTimestamp(row.created_at)}
                    </td>
                    <td className="px-4 py-3 text-[13px] font-medium text-[var(--ink-primary)]">
                      {row.section}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--ink-primary)]">
                      {row.defect_count}
                    </td>
                    <td className="px-4 py-3">
                      <DecisionText decision={row.suggestion} />
                    </td>
                    <td className="px-4 py-3">
                      <DecisionText decision={row.final_decision} />
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge
                        decision={row.final_decision ?? row.suggestion}
                        showPendingLabel={false}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
