/**
 * Flight profile — the controlled trajectory the vehicle flies.
 *
 * DESIGN NOTE
 * -----------
 * This is deliberately NOT a numerical integrator. An educational simulator
 * needs a mission that always works and always finishes on time; a free
 * integration of a vehicle with a razor-thin propellant margin does neither.
 * So the flight follows a keyframed profile, smoothly interpolated, and the
 * telemetry is derived from it.
 *
 * The values are chosen to be believable and internally consistent — altitude,
 * velocity and downrange always agree with each other and change smoothly —
 * without claiming to be a scientifically exact PSLV trajectory. Anything the
 * UI presents from this file is labelled SIMULATION, never historical data.
 *
 * Everything is keyed on the 120-second demonstration clock. Because commander
 * gates freeze that clock, this single parameter drives the whole mission and
 * the final state lands on exactly 120.000 s.
 */

import type { MissionState } from "./missionState";

export interface Keyframe {
  /** Absolute demonstration-clock time, seconds. */
  t: number;
  /** Altitude above Earth, m. */
  altitude: number;
  /** Speed, m/s. */
  velocity: number;
  /** Downrange distance, m. */
  downrange: number;
  /** Attitude above the horizon, degrees. 90 = vertical. */
  pitch: number;
  /** Fraction of the Earth-to-Mars journey completed, 0..1. */
  marsProgress: number;
  /**
   * Representative vehicle flight time, seconds since ignition. Displayed
   * alongside the demonstration clock so the compression is always visible
   * rather than implied (spec §72).
   */
  flightTime: number;
  /** Mission phase that begins at this keyframe. */
  state?: MissionState;
  /**
   * Commander gate reached at this keyframe. The clock freezes here until the
   * matching command arrives, then resumes from exactly this time — which is
   * what keeps the successful run landing on 120.000 s however long the
   * student takes to decide.
   */
  gate?: MissionState;
  /** Hardware that physically separates at this keyframe. */
  separate?: string[];
  /** Label for the event log when this keyframe is crossed. */
  event?: string;
  eventKind?: "info" | "go" | "warn";
}

