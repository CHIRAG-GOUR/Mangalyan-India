import { useState } from "react";
import { Panel, Label, CommandButton } from "../primitives";
import { COMPONENTS, componentById } from "@/sim/vehicle/stack";
import type { SimulationEngine } from "@/sim/engine";
import { viewStore } from "@/sim/viewStore";

/**
 * Vehicle assembly (spec §10).
 *
 * The commander attaches every component. Nothing auto-assembles, and a
 * component whose prerequisites are missing cannot be attached — the panel
 * explains exactly what is blocking it rather than silently refusing.
 *
 * Detaching a component cascades to everything mounted on it and invalidates
 * any department approvals already granted.
 */
export function AssemblyPanel({
  engine,
  onChange,
}: {
  engine: SimulationEngine;
  onChange: () => void;
}) {
  // Local counter forces a re-read of the stack, which lives outside React.
  const [, bump] = useState(0);
  const stack = engine.stack;

  const act = (fn: () => void) => {
    fn();
    onChange();
    bump((n) => n + 1);
  };

  const groups = [
    { title: "CORE STAGES", ids: ["PS1", "PS2", "PS3", "PS4"] },
    { title: "STRAP-ON MOTORS", ids: ["SOM1", "SOM2", "SOM3", "SOM4", "SOM5", "SOM6"] },
    { title: "AVIONICS & PAYLOAD", ids: ["BAY", "GUIDANCE", "SPACECRAFT", "SHIELD"] },
  ];

  return (
    <Panel title={`Vehicle assembly · ${Math.round(stack.progress * 100)}%`} accent={!stack.complete}>
      <div className="mb-2 h-[3px] w-full bg-hud-line/30">
        <div
          className="h-full transition-all"
          style={{
            width: `${stack.progress * 100}%`,
            background: stack.complete ? "var(--status-go)" : "var(--india-saffron)",
          }}
        />
      </div>

      <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="mb-[2px] border-b border-hud-line/50 pb-[2px]">
              <Label>{g.title}</Label>
            </div>
            {g.ids.map((id) => {
              const def = componentById(id);
              if (!def) return null;
              const attached = stack.has(id);
              const blocked = stack.blockedReason(id);
              return (
                <div key={id} className="flex items-center justify-between gap-2 py-[2px]">
                  <button
                    onMouseEnter={() => viewStore.hover(id)}
                    onMouseLeave={() => viewStore.hover(null)}
                    onClick={() => viewStore.select(id)}
                    className="flex-1 text-left text-[9px] tracking-wide text-hud-bright/85 hover:text-hud-accent"
                    title={def.note}
                  >
                    <span style={{ color: attached ? "var(--status-go)" : "var(--hud-dim)" }}>
                      {attached ? "✓" : "○"}
                    </span>{" "}
                    {def.label}
                  </button>
                  {attached ? (
                    <button
                      onClick={() => act(() => stack.detach(id))}
                      className="border border-status-bad/40 px-1.5 py-[1px] text-[8px] uppercase tracking-[0.1em] text-status-bad/90 hover:bg-status-bad/10"
                    >
                      Detach
                    </button>
                  ) : (
                    <button
                      onClick={() => act(() => stack.attach(id))}
                      disabled={!!blocked}
                      title={blocked ?? "Attach this component"}
                      className="border border-status-go/40 px-1.5 py-[1px] text-[8px] uppercase tracking-[0.1em] text-status-go/90 hover:bg-status-go/10 disabled:cursor-not-allowed disabled:border-hud-line/40 disabled:text-hud-dim"
                    >
                      Attach
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Explain the first unmet dependency rather than leaving a dead button. */}
      {!stack.complete && (
        <p className="mt-2 border-t border-hud-line/40 pt-1 text-[8px] leading-snug text-status-warn">
          {COMPONENTS.filter((c) => !stack.has(c.id))
            .map((c) => stack.blockedReason(c.id))
            .find((r) => r && r !== "Already attached") ?? "Attach the remaining components."}
        </p>
      )}

      <div className="mt-2 flex gap-[3px] border-t border-hud-line/40 pt-2">
        <CommandButton onClick={() => act(() => stack.attachAll())} tone="neutral">
          Stack all
        </CommandButton>
        <CommandButton onClick={() => act(() => stack.reset())} tone="bad">
          Clear
        </CommandButton>
      </div>
    </Panel>
  );
}
