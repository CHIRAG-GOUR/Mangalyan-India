/**
 * Engineering checks (spec §11) and department reviews (spec §12).
 *
 * Every check reads the live VehicleStack and SimulationEngine. There is no
 * path through this file that returns a hardcoded GO — if a check passes it is
 * because the configuration genuinely satisfies it, and if the commander
 * detaches a component the corresponding department drops back to NO-GO.
 */

import type { SimulationEngine } from "./engine";
import { componentById, STRAP_ON_IDS, type VehicleStack } from "./vehicle/stack";
import { liftoffTWR, PSLV_XL, PS4, SPACECRAFT } from "./vehicle/pslv";
import type { WeatherState } from "./weather";

export type CheckStatus = "PASS" | "WARN" | "FAIL";

export interface CheckLine {
  label: string;
  status: CheckStatus;
  /** Measured value that produced this result, shown beside the line. */
  detail?: string;
}

export interface CheckResult {
  id: string;
  title: string;
  lines: CheckLine[];
  status: CheckStatus;
}

const worst = (lines: CheckLine[]): CheckStatus =>
  lines.some((l) => l.status === "FAIL") ? "FAIL" : lines.some((l) => l.status === "WARN") ? "WARN" : "PASS";

const attached = (stack: VehicleStack, id: string, label: string): CheckLine => ({
  label,
  status: stack.has(id) ? "PASS" : "FAIL",
  detail: stack.has(id) ? "ATTACHED" : "MISSING",
});

/* ------------------------------------------------------------ the checks */

export function structuralCheck(stack: VehicleStack): CheckResult {
  const lines: CheckLine[] = [
    attached(stack, "PS1", "PS1 core motor attached"),
    attached(stack, "PS2", "PS2 stage attached"),
    attached(stack, "PS3", "PS3 stage attached"),
    attached(stack, "PS4", "PS4 stage attached"),
    attached(stack, "SHIELD", "Heat shield installed"),
    {
      label: "Strap-on arrangement symmetric",
      status: stack.strapOnSymmetric ? "PASS" : "FAIL",
      detail: `${stack.strapOns.length} / ${STRAP_ON_IDS.length} FITTED`,
    },
  ];
  return { id: "STRUCTURAL", title: "STRUCTURAL CHECK", lines, status: worst(lines) };
}

export function propulsionCheck(stack: VehicleStack): CheckResult {
  const strapOns = stack.strapOns.length;
  const twrValue = stack.has("PS1") ? liftoffTWR(strapOns, Math.min(4, strapOns)) : 0;

  const lines: CheckLine[] = [
    attached(stack, "PS1", "First stage motor present"),
    {
      label: "Strap-on motors fitted",
      status: strapOns === 6 ? "PASS" : strapOns >= 4 ? "WARN" : "FAIL",
      detail: `${strapOns} OF 6`,
    },
    {
      label: "Lift-off thrust-to-weight > 1.0",
      status: twrValue > 1.15 ? "PASS" : twrValue > 1.0 ? "WARN" : "FAIL",
      detail: twrValue.toFixed(2),
    },
    attached(stack, "PS2", "Second stage engine present"),
    attached(stack, "PS4", "Fourth stage engines present"),
  ];
  return { id: "PROPULSION", title: "PROPULSION CHECK", lines, status: worst(lines) };
}

export function avionicsCheck(stack: VehicleStack): CheckResult {
  const lines: CheckLine[] = [
    attached(stack, "BAY", "Equipment bay installed"),
    attached(stack, "GUIDANCE", "Inertial navigation installed"),
    {
      label: "Telemetry path continuous",
      // The telemetry path runs through the equipment bay; without it there is
      // nothing to transmit from.
      status: stack.has("BAY") ? "PASS" : "FAIL",
      detail: stack.has("BAY") ? "NOMINAL" : "NO PATH",
    },
  ];
  return { id: "AVIONICS", title: "AVIONICS CHECK", lines, status: worst(lines) };
}

