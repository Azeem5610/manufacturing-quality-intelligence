"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, generateReport, getStats } from "@/lib/api";
import {
  formatDefectLabel,
  formatTimestamp,
  getDefectColor,
  PRODUCTION_SECTIONS,
} from "@/lib/format";
import type { ReportResponse, StatsResponse } from "@/lib/types";
import { ReportsIcon } from "@/components/icons";

function renderSimpleMarkdown(markdown: string) {
  const lines = markdown.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul
        key={`${keyPrefix}-ul`}
        className="my-2 space-y-1.5 pl-5 text-sm text-[var(--ink-secondary)] list-disc"
      >
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`line-${idx}`);
      return;
    }
    if (line.startsWith("### ")) {
      flushList(`line-${idx}`);
      blocks.push(
        <h4
          key={`h4-${idx}`}
          className="mt-4 mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
        >
          {line.slice(4)}
        </h4>
      );
      return;
    }
    if (line.startsWith("## ")) {
      flushList(`line-${idx}`);
      blocks.push(
        <h3
          key={`h3-${idx}`}
          className="mt-5 mb-2 border-b border-[var(--border-subtle)] pb-1.5 text-[15px] font-semibold text-[var(--ink-primary)] first:mt-0"
        >
          {line.slice(3)}
        </h3>
      );
      return;
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(line.slice(2));
      return;
    }
    flushList(`line-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="my-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
        {renderInlineBold(line)}
      </p>
    );
  });

  flushList("end");
  return blocks;
}

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ink-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function ReportsPage() {
  const [days, setDays] = useState<number | null>(7);
  const [section, setSection] = useState<string>("");
  const [repeatThreshold, setRepeatThreshold] = useState<number>(2);

  const [baselineStats, setBaselineStats] = useState<StatsResponse | null>(null);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRawMarkdown, setShowRawMarkdown] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    getStats(days ?? undefined)
      .then((data) => {
        if (active) setBaselineStats(data);
      })
      .catch(() => {
        if (active) setBaselineStats(null);
      });
    return () => {
      active = false;
    };
  }, [days]);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    setCopied(false);
    try {
      const result = await generateReport({
        days,
        section: section.trim() || null,
        repeat_threshold: repeatThreshold,
      });
      setReport(result);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to generate quality report."
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopyMarkdown() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(
        `# Manufacturing Quality Intelligence Report\n\n**Executive Summary:** ${report.executive_summary}\n\n${report.report_markdown}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="space-y-5">
      {/* Controls & Parameters */}
      <section className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[var(--surface-inset)] text-[var(--brand-primary)]">
              <ReportsIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                LangGraph Quality Intelligence Report Generator
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Runs a 3-stage pipeline: deterministic PostgreSQL metric fetch &rarr; repeat-defect
                threshold analysis &rarr; grounded executive narrative.
              </p>
            </div>
          </div>

          {baselineStats && (
            <div className="rounded border border-[var(--border-subtle)] bg-[var(--header-bg)] px-3 py-1.5 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
              Window preview: {baselineStats.total_inspections} inspections ·{" "}
              {baselineStats.total_defects} defects
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
              Report Time Range
            </label>
            <div className="mt-1.5 inline-flex w-full overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--header-bg)]">
              {(
                [
                  { label: "7D (Week)", value: 7 },
                  { label: "30D", value: 30 },
                  { label: "90D", value: 90 },
                  { label: "ALL", value: null },
                ] as const
              ).map((opt) => {
                const active = days === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setDays(opt.value)}
                    className={`flex-1 px-2.5 py-2 font-mono text-xs font-medium transition-colors ${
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

          <div className="lg:col-span-3">
            <label
              htmlFor="report-section"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
            >
              Production Section
            </label>
            <select
              id="report-section"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="">All Production Sections</option>
              {PRODUCTION_SECTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="repeat-threshold"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
            >
              Repeat Threshold
            </label>
            <select
              id="repeat-threshold"
              value={repeatThreshold}
              onChange={(e) => setRepeatThreshold(Number(e.target.value))}
              className="mt-1.5 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 py-2 font-mono text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              <option value={2}>&ge; 2 occurrences</option>
              <option value={3}>&ge; 3 occurrences</option>
              <option value={5}>&ge; 5 occurrences</option>
            </select>
          </div>

          <div className="flex items-end lg:col-span-3">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="w-full rounded-md bg-[var(--brand-primary)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {generating ? "Running LangGraph Workflow..." : "Generate Report"}
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-[6px] border border-[#ECC0B9] bg-[#FBEAE7] px-4 py-3 text-sm text-[#9B2C1E]">
          {error}
        </div>
      )}

      {!report && !generating && (
        <section className="rounded-[6px] border border-dashed border-[var(--border-hairline)] bg-[var(--surface)] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[var(--ink-primary)]">
            Ready to generate a grounded quality report
          </p>
          <p className="mx-auto mt-1 max-w-lg text-xs text-[var(--ink-secondary)]">
            Select a time window and repeat threshold above, then click{" "}
            <strong>Generate Report</strong>. All counts and recurring defect findings are
            computed deterministically from PostgreSQL before narrative synthesis.
          </p>
        </section>
      )}

      {report && (
        <div className="space-y-5">
          {/* Verified Grounded Metrics Strip (exact match to Dashboard /stats) */}
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-[6px] border border-[var(--border-hairline)] border-l-4 border-l-[#1B3B5A] bg-[var(--surface)] p-4">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Inspections in Period
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
                {report.metrics.total_inspections}
              </div>
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] border-l-4 border-l-[#C23B29] bg-[var(--surface)] p-4">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Total Defects
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
                {report.metrics.total_defects}
              </div>
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] border-l-4 border-l-[#D98A2B] bg-[var(--surface)] p-4">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Pending Human Sign-Off
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
                {report.metrics.pending_review_count}
              </div>
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] border-l-4 border-l-[#1B6B46] bg-[var(--surface)] p-4">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Recurring Defect Types
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
                {report.recurring_defects.length}
              </div>
            </div>
          </section>

          {/* Main Report Document + Recommendations */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)] lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-[#B8DEC9] bg-[#E6F2EC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1B6B46]">
                      {report.generation_mode === "llm"
                        ? `LangGraph · ${report.llm_model ?? "LLM"}`
                        : "LangGraph · Deterministic Summary"}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      Generated {formatTimestamp(report.generated_at)}
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-xs text-[var(--ink-secondary)]">
                    Period:{" "}
                    {report.period_start
                      ? report.period_start.slice(0, 10)
                      : "Beginning"}{" "}
                    to {report.period_end.slice(0, 10)}
                    {report.section_filter
                      ? ` · Section: ${report.section_filter}`
                      : " · All Sections"}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRawMarkdown((v) => !v)}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--header-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-inset)]"
                  >
                    {showRawMarkdown ? "Formatted View" : "Raw Markdown"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="rounded border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--brand-primary)] hover:bg-[var(--surface-inset)]"
                  >
                    {copied ? "Copied" : "Copy Report"}
                  </button>
                </div>
              </div>

              <div className="mt-4 rounded border border-[var(--border-subtle)] bg-[var(--header-bg)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
                  Executive Summary
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-primary)]">
                  {report.executive_summary}
                </p>
              </div>

              <div className="mt-4">
                {showRawMarkdown ? (
                  <pre className="overflow-x-auto rounded border border-[var(--border-subtle)] bg-[#16181D] p-4 font-mono text-xs leading-relaxed text-[#E8EEF4]">
                    {report.report_markdown}
                  </pre>
                ) : (
                  <div>{renderSimpleMarkdown(report.report_markdown)}</div>
                )}
              </div>
            </div>

            {/* Recommendations & Quick Links */}
            <div className="space-y-4 lg:col-span-4">
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
                <h3 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  Recommended Follow-Up Actions
                </h3>
                <ul className="mt-3 space-y-2.5">
                  {report.recommendations.map((rec, idx) => (
                    <li
                      key={idx}
                      className="flex gap-2.5 rounded border border-[var(--border-subtle)] bg-[var(--header-bg)] p-3 text-xs leading-relaxed text-[var(--ink-primary)]"
                    >
                      <span className="font-mono font-semibold text-[var(--brand-primary)]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <Link
                    href="/analytics"
                    className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                  >
                    Cross-check Analytics →
                  </Link>
                  <Link
                    href="/history?final_decision=PENDING"
                    className="ml-auto text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                  >
                    Pending Queue →
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* Deterministic Recurring Defects & Section Hotspots Tables */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
              <div className="border-b border-[var(--border-subtle)] px-5 py-3">
                <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Recurring Defect Classes (&ge; {report.repeat_threshold} occurrences)
                </h3>
              </div>
              {report.recurring_defects.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                  No defect class met the recurring threshold in this window.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--header-bg)] text-[var(--ink-secondary)]">
                        <th className="px-4 py-2">Defect</th>
                        <th className="px-4 py-2">Count</th>
                        <th className="px-4 py-2">Share</th>
                        <th className="px-4 py-2">Avg Conf.</th>
                        <th className="px-4 py-2">Sections</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {report.recurring_defects.map((item) => (
                        <tr key={item.defect}>
                          <td className="px-4 py-2.5 font-medium text-[var(--ink-primary)]">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: getDefectColor(item.defect) }}
                              />
                              {formatDefectLabel(item.defect)}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono font-semibold tabular-nums">
                            {item.count}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--ink-secondary)]">
                            {item.share_pct.toFixed(1)}%
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--ink-secondary)]">
                            {(item.avg_confidence * 100).toFixed(1)}%
                          </td>
                          <td className="px-4 py-2.5 text-[var(--ink-secondary)]">
                            {item.affected_sections.join(", ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
              <div className="border-b border-[var(--border-subtle)] px-5 py-3">
                <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Section Hotspots (Section × Defect Clusters)
                </h3>
              </div>
              {report.section_hotspots.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                  No single production section had repeated instances of the same defect.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--header-bg)] text-[var(--ink-secondary)]">
                        <th className="px-4 py-2">Section</th>
                        <th className="px-4 py-2">Defect</th>
                        <th className="px-4 py-2">Count</th>
                        <th className="px-4 py-2">Avg Conf.</th>
                        <th className="px-4 py-2">Rework Flagged</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {report.section_hotspots.map((spot) => (
                        <tr key={`${spot.section}-${spot.defect}`}>
                          <td className="px-4 py-2.5 font-semibold text-[var(--ink-primary)]">
                            {spot.section}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--ink-primary)]">
                            {formatDefectLabel(spot.defect)}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-semibold tabular-nums">
                            {spot.count}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--ink-secondary)]">
                            {(spot.avg_confidence * 100).toFixed(1)}%
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[#C23B29]">
                            {spot.rework_suggested_count}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
