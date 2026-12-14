"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ApiError,
  createInspection,
  getInspectionById,
  getInspections,
} from "@/lib/api";
import {
  formatInspectionCode,
  formatTimestamp,
  PRODUCTION_SECTIONS,
} from "@/lib/format";
import type { Inspection } from "@/lib/types";
import { InspectionReviewPanel } from "@/components/InspectionReviewPanel";
import { StatusBadge } from "@/components/StatusBadge";
import { UploadIcon } from "@/components/icons";

function WorkbenchInner() {
  const searchParams = useSearchParams();
  const requestedIdParam = searchParams.get("id");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [section, setSection] = useState<string>(PRODUCTION_SECTIONS[0]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeInspection, setActiveInspection] = useState<Inspection | null>(null);
  const [pendingQueue, setPendingQueue] = useState<Inspection[]>([]);
  const [loadingRecord, setLoadingRecord] = useState(false);

  const loadPendingQueue = useCallback(async () => {
    try {
      const res = await getInspections({
        final_decision: "PENDING",
        limit: 5,
        offset: 0,
      });
      setPendingQueue(res.items);
    } catch {
      // Queue is non-blocking helper UI
    }
  }, []);

  useEffect(() => {
    let active = true;
    getInspections({ final_decision: "PENDING", limit: 5, offset: 0 })
      .then((res) => {
        if (active) setPendingQueue(res.items);
      })
      .catch(() => {
        // Queue is non-blocking helper UI
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!requestedIdParam) return;
    const numericId = Number(requestedIdParam);
    if (!Number.isInteger(numericId) || numericId <= 0) return;

    let active = true;
    getInspectionById(numericId)
      .then((record) => {
        if (active) {
          setActiveInspection(record);
          setLoadingRecord(false);
        }
      })
      .catch(() => {
        if (active) {
          setUploadError(`Inspection #${numericId} could not be loaded.`);
          setLoadingRecord(false);
        }
      });

    return () => {
      active = false;
    };
  }, [requestedIdParam]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleSelectFile(file: File | null) {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["jpg", "jpeg", "png", "bmp"].includes(ext)) {
      setUploadError("Only JPEG, PNG, and BMP surface images are supported.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("Image exceeds the 10 MB upload limit.");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError("Select a steel surface image before running detection.");
      return;
    }
    const cleanSection = section.trim();
    if (!cleanSection) {
      setUploadError("Specify a production section.");
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    setUploadError(null);

    try {
      const created = await createInspection(
        cleanSection,
        selectedFile,
        (pct) => setUploadProgress(pct)
      );
      setActiveInspection(created);
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      loadPendingQueue();
    } catch (err) {
      setUploadError(
        err instanceof ApiError
          ? err.message
          : "Upload or defect detection failed."
      );
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  return (
    <div className="space-y-6">
      {/* Upload & Capture Control Panel */}
      <section className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3.5">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Submit Surface Image for YOLO11 Inspection
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Supported formats: JPEG, PNG, BMP (up to 10 MB). Model evaluates 6
              NEU-DET steel defect classes.
            </p>
          </div>
          <Link
            href="/history"
            className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
          >
            Browse Inspection History →
          </Link>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* File Dropzone */}
          <div className="lg:col-span-7">
            <label
              htmlFor="surface-file-input"
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0] ?? null;
                handleSelectFile(dropped);
              }}
              className={`flex min-h-[186px] cursor-pointer flex-col items-center justify-center rounded-[6px] border border-dashed p-5 text-center transition-colors ${
                dragActive
                  ? "border-[var(--brand-primary)] bg-[#EBF1F6]"
                  : "border-[#B8B3A8] bg-[var(--header-bg)] hover:border-[var(--brand-primary)] hover:bg-[#F7F5F0]"
              }`}
            >
              <input
                ref={fileInputRef}
                id="surface-file-input"
                type="file"
                accept=".jpg,.jpeg,.png,.bmp,image/jpeg,image/png,image/bmp"
                onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />

              {previewUrl && selectedFile ? (
                <div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:text-left">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Selected steel sample preview"
                    className="h-28 w-28 shrink-0 rounded border border-[var(--border-hairline)] bg-[#14171C] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                      {selectedFile.name}
                    </div>
                    <div className="mt-1 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                      {(selectedFile.size / 1024).toFixed(1)} KB · Ready for inference
                    </div>
                    <span className="mt-2 inline-block text-xs font-medium text-[var(--brand-primary)] underline">
                      Click or drop another image to replace
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[var(--brand-primary)]">
                    <UploadIcon className="h-5 w-5" />
                  </span>
                  <span className="mt-3 text-sm font-semibold text-[var(--ink-primary)]">
                    Drop steel surface photo here, or click to select
                  </span>
                  <span className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                    JPG / PNG / BMP · Max 10 MB
                  </span>
                </>
              )}
            </label>
          </div>

          {/* Section & Submit Controls */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div>
              <label
                htmlFor="production-section"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Production Section
              </label>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRODUCTION_SECTIONS.map((preset) => {
                  const selected = section === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSection(preset)}
                      className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                        selected
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                          : "border-[var(--border-hairline)] bg-[var(--header-bg)] text-[var(--ink-secondary)] hover:bg-[var(--surface-inset)]"
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <input
                id="production-section"
                type="text"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                maxLength={100}
                placeholder="Enter or select production line"
                className="mt-2.5 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 py-2 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
              />
            </div>

            <div className="space-y-2.5">
              {uploading && (
                <div>
                  <div className="mb-1 flex justify-between font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                    <span>
                      {uploadProgress < 95
                        ? "Uploading image..."
                        : "Running YOLO11 inference..."}
                    </span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-inset)]">
                    <div
                      className="h-full bg-[var(--brand-primary)] transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="rounded border border-[#ECC0B9] bg-[#FBEAE7] px-3 py-2 text-xs font-medium text-[#C23B29]">
                  {uploadError}
                </div>
              )}

              <button
                type="submit"
                disabled={uploading || !selectedFile}
                className="w-full rounded-md bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploading ? "Analyzing Steel Surface..." : "Upload & Run Detection"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Active Inspection Review */}
      {loadingRecord ? (
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-10 text-center font-mono text-xs text-[var(--ink-muted)]">
          Loading inspection record...
        </div>
      ) : activeInspection ? (
        <InspectionReviewPanel
          inspection={activeInspection}
          onUpdated={(updated) => {
            setActiveInspection(updated);
            loadPendingQueue();
          }}
        />
      ) : null}

      {/* Pending Review Queue Strip */}
      {pendingQueue.length > 0 && (
        <section className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(22,24,29,0.04)]">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
              Pending Human Sign-Off Queue
            </h3>
            <Link
              href="/history?final_decision=PENDING"
              className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
            >
              View Queue →
            </Link>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {pendingQueue.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveInspection(item)}
                className={`flex w-full flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-left text-xs transition-colors hover:bg-[var(--canvas)]/70 ${
                  activeInspection?.id === item.id ? "bg-[#EBF1F6]" : ""
                }`}
              >
                <div className="flex items-center gap-4">
                  <span className="font-mono font-semibold text-[var(--brand-primary)]">
                    {formatInspectionCode(item.id)}
                  </span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    {item.section}
                  </span>
                  <span className="font-mono text-[var(--ink-muted)]">
                    {formatTimestamp(item.created_at)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[var(--ink-secondary)]">
                    {item.defect_count} defect{item.defect_count === 1 ? "" : "s"}
                  </span>
                  <StatusBadge decision={item.suggestion} />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function WorkbenchPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-10 text-center font-mono text-xs text-[var(--ink-muted)]">
          Initializing Inspection Workbench...
        </div>
      }
    >
      <WorkbenchInner />
    </Suspense>
  );
}
