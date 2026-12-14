"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, getInspections, resolveMediaUrl } from "@/lib/api";
import {
  DEFECT_CLASSES,
  formatDefectLabel,
  formatInspectionCode,
  formatTimestamp,
  PRODUCTION_SECTIONS,
} from "@/lib/format";
import type {
  DecisionType,
  FinalDecisionFilter,
  Inspection,
} from "@/lib/types";
import { DecisionText, StatusBadge } from "@/components/StatusBadge";

const PAGE_SIZE = 12;

function HistoryInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialFinal =
    (searchParams.get("final_decision") as FinalDecisionFilter | null) ?? "";

  const [sectionFilter, setSectionFilter] = useState("");
  const [suggestionFilter, setSuggestionFilter] = useState<DecisionType | "">(
    ""
  );
  const [finalFilter, setFinalFilter] = useState<FinalDecisionFilter | "">(
    initialFinal
  );
  const [defectFilter, setDefectFilter] = useState("");
  const [offset, setOffset] = useState(0);

  const [items, setItems] = useState<Inspection[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getInspections({
      limit: PAGE_SIZE,
      offset,
      section: sectionFilter.trim() || undefined,
      suggestion: suggestionFilter || undefined,
      final_decision: finalFilter || undefined,
      defect: defectFilter || undefined,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load inspection history."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [defectFilter, finalFilter, offset, sectionFilter, suggestionFilter]);

  function resetFilters() {
    setLoading(true);
    setSectionFilter("");
    setSuggestionFilter("");
    setFinalFilter("");
    setDefectFilter("");
    setOffset(0);
  }

  const startRow = total === 0 ? 0 : offset + 1;
  const endRow = Math.min(total, offset + items.length);

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <section className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="filter-section"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
            >
              Production Section
            </label>
            <select
              id="filter-section"
              value={sectionFilter}
              onChange={(e) => {
                setLoading(true);
                setSectionFilter(e.target.value);
                setOffset(0);
              }}
              className="mt-1 w-full rounded border border-[var(--border-hairline)] bg-white px-2.5 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="">All Sections</option>
              {PRODUCTION_SECTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-suggestion"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
            >
              AI Suggestion
            </label>
            <select
              id="filter-suggestion"
              value={suggestionFilter}
              onChange={(e) => {
                setLoading(true);
                setSuggestionFilter(e.target.value as DecisionType | "");
                setOffset(0);
              }}
              className="mt-1 w-full rounded border border-[var(--border-hairline)] bg-white px-2.5 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="">All Suggestions</option>
              <option value="PASS">PASS</option>
              <option value="REVIEW">REVIEW</option>
              <option value="REWORK">REWORK</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-final"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
            >
              Human Final Decision
            </label>
            <select
              id="filter-final"
              value={finalFilter}
              onChange={(e) => {
                setLoading(true);
                setFinalFilter(e.target.value as FinalDecisionFilter | "");
                setOffset(0);
              }}
              className="mt-1 w-full rounded border border-[var(--border-hairline)] bg-white px-2.5 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="">All Decisions</option>
              <option value="PENDING">PENDING REVIEW</option>
              <option value="PASS">PASS</option>
              <option value="REVIEW">REVIEW</option>
              <option value="REWORK">REWORK</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-defect"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
            >
              Defect Class
            </label>
            <select
              id="filter-defect"
              value={defectFilter}
              onChange={(e) => {
                setLoading(true);
                setDefectFilter(e.target.value);
                setOffset(0);
              }}
              className="mt-1 w-full rounded border border-[var(--border-hairline)] bg-white px-2.5 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="">All Defect Classes</option>
              {DEFECT_CLASSES.map((cls) => (
                <option key={cls} value={cls}>
                  {formatDefectLabel(cls)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="w-full rounded border border-[var(--border-hairline)] bg-[var(--header-bg)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-inset)]"
            >
              Reset Filters
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-[6px] border border-[#ECC0B9] bg-[#FBEAE7] px-4 py-3 text-sm text-[#9B2C1E]">
          {error}
        </div>
      )}

      {/* Paginated Ledger */}
      <section className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
            Showing {startRow}–{endRow} of {total} inspection
            {total === 1 ? "" : "s"}
          </div>

          <Link
            href="/workbench"
            className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
          >
            + Upload Inspection
          </Link>
        </div>

        {loading ? (
          <div className="px-5 py-12 text-center font-mono text-xs text-[var(--ink-muted)]">
            Querying inspection ledger...
          </div>
        ) : items.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-medium text-[var(--ink-primary)]">
              No inspections match the current filters
            </p>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Try clearing filters or submit a new steel surface image in the Workbench.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--header-bg)] text-[12px] font-semibold text-[var(--ink-secondary)]">
                  <th className="px-5 py-2.5">Preview</th>
                  <th className="px-4 py-2.5">ID</th>
                  <th className="px-4 py-2.5">Date &amp; Time</th>
                  <th className="px-4 py-2.5">Section</th>
                  <th className="px-4 py-2.5">Detected Classes</th>
                  <th className="px-4 py-2.5">AI Suggestion</th>
                  <th className="px-4 py-2.5">Final Decision</th>
                  <th className="px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {items.map((row) => {
                  const uniqueClasses = Array.from(
                    new Set(row.defects.map((d) => formatDefectLabel(d.defect)))
                  );
                  return (
                    <tr
                      key={row.id}
                      onClick={() => router.push(`/inspections/${row.id}`)}
                      className="cursor-pointer transition-colors hover:bg-[var(--canvas)]/60"
                    >
                      <td className="px-5 py-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveMediaUrl(
                            row.annotated_image_url ?? row.image_url
                          )}
                          alt={formatInspectionCode(row.id)}
                          className="h-10 w-10 rounded border border-[var(--border-hairline)] bg-[#14171C] object-cover"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums text-[var(--brand-primary)]">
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
                      <td className="px-4 py-3 text-xs text-[var(--ink-secondary)]">
                        {uniqueClasses.length > 0
                          ? `${uniqueClasses.join(", ")} (${row.defect_count})`
                          : "None (0)"}
                      </td>
                      <td className="px-4 py-3">
                        <DecisionText decision={row.suggestion} />
                      </td>
                      <td className="px-4 py-3">
                        <DecisionText decision={row.final_decision} />
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge decision={row.final_decision} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--header-bg)] px-5 py-3">
          <button
            type="button"
            disabled={offset === 0 || loading}
            onClick={() => {
              setLoading(true);
              setOffset((prev) => Math.max(0, prev - PAGE_SIZE));
            }}
            className="rounded border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-inset)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            ← Previous
          </button>

          <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
            Page {Math.floor(offset / PAGE_SIZE) + 1} of{" "}
            {Math.max(1, Math.ceil(total / PAGE_SIZE))}
          </span>

          <button
            type="button"
            disabled={offset + PAGE_SIZE >= total || loading}
            onClick={() => {
              setLoading(true);
              setOffset((prev) => prev + PAGE_SIZE);
            }}
            className="rounded border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-inset)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            Next →
          </button>
        </div>
      </section>
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-12 text-center font-mono text-xs text-[var(--ink-muted)]">
          Loading Inspection History...
        </div>
      }
    >
      <HistoryInner />
    </Suspense>
  );
}
