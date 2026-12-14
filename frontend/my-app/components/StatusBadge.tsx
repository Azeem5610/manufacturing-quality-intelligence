import React from "react";
import type { DecisionType } from "@/lib/types";
import { getDecisionStyle } from "@/lib/format";
import { CheckSolidIcon, CrossSolidIcon, WarningSolidIcon } from "./icons";

interface StatusBadgeProps {
  decision: DecisionType | null | undefined;
  showPendingLabel?: boolean;
}

export function StatusBadge({
  decision,
  showPendingLabel = true,
}: StatusBadgeProps) {
  const style = getDecisionStyle(decision);
  const label = decision === null && !showPendingLabel ? "Unreviewed" : style.label;

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium"
      style={{
        color: style.textColor,
        backgroundColor: style.bgColor,
        borderColor: style.borderColor,
      }}
    >
      {decision === "PASS" && <CheckSolidIcon className="h-3.5 w-3.5 shrink-0" />}
      {decision === "REVIEW" && <WarningSolidIcon className="h-3.5 w-3.5 shrink-0" />}
      {decision === "REWORK" && <CrossSolidIcon className="h-3.5 w-3.5 shrink-0" />}
      {!decision && (
        <span
          className="h-2 w-2 rounded-full shrink-0"
          style={{ backgroundColor: style.barColor }}
        />
      )}
      <span>{label}</span>
    </span>
  );
}

export function DecisionText({
  decision,
}: {
  decision: DecisionType | null | undefined;
}) {
  const style = getDecisionStyle(decision);
  if (!decision) {
    return (
      <span className="font-mono text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
        PENDING
      </span>
    );
  }
  return (
    <span
      className="font-mono text-xs font-semibold uppercase tracking-wide"
      style={{ color: style.textColor }}
    >
      {decision}
    </span>
  );
}
