import { useState } from "react";
import { Panel, Label, CheckLineRow, departmentColor } from "../primitives";
import type { Department, DepartmentId } from "@/sim/checks";

/**
 * Department review and approval (spec §12).
 *
 * The workflow is strictly: REQUEST REVIEW → the check runs against the live
 * vehicle → results are displayed → the commander clicks APPROVE. Nothing here
 * approves itself, and a department reporting NO-GO cannot be approved at all.
 */
export function DepartmentsPanel({
  departments,
  onReview,
  onApprove,
}: {
  departments: Department[];
  onReview: (id: DepartmentId) => void;
  onApprove: (id: DepartmentId) => void;
}) {
  const [open, setOpen] = useState<DepartmentId | null>(null);
  const approved = departments.filter((d) => d.approved).length;

  return (
    <Panel title={`Flight control room · ${approved}/${departments.length} GO`} accent={approved < departments.length}>
      <div className="max-h-[340px] space-y-[2px] overflow-y-auto pr-1">
        {departments.map((d) => {
          const isOpen = open === d.id;
          const canApprove = !!d.result && d.status !== "NO_GO" && !d.approved;
          return (
            <div key={d.id} className="border-b border-hud-line/30 pb-[2px]">
              <div className="flex items-center justify-between gap-2 py-[2px]">
                <button
                  onClick={() => setOpen(isOpen ? null : d.id)}
                  className="flex-1 text-left text-[9px] uppercase tracking-[0.14em] text-hud-bright/85 hover:text-hud-accent"
                >
                  {d.result ? (isOpen ? "▾" : "▸") : "·"} {d.label}
                </button>
                <span
                  className="w-[54px] text-right text-[9px] tracking-widest"
                  style={{ color: departmentColor(d.status) }}
                >
                  {d.approved ? "✓ GO" : d.status.replace("_", "-")}
                </span>
                {!d.approved &&
                  (d.result ? (
                    <button
                      onClick={() => onApprove(d.id)}
                      disabled={!canApprove}
                      title={
                        canApprove
                          ? `Approve ${d.label}`
                          : "This department is reporting NO-GO. Correct the vehicle and review again."
                      }
                      className="border border-status-go/50 px-1.5 py-[1px] text-[8px] uppercase tracking-[0.1em] text-status-go hover:bg-status-go/10 disabled:cursor-not-allowed disabled:border-hud-line/40 disabled:text-hud-dim"
                    >
                      Approve
                    </button>
                  ) : (
                    <button
                      onClick={() => onReview(d.id)}
                      className="border border-hud-accent/50 px-1.5 py-[1px] text-[8px] uppercase tracking-[0.1em] text-hud-accent hover:bg-hud-accent/10"
                    >
                      Review
                    </button>
                  ))}
                {d.approved && (
                  <button
                    onClick={() => onReview(d.id)}
                    className="border border-hud-line/50 px-1.5 py-[1px] text-[8px] uppercase tracking-[0.1em] text-hud-dim hover:text-hud-bright"
                  >
                    Re-run
                  </button>
                )}
              </div>

              {isOpen && d.result && (
                <div className="mb-1 ml-2 border-l border-hud-line/40 pl-2">
                  <div className="mb-[2px]">
                    <Label>{d.result.title}</Label>
                  </div>
                  {d.result.lines.map((l, i) => (
                    <CheckLineRow key={i} label={l.label} status={l.status} detail={l.detail} />
                  ))}
                  <div className="mt-1 flex justify-between">
                    <Label>Status</Label>
                    <span className="text-[9px] tracking-widest" style={{ color: departmentColor(d.status) }}>
                      {d.status.replace("_", "-")}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-2 border-t border-hud-line/40 pt-1 text-[8px] leading-snug text-hud-dim">
        Every check runs against the current vehicle configuration. Changing the vehicle clears all
        approvals.
      </p>
    </Panel>
  );
}
