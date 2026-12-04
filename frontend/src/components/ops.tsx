import type { ReactNode } from "react";
import { format, isValid } from "date-fns";
import { ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Presence, Priority, ReadinessIndicator } from "@/lib/types";

interface PresenceMeta {
  label: string;
  dotClass: string;
}

export const PRESENCE_META: Record<Presence, PresenceMeta> = {
  ON_SITE: { label: "On site", dotClass: "bg-emerald-500" },
  AVAILABLE: { label: "Available", dotClass: "bg-slate-400" },
  DEPLOYED: { label: "Deployed", dotClass: "bg-amber-500" },
  UNAVAILABLE: { label: "Unavailable", dotClass: "bg-signal" },
  OFF_DUTY: { label: "Off duty", dotClass: "bg-slate-600" },
  CHECKED_OUT: { label: "Checked out", dotClass: "bg-slate-700" },
};

export const PRESENCE_ORDER: Presence[] = [
  "ON_SITE",
  "AVAILABLE",
  "DEPLOYED",
  "UNAVAILABLE",
  "OFF_DUTY",
  "CHECKED_OUT",
];

export function StatusBadge({ presence, className }: { presence: Presence; className?: string }) {
  const meta = PRESENCE_META[presence];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-slate-600", className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", meta.dotClass)} aria-hidden />
      {meta.label}
    </span>
  );
}

export const PRIORITY_META: Record<Priority, { label: string; dotClass: string; textClass: string }> = {
  LOW: { label: "Low", dotClass: "bg-slate-400", textClass: "text-slate-600" },
  MEDIUM: { label: "Medium", dotClass: "bg-slate-500", textClass: "text-slate-700" },
  HIGH: { label: "High", dotClass: "bg-amber-500", textClass: "text-amber-700" },
  CRITICAL: { label: "Critical", dotClass: "bg-signal", textClass: "text-red-600" },
};

export function PriorityBadge({
  priority,
  flash: _flash = false,
  theme = "dark",
  className,
}: {
  priority: Priority;
  flash?: boolean;
  theme?: "dark" | "paper";
  className?: string;
}) {
  const meta = PRIORITY_META[priority];
  const paperText: Record<Priority, string> = {
    LOW: "text-paper-muted",
    MEDIUM: "text-paper-muted",
    HIGH: "text-amber-800",
    CRITICAL: "text-red-800",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        theme === "paper" ? paperText[priority] : meta.textClass,
        className,
      )}
    >
      <span className={cn("size-1.5 shrink-0 rounded-full", meta.dotClass)} aria-hidden />
      {meta.label}
    </span>
  );
}

const READINESS_META: Record<ReadinessIndicator, { label: string; dotClass: string; textClass: string }> = {
  IDEAL: { label: "Ideal", dotClass: "bg-emerald-500", textClass: "text-emerald-700" },
  NON_IDEAL: { label: "Non-ideal", dotClass: "bg-amber-500", textClass: "text-amber-700" },
  CRITICAL: { label: "Critical", dotClass: "bg-signal", textClass: "text-red-600" },
};

export function ReadinessChip({
  indicator,
  className,
}: {
  indicator: ReadinessIndicator;
  className?: string;
}) {
  const meta = READINESS_META[indicator];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", meta.textClass, className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", meta.dotClass)} aria-hidden />
      {meta.label}
    </span>
  );
}

export function MarkRail({
  total,
  filled,
  missingTone = "signal",
  theme = "light",
  className,
  ariaLabel,
}: {
  total: number;
  filled: number;
  missingTone?: "signal" | "neutral";
  theme?: "light" | "paper";
  className?: string;
  ariaLabel?: string;
}) {
  const count = Math.max(total, filled);
  if (count <= 0) return <span className="text-xs text-slate-400">—</span>;
  const safeFilled = Math.min(Math.max(filled, 0), count);
  return (
    <span
      role="img"
      aria-label={ariaLabel ?? `${safeFilled} of ${count} accounted for`}
      className={cn("inline-flex items-end gap-[3px]", className)}
    >
      {Array.from({ length: count }).map((_, index) => (
        <span
          key={index}
          className={cn(
            "h-3 w-[2px] rounded-full",
            index < safeFilled
              ? theme === "paper"
                ? "bg-paper-ink"
                : "bg-slate-900"
              : missingTone === "signal"
                ? theme === "paper"
                  ? "bg-red-500"
                  : "bg-signal"
                : theme === "paper"
                  ? "bg-slate-300"
                  : "bg-slate-200",
          )}
        />
      ))}
    </span>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-heading text-sm font-medium text-slate-600">{children}</h2>
      {right}
    </div>
  );
}

export function PrototypeBanner() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-[11px] text-amber-800">
      <ShieldAlert className="size-3.5" aria-hidden />
      ERT simulation prototype — local data only, not connected to public PSAP/911 emergency circuits
    </div>
  );
}

export function fmtDateTime(iso: string): string {
  const date = new Date(iso);
  if (!isValid(date)) return "—";
  return format(date, "d MMM · HH:mm:ss");
}

export function fmtTime(iso: string): string {
  const date = new Date(iso);
  if (!isValid(date)) return "—";
  return format(date, "HH:mm:ss");
}

export function elapsedSince(iso: string, now: Date): string {
  const start = new Date(iso);
  if (!isValid(start)) return "—";
  const seconds = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(rest).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}
