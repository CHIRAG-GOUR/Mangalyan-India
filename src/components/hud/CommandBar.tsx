import { CommandButton, Panel } from "./primitives";
import type { SimSnapshot, SimulationEngine } from "@/sim/engine";
import { phaseSpec } from "@/sim/missionState";
import { viewStore, useView } from "@/sim/viewStore";
import type { Department } from "@/sim/checks";
import type { WeatherState } from "@/sim/weather";

/**
 * The commander's console (spec §4, §14, §15).
 *
 * This is the only place the mission can be advanced. Each gate exposes
 * exactly the command that is legal from the current state, and the button is
 * disabled — with the reason in its tooltip — until its preconditions are
 * genuinely met.
 */
export function CommandBar({
  engine,
  s,
  departments,
  allGo,
  weather,
  onResetApprovals,
}: {
  engine: SimulationEngine;
  s: SimSnapshot;
  departments: Department[];
  allGo: boolean;
  weather: WeatherState;
  onResetApprovals: () => void;
}) {
  const view = useView();
  const phase = phaseSpec(s.state);
  const stackComplete = engine.stack.complete;
  const reviewed = departments.filter((d) => d.result).length;

  const cmd = (c: Parameters<SimulationEngine["command"]>[0]) => engine.command(c);

  /** The gate-specific action, or null when the flight is driving itself. */
  const action = () => {
    switch (s.state) {
      case "ASSEMBLY":
        return (
          <CommandButton
            onClick={() => cmd("BEGIN_INSPECTION")}
            disabled={!stackComplete}
            title={stackComplete ? "Proceed to engineering inspection" : "The vehicle is not fully assembled"}
          >
            Proceed to inspection
          </CommandButton>
        );
      case "INSPECTION":
        return (
          <CommandButton
            onClick={() => {
              viewStore.setPanel("DEPARTMENTS");
              cmd("BEGIN_APPROVALS");
            }}
          >
            Begin department review
          </CommandButton>
        );
      case "DEPARTMENT_APPROVAL":
        return (
          <CommandButton
            onClick={() => cmd("APPROVALS_COMPLETE")}
            disabled={!allGo}
            title={
              allGo
                ? "All departments are GO"
                : `${departments.filter((d) => d.approved).length} of ${departments.length} departments approved`
            }
          >
            Departments complete
          </CommandButton>
        );
      case "LAUNCH_READY":
        return (
          <CommandButton onClick={() => cmd("AUTHORIZE_LAUNCH")} tone="warn">
            Authorize launch
          </CommandButton>
        );
      case "LAUNCH_AUTHORIZED":
        return (
          <>
            <CommandButton onClick={() => cmd("START_COUNTDOWN")} tone="warn">
              Start terminal count
            </CommandButton>
            <CommandButton onClick={() => cmd("ABORT")} tone="bad">
              Abort
            </CommandButton>
          </>
        );
      case "COUNTDOWN":
      case "IGNITION":
        return (
          <CommandButton onClick={() => cmd("ABORT")} tone="bad">
            Abort launch
          </CommandButton>
        );
      case "TRANS_MARS_READY":
        return (
          <CommandButton onClick={() => cmd("EXECUTE_TMI")} tone="warn">
            Execute trans-Mars injection
          </CommandButton>
        );
      case "MARS_ORBIT_INSERTION_READY":
        return (
          <CommandButton onClick={() => cmd("EXECUTE_MOI")} tone="warn">
            Execute Mars orbit insertion
          </CommandButton>
        );
      case "ABORTED":
      case "FAILED":
        return (
          <CommandButton
            onClick={() => {
              cmd("RESET");
              onResetApprovals();
            }}
            tone="neutral"
          >
            Recycle mission
          </CommandButton>
        );
      default:
        return null;
    }
  };

  const gateAction = action();

  return (
    <>
      {/* panel selector */}
      <div className="pointer-events-auto absolute bottom-6 left-6 flex flex-col gap-[3px]">
        {(["TELEMETRY", "ASSEMBLY", "DEPARTMENTS", "WEATHER", "MISSION"] as const).map((p) => (
          <button
            key={p}
            onClick={() => viewStore.setPanel(p)}
            className={`border px-2 py-1 text-left text-[9px] uppercase tracking-[0.14em] transition-colors ${
              view.panel === p
                ? "border-hud-accent/70 bg-hud-accent/12 text-hud-bright"
                : "border-hud-line/60 bg-hud-panel/60 text-hud-dim hover:text-hud-bright"
            }`}
          >
            {p === "TELEMETRY" ? "INSPECT" : p}
          </button>
        ))}
      </div>

      {/* the commander's action */}
      <div className="pointer-events-auto absolute bottom-6 left-1/2 -translate-x-1/2">
        {s.awaitingCommander && phase?.prompt && (
          <div className="mb-2 text-center">
            <div className="text-[9px] uppercase tracking-[0.4em] text-status-warn">
              Mission paused — awaiting commander
            </div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-hud-bright">{phase.prompt}</div>
          </div>
        )}
        {s.state === "ABORTED" && (
          <div className="mb-2 text-center text-[11px] uppercase tracking-[0.2em] text-status-bad">
            Countdown stopped · launch aborted
            {s.abortReason ? ` · ${s.abortReason}` : ""}
          </div>
        )}
        <div className="flex items-center justify-center gap-2">{gateAction}</div>
      </div>

      {/* time controls */}
      <div className="pointer-events-auto absolute bottom-6 right-6">
        <Panel title="Simulation">
          <div className="flex items-center gap-[3px]">
            <button
              onClick={() => engine.setPaused(!s.paused)}
              className={`border px-2 py-1 text-[9px] uppercase tracking-[0.14em] ${
                s.paused ? "border-status-warn/70 bg-status-warn/12 text-status-warn" : "border-hud-line/60 text-hud-dim"
              }`}
            >
              {s.paused ? "Resume" : "Pause"}
            </button>
            {[0.25, 0.5, 1, 2, 5].map((r) => (
              <button
                key={r}
                onClick={() => engine.setTimeRate(r)}
                className={`border px-1.5 py-1 text-[9px] tabular-nums ${
                  Math.abs(s.timeRate - r) < 0.001
                    ? "border-hud-accent/70 bg-hud-accent/12 text-hud-bright"
                    : "border-hud-line/60 text-hud-dim hover:text-hud-bright"
                }`}
              >
                {r}×
              </button>
            ))}
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[8px] uppercase tracking-[0.16em] text-hud-dim">
              {reviewed}/{departments.length} reviewed · weather {weather.status}
            </span>
            <button
              onClick={() => {
                engine.command("RESET");
                onResetApprovals();
                viewStore.setPanel("ASSEMBLY");
              }}
              className="border border-status-warn/50 px-2 py-[2px] text-[8px] uppercase tracking-[0.14em] text-status-warn"
            >
              Reset mission
            </button>
          </div>
        </Panel>
      </div>
    </>
  );
}
