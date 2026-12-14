"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getHealth, getStats } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";
import {
  AnalyticsIcon,
  BellIcon,
  CloseIcon,
  HistoryIcon,
  MenuIcon,
  MqiLogoMark,
  OverviewIcon,
  ReportsIcon,
  WorkbenchIcon,
} from "./icons";

interface NavItem {
  label: string;
  href: string;
  match: (pathname: string) => boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/",
    match: (p) => p === "/",
    icon: OverviewIcon,
  },
  {
    label: "Inspection Workbench",
    href: "/workbench",
    match: (p) => p.startsWith("/workbench") || p.startsWith("/inspections"),
    icon: WorkbenchIcon,
  },
  {
    label: "Inspection History",
    href: "/history",
    match: (p) => p.startsWith("/history"),
    icon: HistoryIcon,
  },
  {
    label: "Analytics",
    href: "/analytics",
    match: (p) => p.startsWith("/analytics"),
    icon: AnalyticsIcon,
  },
  {
    label: "AI Reports",
    href: "/reports",
    match: (p) => p.startsWith("/reports"),
    icon: ReportsIcon,
  },
];

function getPageHeaderMeta(pathname: string): { title: string; subtitle: string } {
  if (pathname === "/") {
    return {
      title: "Manufacturing Quality Intelligence Platform",
      subtitle: "AI-Powered Defect Detection & Quality Monitoring",
    };
  }
  if (pathname.startsWith("/workbench") || pathname.startsWith("/inspections")) {
    return {
      title: "Inspection Workbench",
      subtitle: "Steel Surface Upload, YOLO11 Defect Overlay & Human Quality Sign-Off",
    };
  }
  if (pathname.startsWith("/history")) {
    return {
      title: "Inspection History",
      subtitle: "Searchable Production Inspection Ledger & Review Queue",
    };
  }
  if (pathname.startsWith("/analytics")) {
    return {
      title: "Quality Analytics",
      subtitle: "Section-Level Defect Concentration & Trend Telemetry",
    };
  }
  if (pathname.startsWith("/reports")) {
    return {
      title: "Automated Quality Reports",
      subtitle: "Phase 5 LangGraph Executive Summary Pipeline",
    };
  }
  return {
    title: "Manufacturing Quality Intelligence Platform",
    subtitle: "AI-Powered Defect Detection & Quality Monitoring",
  };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [clockLabel, setClockLabel] = useState<string>("");

  useEffect(() => {
    let active = true;

    async function refreshStatus() {
      try {
        const [healthData, statsData] = await Promise.all([
          getHealth(),
          getStats(),
        ]);
        if (!active) return;
        setHealth(healthData);
        setHealthError(false);
        setPendingCount(statsData.pending_review_count);
      } catch {
        if (!active) return;
        setHealth(null);
        setHealthError(true);
      }
    }

    refreshStatus();
    const interval = setInterval(refreshStatus, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [pathname]);

  useEffect(() => {
    function updateClock() {
      const now = new Date();
      const formatted = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(now);
      setClockLabel(formatted);
    }

    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const headerMeta = getPageHeaderMeta(pathname);
  const systemOnline = Boolean(
    !healthError && health?.status === "ok" && health?.model_loaded
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--sidebar-bg)] text-[#E8EEF4]">
      <div className="flex items-center gap-3 border-b border-[var(--sidebar-border)] px-5 py-5">
        <MqiLogoMark className="h-9 w-9 shrink-0 text-[#F4F3EF]" />
        <div className="min-w-0">
          <div className="text-xl font-bold tracking-tight text-white leading-none">
            MQI
          </div>
          <div className="mt-1 text-[11px] leading-tight text-[#A5B2C0]">
            Manufacturing Quality Intelligence
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`group relative flex items-center gap-3 rounded-md px-3.5 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-[var(--sidebar-active)] text-white"
                  : "text-[#B4C0CC] hover:bg-[var(--sidebar-hover)] hover:text-white"
              }`}
            >
              {active && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#6AA4D9]"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? "text-[#92C2EC]" : "text-[#8C9AA8] group-hover:text-white"
                }`}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-[var(--sidebar-border)] px-5 py-4">
        <div className="flex items-center gap-2 text-xs font-medium">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              systemOnline ? "bg-[#38A169]" : "bg-[#D98A2B]"
            }`}
          />
          <span className={systemOnline ? "text-[#E6F2EC]" : "text-[#FBD38D]"}>
            {systemOnline ? "System Online" : "Backend Offline"}
          </span>
        </div>
        <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#8F9DAB]">
          {clockLabel || "Syncing clock..."}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--canvas)] text-[var(--ink-primary)]">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[240px]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[256px] max-w-[82vw]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded p-1.5 text-[#B4C0CC] hover:bg-white/10 hover:text-white"
              aria-label="Close navigation"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[240px]">
        <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--header-bg)]">
          <div className="flex min-h-[68px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-7">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] bg-white p-2 text-[var(--ink-primary)] lg:hidden"
                aria-label="Open navigation menu"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold tracking-tight text-[var(--ink-primary)] sm:text-[21px]">
                  {headerMeta.title}
                </h1>
                <p className="truncate text-xs text-[var(--ink-secondary)] sm:text-[13px]">
                  {headerMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3 sm:gap-4">
              <Link
                href="/workbench"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-md bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
              >
                + New Inspection
              </Link>

              <Link
                href="/history?final_decision=PENDING"
                title={
                  pendingCount > 0
                    ? `${pendingCount} inspection(s) awaiting human review`
                    : "No pending reviews"
                }
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-inset)]"
              >
                <BellIcon className="h-[18px] w-[18px]" />
                {pendingCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--signal-rework)] px-1 text-[10px] font-semibold tabular-nums text-white">
                    {pendingCount > 99 ? "99+" : pendingCount}
                  </span>
                )}
              </Link>

              <div className="hidden items-center gap-2.5 border-l border-[var(--border-hairline)] pl-3 sm:flex">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sidebar-bg)] font-mono text-xs font-semibold text-white">
                  MR
                </span>
                <span className="text-sm font-medium text-[var(--ink-primary)]">
                  M. Rafay
                </span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-7 lg:py-6">
          <div className="mx-auto max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