export const PROFILE: Keyframe[] = [
  // --- terminal count: on the pad -------------------------------------------
  { t: 0, altitude: 0, velocity: 0, downrange: 0, pitch: 90, marsProgress: 0, flightTime: -10, state: "COUNTDOWN" },
  { t: 10, altitude: 0, velocity: 0, downrange: 0, pitch: 90, marsProgress: 0, flightTime: 0, state: "IGNITION", event: "IGNITION — PS1 AND FOUR GROUND-LIT STRAP-ONS", eventKind: "warn" },

  // --- lift-off and ascent ---------------------------------------------------
  { t: 12, altitude: 60, velocity: 45, downrange: 0, pitch: 90, marsProgress: 0, flightTime: 4, state: "LIFTOFF", event: "LIFT-OFF", eventKind: "go" },
  { t: 15, altitude: 1_800, velocity: 240, downrange: 40, pitch: 88, marsProgress: 0, flightTime: 16, event: "TOWER CLEARED — PITCH PROGRAM NOMINAL", eventKind: "go" },
  { t: 18, altitude: 9_500, velocity: 620, downrange: 900, pitch: 78, marsProgress: 0, flightTime: 32, state: "ASCENT" },
  { t: 21, altitude: 22_000, velocity: 1_150, downrange: 4_200, pitch: 66, marsProgress: 0, flightTime: 52, event: "MAX DYNAMIC PRESSURE", eventKind: "warn" },
  { t: 24, altitude: 38_000, velocity: 1_780, downrange: 11_000, pitch: 55, marsProgress: 0, flightTime: 70, separate: ["SOM1", "SOM2", "SOM3", "SOM4"], event: "GROUND-LIT STRAP-ON SEPARATION", eventKind: "go" },
  { t: 27, altitude: 58_000, velocity: 2_450, downrange: 22_000, pitch: 45, marsProgress: 0, flightTime: 92, separate: ["SOM5", "SOM6"], event: "AIR-LIT STRAP-ON SEPARATION", eventKind: "go" },
  { t: 30, altitude: 82_000, velocity: 3_100, downrange: 38_000, pitch: 36, marsProgress: 0, flightTime: 110, separate: ["PS1"], event: "PS1 SEPARATION — PS2 IGNITION", eventKind: "go" },

  // --- staging ----------------------------------------------------------------
  { t: 32, altitude: 105_000, velocity: 3_650, downrange: 56_000, pitch: 30, marsProgress: 0, flightTime: 135, state: "STAGING" },
  { t: 35, altitude: 138_000, velocity: 4_400, downrange: 92_000, pitch: 22, marsProgress: 0, flightTime: 203, separate: ["SHIELD"], event: "HEAT SHIELD SEPARATION — PAYLOAD EXPOSED", eventKind: "go" },
  { t: 39, altitude: 182_000, velocity: 5_500, downrange: 165_000, pitch: 14, marsProgress: 0, flightTime: 261, separate: ["PS2"], event: "PS2 SEPARATION — PS3 IGNITION", eventKind: "go" },
  { t: 43, altitude: 222_000, velocity: 6_600, downrange: 265_000, pitch: 8, marsProgress: 0, flightTime: 590, separate: ["PS3"], event: "PS3 SEPARATION — PS4 IGNITION", eventKind: "go" },
  { t: 45, altitude: 240_000, velocity: 7_200, downrange: 330_000, pitch: 5, marsProgress: 0, flightTime: 1_450 },

  // --- Earth parking orbit -----------------------------------------------------
  { t: 47, altitude: 246_000, velocity: 7_800, downrange: 420_000, pitch: 0, marsProgress: 0, flightTime: 2_570, state: "ORBIT", event: "SPACECRAFT INJECTED — 246 x 23,566 KM PARKING ORBIT", eventKind: "go" },

  // --- commander gate: trans-Mars injection -------------------------------------
  { t: 55, altitude: 246_000, velocity: 7_800, downrange: 1_800_000, pitch: 0, marsProgress: 0, flightTime: 2_246_400, state: "TRANS_MARS_BURN", gate: "TRANS_MARS_READY", event: "EARTH-BOUND OPERATIONS COMPLETE — AWAITING TMI COMMAND", eventKind: "go" },
  { t: 58, altitude: 480_000, velocity: 9_200, downrange: 2_400_000, pitch: 4, marsProgress: 0, flightTime: 2_249_000, event: "TRANS-MARS INJECTION BURN", eventKind: "go" },

  // --- interplanetary cruise ------------------------------------------------------
  { t: 66, altitude: 4_000_000, velocity: 11_400, downrange: 12_000_000, pitch: 0, marsProgress: 0.04, flightTime: 2_300_000, state: "INTERPLANETARY_CRUISE", event: "TMI COMPLETE — DEPARTING EARTH", eventKind: "go" },
  { t: 80, altitude: 40_000_000, velocity: 9_800, downrange: 60_000_000, pitch: 0, marsProgress: 0.32, flightTime: 10_000_000 },
  { t: 95, altitude: 120_000_000, velocity: 8_600, downrange: 160_000_000, pitch: 0, marsProgress: 0.68, flightTime: 19_000_000, event: "TRAJECTORY CORRECTION MANOEUVRE", eventKind: "info" },
  { t: 105, altitude: 200_000_000, velocity: 9_400, downrange: 240_000_000, pitch: 0, marsProgress: 0.9, flightTime: 25_000_000, state: "MARS_APPROACH", event: "MARS APPROACH — ENTERING SPHERE OF INFLUENCE", eventKind: "go" },

  // --- commander gate: Mars orbit insertion ----------------------------------------
  { t: 115, altitude: 240_000_000, velocity: 13_200, downrange: 295_000_000, pitch: 0, marsProgress: 1, flightTime: 27_820_800, state: "MARS_ORBIT_INSERTION", gate: "MARS_ORBIT_INSERTION_READY", event: "MARS ORBIT INSERTION POINT REACHED — AWAITING MOI COMMAND", eventKind: "go" },
  { t: 117, altitude: 240_000_000, velocity: 9_800, downrange: 297_000_000, pitch: 0, marsProgress: 1, flightTime: 27_822_000, event: "MARS ORBIT INSERTION BURN — LAM RESTART", eventKind: "warn" },
  { t: 120, altitude: 240_000_000, velocity: 4_400, downrange: 300_000_000, pitch: 0, marsProgress: 1, flightTime: 27_824_400, state: "MARS_ORBIT", event: "MARS ORBIT ACHIEVED — MISSION SUCCESS", eventKind: "go" },
];

/** Gate keyframes, in time order. */
export const GATES = PROFILE.filter((k) => k.gate);

/** Smoothstep easing so no value changes direction abruptly. */
const smooth = (k: number) => k * k * (3 - 2 * k);

