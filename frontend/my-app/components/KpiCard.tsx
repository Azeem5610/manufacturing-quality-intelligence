import React from "react";

interface KpiCardProps {
  label: string;
  value: number;
  sublabel: string;
  accentColor: string;
  iconBgColor?: string;
  iconColor: string;
  icon: React.ReactNode;
}

export function KpiCard({
  label,
  value,
  sublabel,
  accentColor,
  iconColor,
  icon,
}: KpiCardProps) {
  return (
    <div
      className="relative overflow-hidden rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(22,24,29,0.04)]"
      style={{ borderLeftWidth: "4px", borderLeftColor: accentColor }}
    >
      <div className="flex items-center gap-4">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md"
          style={{ color: iconColor }}
        >
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-[var(--ink-secondary)]">
            {label}
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-[28px] font-bold leading-none tracking-tight tabular-nums text-[var(--ink-primary)]">
              {value.toLocaleString()}
            </span>
            <span className="truncate font-mono text-[11px] font-medium text-[var(--ink-secondary)]">
              {sublabel}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