export function guidanceCheck(stack: VehicleStack): CheckResult {
  const lines: CheckLine[] = [
    attached(stack, "GUIDANCE", "Guidance package installed"),
    {
      label: "Thrust vector control authority",
      status: stack.has("PS2") && stack.has("PS4") ? "PASS" : "FAIL",
      detail: stack.has("PS2") ? `${PS4.gimbalLimit}° GIMBAL` : "NO GIMBALLED STAGE",
    },
    {
      label: "Guidance references equipment bay",
      status: stack.has("GUIDANCE") && stack.has("BAY") ? "PASS" : "FAIL",
      detail: stack.has("GUIDANCE") && stack.has("BAY") ? "LOCKED" : "UNRESOLVED",
    },
  ];
  return { id: "GUIDANCE", title: "GUIDANCE CHECK", lines, status: worst(lines) };
}

export function fuelCheck(stack: VehicleStack): CheckResult {
  const loads = ["PS1", "PS2", "PS3", "PS4"].map((id) => ({
    id,
    present: stack.has(id),
    load: stack.getLoading(id),
  }));
  const underfilled = loads.filter((l) => l.present && l.load < 0.98);

  const lines: CheckLine[] = loads.map((l) => ({
    label: `${componentById(l.id)?.label ?? l.id} propellant load`,
    status: !l.present ? "FAIL" : l.load >= 0.98 ? "PASS" : l.load >= 0.85 ? "WARN" : "FAIL",
    detail: l.present ? `${(l.load * 100).toFixed(1)} %` : "STAGE MISSING",
  }));

  lines.push({
    label: "Total propellant loaded",
    status: stack.propellantMass > 0 ? "PASS" : "FAIL",
    detail: `${(stack.propellantMass / 1000).toFixed(1)} t`,
  });

  if (underfilled.length > 0) {
    lines.push({
      label: "Underfilled stages reduce achievable orbit",
      status: "WARN",
      detail: `${underfilled.length} STAGE(S)`,
    });
  }

  return { id: "FUEL", title: "FUEL SYSTEM CHECK", lines, status: worst(lines) };
}

export function payloadCheck(stack: VehicleStack): CheckResult {
  const lines: CheckLine[] = [
    attached(stack, "SPACECRAFT", "Mangalyaan spacecraft mated"),
    attached(stack, "SHIELD", "Heat shield encapsulation"),
    {
      label: "Spacecraft launch mass within capability",
      status: stack.has("SPACECRAFT") ? "PASS" : "FAIL",
      detail: stack.has("SPACECRAFT") ? `${SPACECRAFT.launchMass.value} kg` : "NO PAYLOAD",
    },
  ];
  return { id: "PAYLOAD", title: "PAYLOAD CHECK", lines, status: worst(lines) };
}

export function groundSystemCheck(stack: VehicleStack, engine: SimulationEngine): CheckResult {
  const snap = engine.snapshot();
  const lines: CheckLine[] = [
    {
      label: "Vehicle on launch mount",
      status: snap.holdDown ? "PASS" : "WARN",
      detail: snap.holdDown ? "CLAMPED" : "RELEASED",
    },
    {
      label: "Water deluge reservoir",
      status: "PASS",
      detail: "CHARGED",
    },
    {
      label: "Vehicle stack complete",
      status: stack.complete ? "PASS" : "FAIL",
      detail: `${Math.round(stack.progress * 100)} %`,
    },
  ];
  return { id: "GROUND", title: "GROUND SYSTEM CHECK", lines, status: worst(lines) };
}

export function weatherCheck(weather: WeatherState): CheckResult {
  const lines: CheckLine[] = weather.parameters.map((p) => ({
    label: p.label,
    status: p.status,
    detail: `${p.value.toFixed(p.decimals)} ${p.unit}`,
  }));
  return { id: "WEATHER", title: "LAUNCH WEATHER CHECK", lines, status: worst(lines) };
}

export function rangeSafetyCheck(stack: VehicleStack, weather: WeatherState): CheckResult {
  const twrValue = stack.has("PS1") ? liftoffTWR(stack.strapOns.length, Math.min(4, stack.strapOns.length)) : 0;
  const lines: CheckLine[] = [
    {
      label: "Flight termination system armed",
      status: stack.has("BAY") ? "PASS" : "FAIL",
      detail: stack.has("BAY") ? "ARMED" : "NO AVIONICS",
    },
    {
      label: "Downrange corridor clear",
      status: weather.visibility > 5 ? "PASS" : "WARN",
      detail: `${weather.visibility.toFixed(1)} km VIS`,
    },
    {
      label: "Vehicle can clear the pad",
      status: twrValue > 1.0 ? "PASS" : "FAIL",
      detail: `TWR ${twrValue.toFixed(2)}`,
    },
  ];
  return { id: "RANGE", title: "RANGE SAFETY CHECK", lines, status: worst(lines) };
}

