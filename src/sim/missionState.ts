import { PROFILE_DURATION } from "./profile";
/**
 * MissionStateMachine.
 *
 * Two rules govern this file:
 *
 *  1. NO AUTOMATIC PROGRESSION THROUGH A COMMANDER GATE. States flagged
 *     `awaitsCommander` are terminal until an explicit user command arrives.
 *     The simulation will sit in ASSEMBLY forever if nobody acts.
 *
 *  2. THE 120-SECOND CLOCK COUNTS ACTIVE TIME ONLY. Time spent parked at a
 *     commander gate does not advance the demonstration clock, so the default
 *     successful run reaches MARS_ORBIT at exactly 120.000 s of active
 *     simulation time regardless of how long the student deliberates.
 */

export type MissionState =
  // --- pre-flight, all commander-gated -------------------------------------
  | "ASSEMBLY"
  | "INSPECTION"
  | "DEPARTMENT_APPROVAL"
  | "LAUNCH_READY"
  | "LAUNCH_AUTHORIZED"
  | "COUNTDOWN"
  // --- powered flight ------------------------------------------------------
  | "IGNITION"
  | "LIFTOFF"
  | "ASCENT"
  | "STAGING"
  | "ORBIT"
  // --- interplanetary ------------------------------------------------------
  | "TRANS_MARS_READY"
  | "TRANS_MARS_BURN"
  | "INTERPLANETARY_CRUISE"
  | "MARS_APPROACH"
  | "MARS_ORBIT_INSERTION_READY"
  | "MARS_ORBIT_INSERTION"
  | "MARS_ORBIT"
  | "MISSION_COMPLETE"
  // --- clearly-labelled hypothetical extension ------------------------------
  | "MARS_LANDING_PREPARATION"
  | "DEORBIT"
  | "ENTRY"
  | "DESCENT"
  | "LANDING"
  | "SURFACE"
  // --- off-nominal ---------------------------------------------------------
  | "ABORTED"
  | "FAILED";

/** Commands the commander can issue. Nothing else moves the machine. */
export type MissionCommand =
  | "BEGIN_INSPECTION"
  | "BEGIN_APPROVALS"
  | "APPROVALS_COMPLETE"
  | "AUTHORIZE_LAUNCH"
  | "START_COUNTDOWN"
  | "ABORT"
  | "EXECUTE_TMI"
  | "EXECUTE_MOI"
  | "ENTER_HYPOTHETICAL_LANDING"
  | "EXECUTE_DEORBIT"
  | "RESET";

export interface PhaseSpec {
  state: MissionState;
  label: string;
  /** The machine parks here until the commander issues a command. */
  awaitsCommander: boolean;
  /** Prompt shown while parked. */
  prompt?: string;
  /** True once implemented; false renders as "MODULE UNDER DEVELOPMENT". */
  implemented: boolean;
}

/**
 * Phase metadata: labels, commander gates and their prompts.
 * Timing lives in profile.ts, which is the single source of truth.
 */
export const PHASES: PhaseSpec[] = [
  {
    state: "ASSEMBLY",
    label: "VEHICLE ASSEMBLY",
    awaitsCommander: true,
    prompt: "ASSEMBLE THE LAUNCH VEHICLE",
    implemented: true,
  },
  {
    state: "INSPECTION",
    label: "ENGINEERING INSPECTION",
    awaitsCommander: true,
    prompt: "RUN THE ENGINEERING CHECKS",
    implemented: true,
  },
  {
    state: "DEPARTMENT_APPROVAL",
    label: "DEPARTMENT REVIEW",
    awaitsCommander: true,
    prompt: "OBTAIN GO FROM ALL DEPARTMENTS",
    implemented: true,
  },
  {
    state: "LAUNCH_READY",
    label: "LAUNCH READINESS",
    awaitsCommander: true,
    prompt: "AUTHORIZE LAUNCH",
    implemented: true,
  },
  {
    state: "LAUNCH_AUTHORIZED",
    label: "LAUNCH AUTHORIZED",
    awaitsCommander: true,
    prompt: "START TERMINAL COUNT",
    implemented: true,
  },
  {
    state: "COUNTDOWN",
    label: "TERMINAL COUNT",
    awaitsCommander: false,
    implemented: true,
  },
  { state: "IGNITION", label: "IGNITION", awaitsCommander: false, implemented: true },
  { state: "LIFTOFF", label: "LIFT-OFF", awaitsCommander: false, implemented: true },
  { state: "ASCENT", label: "POWERED ASCENT", awaitsCommander: false, implemented: true },
  { state: "STAGING", label: "STAGING", awaitsCommander: false, implemented: true },
  {
    state: "ORBIT",
    label: "EARTH PARKING ORBIT",
    awaitsCommander: false,
    implemented: true,
  },
  {
    state: "TRANS_MARS_READY",
    label: "TMI READY",
    awaitsCommander: true,
    prompt: "EXECUTE TRANS-MARS INJECTION",
    implemented: true,
  },
  {
    state: "TRANS_MARS_BURN",
    label: "TRANS-MARS INJECTION",
    awaitsCommander: false,
    implemented: true,
  },
  {
    state: "INTERPLANETARY_CRUISE",
    label: "INTERPLANETARY CRUISE",
    awaitsCommander: false,
    implemented: true,
  },
  {
    state: "MARS_APPROACH",
    label: "MARS APPROACH",
    awaitsCommander: false,
    implemented: true,
  },
  {
    state: "MARS_ORBIT_INSERTION_READY",
    label: "MOI READY",
    awaitsCommander: true,
    prompt: "EXECUTE MARS ORBIT INSERTION",
    implemented: true,
  },
  {
    state: "MARS_ORBIT_INSERTION",
    label: "MARS ORBIT INSERTION",
    awaitsCommander: false,
    implemented: true,
  },
  { state: "MARS_ORBIT", label: "MARS ORBIT", awaitsCommander: false, implemented: true },
];