export interface ProfileSample {
  altitude: number;
  velocity: number;
  downrange: number;
  /** Radians above the horizon. */
  pitch: number;
  marsProgress: number;
  flightTime: number;
  /** Vertical speed, m/s, derived from the profile slope. */
  verticalSpeed: number;
  /** Acceleration along the path, m/s², derived from the profile slope. */
  acceleration: number;
}

/** Interpolates between the two keyframes bracketing `t`. */
function raw(t: number) {
  const last = PROFILE[PROFILE.length - 1]!;
  const clamped = Math.max(0, Math.min(last.t, t));

  let a = PROFILE[0]!;
  let b = last;
  for (let i = 0; i < PROFILE.length - 1; i++) {
    if (clamped >= PROFILE[i]!.t && clamped <= PROFILE[i + 1]!.t) {
      a = PROFILE[i]!;
      b = PROFILE[i + 1]!;
      break;
    }
  }

  const span = b.t - a.t;
  const k = span > 0 ? smooth((clamped - a.t) / span) : 0;
  const lerp = (x: number, y: number) => x + (y - x) * k;

  return {
    altitude: lerp(a.altitude, b.altitude),
    velocity: lerp(a.velocity, b.velocity),
    downrange: lerp(a.downrange, b.downrange),
    pitch: (lerp(a.pitch, b.pitch) * Math.PI) / 180,
    marsProgress: lerp(a.marsProgress, b.marsProgress),
    flightTime: lerp(a.flightTime, b.flightTime),
  };
}

/**
 * Samples the profile, deriving rates by finite difference so vertical speed
 * and acceleration always agree with the altitude and velocity curves.
 *
 * The rates are per second of FLIGHT time, not per second of the compressed
 * demonstration clock — they sit next to `velocity` in the telemetry, which is
 * the vehicle's real speed, so they have to be on the same clock. Dividing by
 * the demonstration clock overstated them by the compression factor: it read
 * 5,333 m/s of climb rate and 21 g through max-Q.
 *
 * It also fixes a worse artefact. Each segment is independently smoothstepped,
 * and smoothstep's derivative is zero at both ends, so differentiating against
 * the demonstration clock drove every rate to zero at every keyframe — the
 * climb rate and g-force readouts collapsed more than twenty times during the
 * flight. Dividing two quantities that share that easing cancels it exactly:
 * both differences carry the same smoothstep factor, so the ratio is the
 * segment's true slope regardless of where in the segment it is sampled.
 */
export function sampleProfile(t: number): ProfileSample {
  const h = 0.05;
  const now = raw(t);
  const before = raw(t - h);
  const after = raw(t + h);

  const dFlight = after.flightTime - before.flightTime;
  const perFlightSecond = (delta: number) => (dFlight > 1e-6 ? delta / dFlight : 0);

  return {
    ...now,
    verticalSpeed: perFlightSecond(after.altitude - before.altitude),
    acceleration: perFlightSecond(after.velocity - before.velocity),
  };
}

/** Keyframes crossed in `(from, to]`, for firing each event exactly once. */
export function keyframesBetween(from: number, to: number): Keyframe[] {
  return PROFILE.filter((k) => k.t > from && k.t <= to);
}

/** Total profile duration. Must equal the 120 s demonstration budget. */
export const PROFILE_DURATION = PROFILE[PROFILE.length - 1]!.t;

if (PROFILE_DURATION !== 120) {
  // A profile edit that breaks the acceptance test should fail loudly at load
  // rather than silently producing a 02:07 demonstration run (spec §71).
  throw new Error(`Flight profile must end at exactly 120 s; ends at ${PROFILE_DURATION}`);
}

/* --------------------------------------------------- historical date mapping */

/** Historical mission span: launch to Mars orbit insertion. */
const LAUNCH_DATE = Date.UTC(2013, 10, 5); // 5 November 2013
const MOI_DATE = Date.UTC(2014, 8, 24); // 24 September 2014

/**
 * The historical date the current point in the compressed demonstration
 * corresponds to. Shown beside the simulation clock so the two are never
 * conflated (spec §72).
 */
export function historicalDate(t: number): string {
  // Everything before orbit injection happened on launch day.
  const k = t <= 47 ? 0 : Math.min(1, (t - 47) / (120 - 47));
  const ms = LAUNCH_DATE + (MOI_DATE - LAUNCH_DATE) * k;
  return new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
