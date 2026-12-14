"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ApiError, getInspectionById } from "@/lib/api";
import type { Inspection } from "@/lib/types";
import { InspectionReviewPanel } from "@/components/InspectionReviewPanel";

function InspectionDetailInner() {
  const params = useParams<{ id: string }>();
  const inspectionId = Number(params?.id);
  const isValidId = Number.isInteger(inspectionId) && inspectionId > 0;

  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [loading, setLoading] = useState(isValidId);
  const [error, setError] = useState<string | null>(
    isValidId ? null : "Invalid inspection ID."
  );

  useEffect(() => {
    if (!isValidId) return;

    let active = true;
    getInspectionById(inspectionId)
      .then((data) => {
        if (!active) return;
        setInspection(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Failed to load inspection."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [inspectionId, isValidId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
          <Link href="/" className="hover:text-[var(--brand-primary)] hover:underline">
            Overview
          </Link>
          <span>/</span>
          <Link
            href="/history"
            className="hover:text-[var(--brand-primary)] hover:underline"
          >
            Inspection History
          </Link>
          <span>/</span>
          <span className="font-mono text-[var(--ink-primary)]">
            #{Number.isInteger(inspectionId) ? inspectionId : params?.id}
          </span>
        </div>

        <Link
          href="/workbench"
          className="rounded-md border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--brand-primary)] hover:bg-[var(--surface-inset)]"
        >
          Upload New Image
        </Link>
      </div>

      {loading ? (
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-12 text-center font-mono text-xs text-[var(--ink-muted)]">
          Loading inspection record...
        </div>
      ) : error || !inspection ? (
        <div className="rounded-[6px] border border-[#ECC0B9] bg-[#FBEAE7] px-5 py-6 text-sm text-[#9B2C1E]">
          {error ?? "Inspection record not found."}
        </div>
      ) : (
        <InspectionReviewPanel
          inspection={inspection}
          onUpdated={(updated) => setInspection(updated)}
        />
      )}
    </div>
  );
}

export default function InspectionDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-12 text-center font-mono text-xs text-[var(--ink-muted)]">
          Loading inspection record...
        </div>
      }
    >
      <InspectionDetailInner />
    </Suspense>
  );
}
