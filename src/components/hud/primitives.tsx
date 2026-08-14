import type { ReactNode } from "react";
import type { MissionState } from "@/sim/missionState";
import type { CheckStatus, DepartmentStatus } from "@/sim/checks";

/** Shared HUD chrome. Thin borders, technical type, no rounded cards. */

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-[9px] uppercase tracking-[0.16em] text-hud-dim">{children}</span>;
}

export function Readout({
  label,
  value,
  unit,
  warn,
}: {
  label: string;
  value: string;
  unit?: string;
  warn?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-hud-line/40 py-[3px]">
      <Label>{label}</Label>
      <span className={`font-mono text-[11px] tabular-nums ${warn ? "text-status-warn" : "text-hud-bright"}`}>
        {value}
        {unit ? <span className="ml-1 text-[9px] text-hud-dim">{unit}</span> : null}
      </span>
    </div>
  );
}

export function Panel({
  title,
  children,
  accent,
  className = "",
}: {
  title: string;
  children: ReactNode;
  accent?: boolean;
  className?: string;
}) {
  return (
    <section
      className={`shrink-0 border bg-hud-panel/76 backdrop-blur-[3px] ${
        accent ? "border-india-saffron/50" : "border-hud-line/70"
      } ${className}`}
      style={{ clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px))" }}
    >
      <header className="flex items-center gap-2 border-b border-hud-line/70 px-2.5 py-1">
        <span className={`h-1 w-1 ${accent ? "bg-india-saffron" : "bg-status-go"}`} />
        <h2 className="text-[9px] uppercase tracking-[0.22em] text-hud-bright/85">{title}</h2>
      </header>
      <div className="px-2.5 py-2">{children}</div>
    </section>
  );
}

const STATE_COLOR: Partial<Record<MissionState, string>> = {
  ABORTED: "var(--status-bad)",
  FAILED: "var(--status-bad)",
  MARS_ORBIT: "var(--india-green)",
  MISSION_COMPLETE: "var(--india-green)",
  COUNTDOWN: "var(--status-warn)",
  IGNITION: "var(--status-warn)",
};

export function StatusChip({ state, label }: { state: MissionState; label: string }) {
  const color = STATE_COLOR[state] ?? "var(--status-go)";
  return (
    <span
      className="border px-2 py-[3px] text-[9px] uppercase tracking-[0.18em]"
      style={{ color, borderColor: `color-mix(in oklab, ${color} 55%, transparent)` }}
    >
      {label}
    </span>
  );
}

const CHECK_COLOR: Record<CheckStatus, string> = {
  PASS: "var(--status-go)",
  WARN: "var(--status-warn)",
  FAIL: "var(--status-bad)",
};

/** A single engineering check line: tick, cross or caution plus the measurement. */
export function CheckLineRow({
  label,
  status,
  detail,
}: {
  label: string;
  status: CheckStatus;
  detail?: string | undefined;
}) {
  const mark = status === "PASS" ? "✓" : status === "WARN" ? "!" : "✕";
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-hud-line/25 py-[2px]">
      <span className="flex items-baseline gap-1.5">
        <span style={{ color: CHECK_COLOR[status] }}>{mark}</span>
        <span className="text-[9px] text-hud-bright/85">{label}</span>
      </span>
      {detail && <span className="font-mono text-[9px] tabular-nums text-hud-dim">{detail}</span>}
    </div>
  );
}

const DEPT_COLOR: Record<DepartmentStatus, string> = {
  PENDING: "var(--hud-dim)",
  REVIEWING: "var(--hud-accent)",
  GO: "var(--status-go)",
  WARNING: "var(--status-warn)",
  NO_GO: "var(--status-bad)",
};

export const departmentColor = (s: DepartmentStatus) => DEPT_COLOR[s];

/** Primary action button for commander decisions. */
export function CommandButton({
  children,
  onClick,
  disabled,
  tone = "go",
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "go" | "warn" | "bad" | "neutral";
  title?: string;
}) {
  const color =
    tone === "go"
      ? "var(--status-go)"
      : tone === "warn"
        ? "var(--status-warn)"
        : tone === "bad"
          ? "var(--status-bad)"
          : "var(--hud-accent)";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="border px-4 py-2 text-[10px] uppercase tracking-[0.28em] transition-colors disabled:cursor-not-allowed disabled:opacity-35"
      style={{
        color: disabled ? "var(--hud-dim)" : color,
        borderColor: `color-mix(in oklab, ${color} ${disabled ? 25 : 60}%, transparent)`,
        background: disabled ? "transparent" : `color-mix(in oklab, ${color} 10%, transparent)`,
      }}
    >
      {children}
    </button>
  );
}