/**
 * Total demonstration budget. The flight profile is the single source of
 * truth for mission timing; this re-export keeps callers from having to know
 * that. profile.ts asserts at load that it ends at exactly 120 s.
 */
export const MISSION_DURATION = PROFILE_DURATION;

export const phaseSpec = (s: MissionState): PhaseSpec | undefined =>
  PHASES.find((p) => p.state === s);

/**
 * Legal transitions. A transition absent from this table cannot occur — the
 * engine throws rather than silently entering an impossible state.
 */
const TRANSITIONS: Partial<Record<MissionState, Partial<Record<MissionCommand, MissionState>>>> = {
  ASSEMBLY: { BEGIN_INSPECTION: "INSPECTION", RESET: "ASSEMBLY" },
  INSPECTION: { BEGIN_APPROVALS: "DEPARTMENT_APPROVAL", RESET: "ASSEMBLY" },
  DEPARTMENT_APPROVAL: { APPROVALS_COMPLETE: "LAUNCH_READY", RESET: "ASSEMBLY" },
  LAUNCH_READY: { AUTHORIZE_LAUNCH: "LAUNCH_AUTHORIZED", RESET: "ASSEMBLY" },
  LAUNCH_AUTHORIZED: { START_COUNTDOWN: "COUNTDOWN", ABORT: "ABORTED", RESET: "ASSEMBLY" },
  COUNTDOWN: { ABORT: "ABORTED", RESET: "ASSEMBLY" },
  IGNITION: { ABORT: "ABORTED", RESET: "ASSEMBLY" },
  ORBIT: { RESET: "ASSEMBLY" },
  TRANS_MARS_READY: { EXECUTE_TMI: "TRANS_MARS_BURN", RESET: "ASSEMBLY" },
  MARS_ORBIT_INSERTION_READY: { EXECUTE_MOI: "MARS_ORBIT_INSERTION", RESET: "ASSEMBLY" },
  MARS_ORBIT: { ENTER_HYPOTHETICAL_LANDING: "MARS_LANDING_PREPARATION", RESET: "ASSEMBLY" },
  MISSION_COMPLETE: { ENTER_HYPOTHETICAL_LANDING: "MARS_LANDING_PREPARATION", RESET: "ASSEMBLY" },
  MARS_LANDING_PREPARATION: { EXECUTE_DEORBIT: "DEORBIT", RESET: "ASSEMBLY" },
  ABORTED: { RESET: "ASSEMBLY" },
  FAILED: { RESET: "ASSEMBLY" },
};

/** Returns the next state for a command, or null if the command is not legal. */
export function transition(from: MissionState, cmd: MissionCommand): MissionState | null {
  return TRANSITIONS[from]?.[cmd] ?? null;
}

/** Commands currently available to the commander. */
export function availableCommands(from: MissionState): MissionCommand[] {
  return Object.keys(TRANSITIONS[from] ?? {}) as MissionCommand[];
}

/**
 * Transitions that the flight itself drives once powered flight has begun —
 * these are physics consequences (the vehicle ran out of propellant; it
 * reached orbital velocity), not decisions, so they are not commander-gated.
 */
export const FLIGHT_DRIVEN: MissionState[] = [
  "IGNITION",
  "LIFTOFF",
  "ASCENT",
  "STAGING",
  "ORBIT",
  "TRANS_MARS_BURN",
  "INTERPLANETARY_CRUISE",
  "MARS_APPROACH",
  "MARS_ORBIT_INSERTION",
];

export const isCommanderGate = (s: MissionState) => phaseSpec(s)?.awaitsCommander ?? false;

/* --------------------------------------------------------------- the clock */

/**
 * MissionClock — accumulates ACTIVE simulation seconds against the 120 s
 * demonstration budget. Frozen while parked at a commander gate or paused.
 *
 * Deliberately driven by explicit dt accumulation rather than wall-clock
 * sampling, so the final state is deterministic and reproducible (spec §29).
 */
export class MissionClock {
  /** Active simulation seconds elapsed. */
  elapsed = 0;
  /** Time multiplier applied to real time. */
  rate = 1;
  paused = false;
  /** Frozen because the machine is parked at a commander gate. */
  private gated = false;

  setGated(g: boolean) {
    this.gated = g;
  }

  get frozen() {
    return this.paused || this.gated;
  }

  get remaining() {
    return Math.max(0, MISSION_DURATION - this.elapsed);
  }

  /** Fraction of the demonstration complete, 0..1. */
  get progress() {
    return Math.min(1, this.elapsed / MISSION_DURATION);
  }

  /**
   * Advance the clock. Returns the number of active seconds actually applied,
   * which the physics integrator then steps through.
   */
  advance(dtReal: number) {
    if (this.frozen) return 0;
    const dt = Math.min(dtReal, 0.25) * this.rate;
    this.elapsed += dt;
    return dt;
  }

  reset() {
    this.elapsed = 0;
    this.rate = 1;
    this.paused = false;
    this.gated = false;
  }
}

/** MM:SS.mmm against the demonstration timeline. */
export function formatMissionClock(t: number) {
  const clamped = Math.max(0, t);
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}