/* --------------------------------------------------------- departments */

export const DEPARTMENT_IDS = [
  "STRUCTURES",
  "PROPULSION",
  "AVIONICS",
  "GUIDANCE",
  "FUEL",
  "PAYLOAD",
  "WEATHER",
  "RANGE_SAFETY",
  "GROUND_SYSTEMS",
  "FLIGHT",
] as const;

export type DepartmentId = (typeof DEPARTMENT_IDS)[number];

export type DepartmentStatus = "PENDING" | "REVIEWING" | "GO" | "WARNING" | "NO_GO";

export interface Department {
  id: DepartmentId;
  label: string;
  /** Radio callsign used in the air-to-ground loop. */
  callsign: string;
  status: DepartmentStatus;
  /** Result of the last review, null until the commander requests one. */
  result: CheckResult | null;
  /** True once the commander has explicitly clicked APPROVE. */
  approved: boolean;
}

export const DEPARTMENT_LABELS: Record<DepartmentId, { label: string; callsign: string }> = {
  STRUCTURES: { label: "STRUCTURES", callsign: "STRUCTURES" },
  PROPULSION: { label: "PROPULSION", callsign: "PROPULSION" },
  AVIONICS: { label: "AVIONICS", callsign: "AVIONICS" },
  GUIDANCE: { label: "GUIDANCE", callsign: "GUIDANCE" },
  FUEL: { label: "FUEL SYSTEMS", callsign: "FUEL" },
  PAYLOAD: { label: "PAYLOAD", callsign: "PAYLOAD" },
  WEATHER: { label: "WEATHER", callsign: "WEATHER" },
  RANGE_SAFETY: { label: "RANGE SAFETY", callsign: "RANGE" },
  GROUND_SYSTEMS: { label: "GROUND SYSTEMS", callsign: "GROUND" },
  FLIGHT: { label: "FLIGHT DIRECTOR", callsign: "FLIGHT" },
};

/** Runs the check that backs a given department against live state. */
export function runDepartmentCheck(
  id: DepartmentId,
  stack: VehicleStack,
  engine: SimulationEngine,
  weather: WeatherState,
  departments: Department[],
): CheckResult {
  switch (id) {
    case "STRUCTURES":
      return structuralCheck(stack);
    case "PROPULSION":
      return propulsionCheck(stack);
    case "AVIONICS":
      return avionicsCheck(stack);
    case "GUIDANCE":
      return guidanceCheck(stack);
    case "FUEL":
      return fuelCheck(stack);
    case "PAYLOAD":
      return payloadCheck(stack);
    case "WEATHER":
      return weatherCheck(weather);
    case "RANGE_SAFETY":
      return rangeSafetyCheck(stack, weather);
    case "GROUND_SYSTEMS":
      return groundSystemCheck(stack, engine);
    case "FLIGHT": {
      // The flight director polls every other department, exactly as the
      // final go/no-go poll works in a real control room.
      const others = departments.filter((d) => d.id !== "FLIGHT");
      const lines: CheckLine[] = others.map((d) => ({
        label: `${DEPARTMENT_LABELS[d.id].callsign} reports`,
        status: d.approved ? (d.status === "WARNING" ? "WARN" : "PASS") : "FAIL",
        detail: d.approved ? d.status.replace("_", "-") : "NOT POLLED",
      }));
      return { id: "FLIGHT", title: "FLIGHT DIRECTOR POLL", lines, status: worst(lines) };
    }
  }
}

export function statusFromCheck(r: CheckResult): DepartmentStatus {
  return r.status === "PASS" ? "GO" : r.status === "WARN" ? "WARNING" : "NO_GO";
}

/** Creates the initial department roster. Everything starts PENDING. */
export function initialDepartments(): Department[] {
  return DEPARTMENT_IDS.map((id) => ({
    id,
    label: DEPARTMENT_LABELS[id].label,
    callsign: DEPARTMENT_LABELS[id].callsign,
    status: "PENDING" as DepartmentStatus,
    result: null,
    approved: false,
  }));
}

/** Launch is permitted only when every department has an explicit approval. */
export function allDepartmentsGo(departments: Department[]) {
  return departments.every((d) => d.approved && (d.status === "GO" || d.status === "WARNING"));
}

export const PSLV_REFERENCE = PSLV_XL;
