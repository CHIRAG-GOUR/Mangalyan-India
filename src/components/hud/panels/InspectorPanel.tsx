import { Panel, Readout, Label, CommandButton } from "../primitives";
import { componentById } from "@/sim/vehicle/stack";
import type { SimSnapshot, SimulationEngine } from "@/sim/engine";
import { viewStore } from "@/sim/viewStore";

const num = (v: number, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";

/**
 * Component inspector (spec §7).
 *
 * Shows the real engineering state of whatever the commander selected: live
 * motor readings if it has one, and its structural role and dependencies
 * either way. Every value comes from the simulation.
 */
export function InspectorPanel({
  engine,
  componentId,
  s,
}: {
  engine: SimulationEngine;
  componentId: string;
  s: SimSnapshot;
}) {
  const def = componentById(componentId);
  if (!def) return null;

  const motor = s.motors.find((m) => m.id === componentId);
  const attached = engine.stack.has(componentId);
  const blocked = engine.stack.blockedReason(componentId);

  const status = motor?.separated
    ? { text: "SEPARATED", color: "var(--hud-dim)" }
    : !attached
      ? { text: "NOT INSTALLED", color: "var(--status-bad)" }
      : motor?.burning
        ? { text: "BURNING", color: "var(--status-warn)" }
        : { text: "READY", color: "var(--status-go)" };

  return (
    <Panel title={`Inspector · ${def.label}`} accent>
      <div className="mb-2 flex items-center justify-between border-b border-hud-line/40 pb-1">
        <Label>{def.designation}</Label>
        <span className="text-[10px] tracking-[0.18em]" style={{ color: status.color }}>
          {status.text}
        </span>
      </div>

      <Readout label="Category" value={def.category} />
      <Readout label="Dry mass" value={num(def.dryMass, 0)} unit="kg" />
      {def.propMass > 0 && (
        <>
          <Readout label="Propellant" value={num(def.propMass, 0)} unit="kg" />
          <Readout label="Load" value={num(engine.stack.getLoading(componentId) * 100, 0)} unit="%" />
        </>
      )}
      <Readout label="Diameter" value={num(def.diameter, 1)} unit="m" />
      <Readout label="Length" value={num(def.length, 2)} unit="m" />

      {motor && !motor.separated && (
        <>
          <div className="mt-2 border-t border-hud-line/40 pt-1">
            <Label>Live motor state</Label>
          </div>
          <Readout label="Thrust" value={num(motor.thrust / 1000, 0)} unit="kN" />
          <Readout label="Chamber pressure" value={num(motor.chamber, 0)} unit="bar" />
          <Readout label="Propellant remaining" value={num(motor.propellant * 100, 1)} unit="%" />
          <Readout label="Gimbal" value={num((motor.gimbal * 180) / Math.PI, 2)} unit="°" />
          <Readout label="Health" value={motor.healthy ? "NOMINAL" : "DEGRADED"} warn={!motor.healthy} />
        </>
      )}

      {/* Propellant loading is a real input: it changes mass and the fuel check. */}
      {def.propMass > 0 && attached && s.state === "ASSEMBLY" && (
        <div className="mt-2 border-t border-hud-line/40 pt-2">
          <Label>Propellant load</Label>
          <input
            type="range"
            min={0.5}
            max={1}
            step={0.01}
            defaultValue={engine.stack.getLoading(componentId)}
            onChange={(e) => engine.stack.setLoading(componentId, Number(e.target.value))}
            className="mt-1 w-full accent-[var(--india-saffron)]"
          />
          <p className="text-[8px] leading-snug text-hud-dim">
            Reducing the load lowers vehicle mass but reduces achievable orbit. The fuel department
            checks this.
          </p>
        </div>
      )}

      <p className="mt-2 border-t border-hud-line/40 pt-1 text-[9px] leading-snug text-hud-dim">{def.note}</p>

      {blocked && blocked !== "Already attached" && (
        <p className="mt-1 text-[8px] leading-snug text-status-warn">{blocked}</p>
      )}

      <div className="mt-2">
        <CommandButton onClick={() => viewStore.select(null)} tone="neutral">
          Close
        </CommandButton>
      </div>
    </Panel>
  );
}
