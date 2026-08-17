/**
 * SimulationEngine — Mangalyaan mission simulation.
 *
 * ARCHITECTURE (spec §24)
 * -----------------------
 * This module owns state only. It imports no React and no Three.js and knows
 * nothing about how it is drawn. The renderer and HUD read the snapshot; they
 * never compute mission quantities themselves.
 *
 * HOW THE FLIGHT WORKS
 * --------------------
 * The vehicle follows the controlled trajectory in profile.ts rather than a
 * free numerical integration. That guarantees the mission always works and
 * always finishes at exactly 120.000 s — which a free integration cannot.
 * Telemetry is derived from that profile and is smooth and self-consistent.
 *
 * Separated hardware is the exception: it gets genuine (if simple) ballistic
 * physics, because tumbling debris on real trajectories is cheap to compute
 * and is what sells the staging visually.
 *
 * WHAT IS STILL FULLY UNDER THE COMMANDER'S CONTROL
 * -------------------------------------------------
 * Every gate. The mission sits in ASSEMBLY forever if nobody acts, and the
 * clock does not move while parked at a gate.
 */

import {
  MissionClock,
  PHASES,
  phaseSpec,
  transition,
  type MissionCommand,
  type MissionState,
} from "./missionState";
import { atmosphere, dynamicPressure } from "./models/atmosphere";
import { G0, orbitalElements, twr, type OrbitalElements } from "./models/orbit";
import { integrateBody, separate, updateRanges, type DetachedBody, type SeparationSpec } from "./models/bodies";
import { historicalDate, keyframesBetween, sampleProfile, type Keyframe } from "./profile";
import { PS1, PS2, PS3, PSOM_XL, PSLV_XL } from "./vehicle/pslv";
import { WeatherModel, type WeatherState } from "./weather";
import { AIR_LIT, COMPONENTS, GROUND_LIT, VehicleStack, type StrapOnId } from "./vehicle/stack";

/** Flat mass lookup, built once. */
const COMPONENT_MASS: Record<string, { dry: number; prop: number }> = Object.fromEntries(
  COMPONENTS.map((c) => [c.id, { dry: c.dryMass, prop: c.propMass }]),
);

/** Terminal count length. Exactly ten seconds, per spec §15. */
export const COUNTDOWN_SECONDS = 10;

/** Demonstration-clock time at which ignition occurs. */
const IGNITION_T = 10;

/** States during which the profile clock runs. */
const IN_FLIGHT: MissionState[] = [
  "COUNTDOWN",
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

/* ------------------------------------------------------------------- types */

export interface MotorState {
  id: string;
  label: string;
  burning: boolean;
  /** Start transient / throttle level, 0..1. */
  ignition: number;
  /** Chamber pressure, bar. */
  chamber: number;
  /** Remaining propellant fraction, 0..1. */
  propellant: number;
  /** Gimbal deflection, radians. */
  gimbal: number;
  /** Current thrust, N. */
  thrust: number;
  healthy: boolean;
  separated: boolean;
}

export interface MissionEvent {
  /** Demonstration-clock time, s. */
  t: number;
  label: string;
  kind: "info" | "go" | "warn" | "bad";
}

export interface Telemetry {
  /** Vehicle flight time, s since ignition. */
  flightTime: number;
  /** Demonstration clock, 0..120 s. */
  missionTime: number;
  /** Historical date this point corresponds to. */
  historicalDate: string;
  altitude: number;
  downrange: number;
  velocity: number;
  verticalSpeed: number;
  acceleration: number;
  gForce: number;
  mach: number;
  dynamicPressure: number;
  ambientPressure: number;
  airDensity: number;
  mass: number;
  thrust: number;
  twr: number;
  throttle: number;
  pitch: number;
  yaw: number;
  roll: number;
  orbit: OrbitalElements;
  /** Earth-to-Mars journey completion, 0..1. */
  marsProgress: number;
  /** Distance remaining to Mars, m. */
  distanceToMars: number;
  propellant: { ps1: number; ps2: number; ps3: number; ps4: number; strapOns: number };
}

export interface SimSnapshot {
  state: MissionState;
  countdown: number;
  holdDown: boolean;
  activeStage: 1 | 2 | 3 | 4;
  telemetry: Telemetry;
  motors: MotorState[];
  bodies: DetachedBody[];
  /**
   * Launch weather. Owned here rather than by the HUD so the 3D scene sees the
   * same numbers: the panel used to report a cloud cover percentage, and gate
   * the launch on it, while the sky showed a fixed deck and the smoke drifted
   * on a hard-coded wind.
   */
  weather: WeatherState;
  events: MissionEvent[];
  plume: number;
  plumeExpansion: number;
  delugeFlow: number;
  padSmoke: number;
  shake: number;
  ignitionFlash: number;
  awaitingCommander: boolean;
  paused: boolean;
  timeRate: number;
  abortReason: string | null;
  /** Total Earth-to-Mars distance used for the progress readout, m. */
  missionSuccess: boolean;
}

/** Approximate Earth-Mars distance at MOM arrival, for the progress readout. */
const EARTH_MARS_DISTANCE = 2.25e11;

/* ------------------------------------------------------------------ engine */

export class SimulationEngine {
  readonly stack = new VehicleStack();
  readonly clock = new MissionClock();
  readonly weather = new WeatherModel();

  state: MissionState = "ASSEMBLY";

  private motors = new Map<string, MotorState>();
  private bodies: DetachedBody[] = [];
  private events: MissionEvent[] = [];
  private firedEvents = new Set<string>();
  private clearedGates = new Set<string>();
  private abortReason: string | null = null;

  /** Live sample of the controlled trajectory. */
  private sample = sampleProfile(0);

  /**
   * Cached snapshot, rebuilt at most once per simulation step.
   *
   * `snapshot()` allocates a telemetry object, copies the motor list and
   * formats a calendar date. Nearly every component in the 3D scene calls it
   * from its own frame loop — and several of them are instanced a dozen times
   * over (one per detached body, one per selection proxy) — so this was running
   * forty-odd times a frame, `toLocaleDateString` and all. Everything within a
   * frame wants the same answer anyway.
   */
  private cachedSnapshot: SimSnapshot | null = null;

  private plume = 0;
  private padSmoke = 0;
  private delugeFlow = 0;
  private shake = 0;
  private ignitionFlash = 0;
  private plumeExpansion = 0;
  private holdDown = true;

  private listeners = new Set<() => void>();

  constructor() {
    this.buildMotors();
  }

  /* ------------------------------------------------------------ lifecycle */

  private buildMotors() {
    this.motors.clear();
    const add = (id: string, label: string) =>
      this.motors.set(id, {
        id,
        label,
        burning: false,
        ignition: 0,
        chamber: 0,
        propellant: 1,
        gimbal: 0,
        thrust: 0,
        healthy: true,
        separated: false,
      });
    add("PS1", "PS1 CORE MOTOR");
    for (let i = 0; i < 6; i++) add(`SOM${i + 1}`, `STRAP-ON ${i + 1}`);
    add("PS2", "PS2 VIKAS");
    add("PS3", "PS3 MOTOR");
    add("PS4", "PS4 TWIN");
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    this.cachedSnapshot = null;
    this.listeners.forEach((l) => l());
  }

  reset() {
    this.state = "ASSEMBLY";
    this.clock.reset();
    this.stack.reset();
    this.buildMotors();
    this.bodies = [];
    this.events = [];
    this.firedEvents.clear();
    this.clearedGates.clear();
    this.abortReason = null;
    this.sample = sampleProfile(0);
    this.plume = this.padSmoke = this.delugeFlow = this.shake = this.ignitionFlash = 0;
    this.plumeExpansion = 0;
    this.holdDown = true;
    this.notify();
  }

  /* -------------------------------------------------------------- commands */

  /** The only way the mission advances through a gate. */
  command(cmd: MissionCommand): boolean {
    if (cmd === "RESET") {
      this.reset();
      return true;
    }
    const next = transition(this.state, cmd);
    if (!next) return false;

    if (cmd === "ABORT") {
      this.abort("COMMANDER ABORT");
      return true;
    }

    // Clearing a gate lets the profile resume from exactly the gate's time.
    if (this.state === "TRANS_MARS_READY") this.clearedGates.add("TRANS_MARS_READY");
    if (this.state === "MARS_ORBIT_INSERTION_READY") this.clearedGates.add("MARS_ORBIT_INSERTION_READY");

    this.state = next;

    if (cmd === "START_COUNTDOWN") this.event("count", "TERMINAL COUNT STARTED — T-10", "go");
    if (cmd === "AUTHORIZE_LAUNCH") this.event("auth", "LAUNCH AUTHORIZED BY MISSION COMMANDER", "go");
    if (cmd === "EXECUTE_TMI") this.event("tmi", "TRANS-MARS INJECTION COMMANDED", "go");
    if (cmd === "EXECUTE_MOI") this.event("moi", "MARS ORBIT INSERTION COMMANDED", "go");

    this.notify();
    return true;
  }

  /** Stops the count and safes the vehicle. Engines never light. */
  abort(reason: string) {
    this.state = "ABORTED";
    this.abortReason = reason;
    this.clock.elapsed = 0;
    this.holdDown = true;
    for (const m of this.motors.values()) {
      m.burning = false;
      m.ignition = 0;
      m.chamber = 0;
      m.thrust = 0;
    }
    this.plume = 0;
    this.sample = sampleProfile(0);
    this.event(`abort-${this.events.length}`, `LAUNCH ABORTED — ${reason}`, "bad");
    this.notify();
  }

  setPaused(p: boolean) {
    this.clock.paused = p;
    this.notify();
  }

  setTimeRate(r: number) {
    this.clock.rate = r;
    this.notify();
  }

  /* ---------------------------------------------------------------- events */

  private event(key: string, label: string, kind: MissionEvent["kind"] = "info") {
    if (this.firedEvents.has(key)) return;
    this.firedEvents.add(key);
    this.events = [{ t: this.clock.elapsed, label, kind }, ...this.events].slice(0, 60);
  }

  /* ----------------------------------------------------------------- update */

  update(dtReal: number) {
    const gated = phaseSpec(this.state)?.awaitsCommander ?? false;
    this.clock.setGated(gated);

    // Weather runs on real time — it evolves while the commander deliberates at
    // a gate, and it is not part of the 120 s budget. It was previously stepped
    // by the HUD's 15 Hz poll with a hard-coded dt, so it drifted at whatever
    // rate that loop happened to run at.
    this.weather.update(Math.min(dtReal, 0.1));

    if (gated || this.clock.paused || !IN_FLIGHT.includes(this.state)) {
      this.stepEffects(Math.min(dtReal, 0.1));
      this.notify();
      return;
    }

    const previousFlight = this.sample.flightTime;
    const previous = this.clock.elapsed;
    this.clock.advance(dtReal);
    const now = this.clock.elapsed;

    // Fire everything the clock crossed this frame.
    for (const k of keyframesBetween(previous, now)) {
      if (k.gate && !this.clearedGates.has(k.gate)) {
        // Park precisely on the gate so the remaining budget is exact.
        this.clock.elapsed = k.t;
        this.state = k.gate;
        this.applyKeyframe(k, false);
        this.stepEffects(dtReal);
        this.notify();
        return;
      }
      this.applyKeyframe(k, true);
    }

    this.sample = sampleProfile(this.clock.elapsed);
    this.holdDown = this.clock.elapsed < IGNITION_T + 1.4;
    // Separated hardware is integrated on the vehicle's own flight clock, so it
    // and the stack share one notion of elapsed time.
    this.stepBodies(this.sample.flightTime - previousFlight);
    this.stepMotors();
    this.stepEffects(Math.min(dtReal, 0.1));
    this.notify();
  }

  /** Applies a crossed keyframe: state change, event log, separations. */
  private applyKeyframe(k: Keyframe, advanceState: boolean) {
    if (k.event) this.event(`kf-${k.t}`, k.event, k.eventKind ?? "info");
    if (advanceState && k.state) this.state = k.state;
    if (k.separate) {
      for (const id of k.separate) this.separateHardware(id);
    }
    if (k.t >= IGNITION_T && !this.firedEvents.has("ign-fired")) {
      this.firedEvents.add("ign-fired");
      this.ignitionFlash = 1;
    }
  }

  /* ----------------------------------------------------------- separations */

  private separateHardware(id: string) {
    if (id === "SHIELD") {
      for (let i = 0; i < 2; i++) {
        this.pushBody({
          id: `SHIELD${i + 1}`,
          label: `HEAT SHIELD HALF ${i === 0 ? "A" : "B"}`,
          kind: "FAIRING",
          mass: 550,
          dragArea: 4.2,
          lateralImpulse: 8.5,
          axialImpulse: -1.5,
          tumbleRate: 1.4,
          bearing: i === 0 ? 0 : Math.PI,
        });
      }
      this.stack.detach("SHIELD");
      return;
    }

    const motor = this.motors.get(id);
    if (!motor || motor.separated) return;
    motor.separated = true;
    motor.burning = false;
    motor.ignition = 0;
    motor.thrust = 0;

    if (id.startsWith("SOM")) {
      const index = Number(id.slice(3)) - 1;
      this.pushBody({
        id,
        label: `PSOM-XL ${index + 1}`,
        kind: "STRAP_ON",
        mass: PSOM_XL.dryMass.value,
        dragArea: Math.PI * (PSOM_XL.diameter / 2) ** 2,
        lateralImpulse: 11,
        axialImpulse: -4,
        tumbleRate: 1.1,
        bearing: (index / 6) * Math.PI * 2,
      });
      return;
    }

    const stageMass =
      id === "PS1" ? PS1.dryMass.value : id === "PS2" ? PS2.dryMass.value : PS3.dryMass.value;
    this.pushBody({
      id,
      label: `${id} STAGE`,
      kind: "STAGE",
      mass: stageMass,
      dragArea: PSLV_XL.dragArea,
      lateralImpulse: 1.5,
      axialImpulse: -7,
      tumbleRate: 0.4,
      bearing: 0,
    });
  }

  private pushBody(spec: SeparationSpec) {
    const s = this.sample;
    /*
     * Split the vehicle's speed into components that actually add back up to
     * it. This used to take the horizontal component as cos(pitch) * velocity
     * and the vertical as verticalSpeed — two unrelated quantities — so the
     * body was born with the wrong speed entirely: 1052 m/s against a vehicle
     * doing 1781 m/s at strap-on separation. Every piece of separated hardware
     * was launched 730 m/s slower than the stack it left and shot backwards out
     * of frame, which is why no camera framing could hold it.
     *
     * The same decomposition is used for the orbital elements readout.
     */
    const vv = Math.max(-s.velocity, Math.min(s.velocity, s.verticalSpeed));
    const vh = Math.sqrt(Math.max(0, s.velocity * s.velocity - vv * vv));
    this.bodies.push(
      separate(
        spec,
        { x: s.downrange, y: s.altitude, vx: vh, vy: vv, pitch: s.pitch },
        this.clock.elapsed,
      ),
    );
  }

  /**
   * Detached hardware gets real ballistic physics — it is cheap, and tumbling
   * debris following its own trajectory is what makes staging read correctly.
   */
  /**
   * @param dtFlight seconds of the vehicle's flight time elapsed this step.
   *
   * Debris has to advance on the same clock as the vehicle. This used to run at
   * a fixed 8x real time while the vehicle's own flight clock ran at anything
   * from 0.8x to 9.8x depending on where the profile was between keyframes —
   * and smoothstep easing drives that rate towards zero AT every keyframe,
   * which is exactly when separations fire. So each piece integrated well over a
   * second of trajectory while the stack barely moved, and shot backwards out
   * of frame at an apparent 700 m/s. Sharing the clock leaves only the real
   * relative motion: the separation impulse, plus the stack accelerating away
   * under thrust.
   */
  private stepBodies(dtFlight: number) {
    if (this.bodies.length === 0 || dtFlight <= 0) return;
    // A long frame (tab restored, breakpoint) must not take one enormous Euler
    // step; cap it rather than integrating a minute of trajectory at once.
    const dt = Math.min(dtFlight, 2);
    for (const b of this.bodies) integrateBody(b, dt);
    updateRanges(this.bodies, this.sample.downrange, this.sample.altitude);
  }

  /* ---------------------------------------------------------------- motors */

  /** Motor state follows the profile: which stage is live and how hard. */
  private stepMotors() {
    const t = this.clock.elapsed;
    const lit = (id: string, on: boolean, level = 1) => {
      const m = this.motors.get(id);
      if (!m || m.separated || !this.stack.has(id === "SHIELD" ? "SHIELD" : id)) return;
      m.burning = on;
      const target = on ? level : 0;
      m.ignition += (target - m.ignition) * 0.18;
      m.chamber = m.ignition * (id === "PS2" || id === "PS4" ? 580 : 450);
      m.thrust = m.ignition * this.nominalThrust(id);
      if (on && m.propellant > 0) {
        // Burn down over the stage's active window so the gauges track the
        // staging events the student can see.
        m.propellant = Math.max(0, m.propellant - 0.006);
      }
      if (id === "PS2" || id === "PS4") {
        m.gimbal = Math.sin(t * 1.7) * 0.02 * m.ignition;
      }
    };

    const ignited = t >= IGNITION_T;
    lit("PS1", ignited && t < 30);
    for (const id of GROUND_LIT) lit(id, ignited && t < 24);
    for (const id of AIR_LIT) lit(id, t >= 21 && t < 27);
    lit("PS2", t >= 30 && t < 39);
    lit("PS3", t >= 39 && t < 43);
    lit("PS4", (t >= 43 && t < 47) || (t >= 55 && t < 66) || (t >= 115 && t < 120));
  }

  private nominalThrust(id: string) {
    if (id === "PS1") return PS1.thrust.value;
    if (id.startsWith("SOM")) return PSOM_XL.thrust.value;
    if (id === "PS2") return PS2.thrustVacuum.value;
    if (id === "PS3") return PS3.thrust.value;
    return 14_800;
  }

  /* ------------------------------------------------------------ VFX drivers */

  private stepEffects(dt: number) {
    const s = this.sample;
    let burning = 0;
    for (const m of this.motors.values()) if (!m.separated) burning = Math.max(burning, m.ignition);

    this.plume += (burning - this.plume) * Math.min(1, dt * 8);
    this.plumeExpansion = 1 - Math.min(1, (atmosphere(s.altitude).p / 101_325) * 1.15);
    this.ignitionFlash = Math.max(0, this.ignitionFlash - dt * 2.2);

    const groundProximity = Math.exp(-s.altitude / 420);
    const smokeTarget = Math.max(this.plume * groundProximity, this.delugeFlow * 0.55 * groundProximity);
    this.padSmoke +=
      (smokeTarget - this.padSmoke) * Math.min(1, dt * (smokeTarget > this.padSmoke ? 2.2 : 0.12));

    const q = dynamicPressure(atmosphere(s.altitude).rho, s.velocity);
    const aeroShake = Math.min(1, q / 32_000) * 0.7;
    this.shake =
      Math.min(1, this.plume * (0.55 + 0.45 * groundProximity) + aeroShake) * (this.holdDown ? 0.5 : 1);
  }

  /** Deluge runs from just before ignition until the vehicle is clear. */
  updateDeluge(dt: number) {
    const t = this.clock.elapsed;
    const counting = this.state === "COUNTDOWN" && t >= IGNITION_T - 6;
    const active = counting || (this.plume > 0.05 && this.sample.altitude < 900);
    const target = active ? 1 : 0;
    this.delugeFlow += (target - this.delugeFlow) * Math.min(1, dt * (target > this.delugeFlow ? 1.6 : 0.5));
    // Deluge flow is part of the snapshot, and this runs outside update().
    this.cachedSnapshot = null;
  }

  /* ---------------------------------------------------------------- masses */

  private currentMass() {
    let m = 0;
    for (const id of this.stack.attachedIds) {
      const motor = this.motors.get(id);
      if (motor?.separated) continue;
      const c = COMPONENT_MASS[id];
      if (!c) continue;
      m += c.dry + c.prop * this.stack.getLoading(id) * (motor ? motor.propellant : 1);
    }
    return Math.max(1, m);
  }

  private activeStageIndex(): 1 | 2 | 3 | 4 {
    if (!this.motors.get("PS1")?.separated) return 1;
    if (!this.motors.get("PS2")?.separated) return 2;
    if (!this.motors.get("PS3")?.separated) return 3;
    return 4;
  }

  /* -------------------------------------------------------------- snapshot */

  snapshot(): SimSnapshot {
    if (this.cachedSnapshot) return this.cachedSnapshot;

    const s = this.sample;
    const t = this.clock.elapsed;
    const atm = atmosphere(s.altitude);
    const mass = this.currentMass();

    let thrust = 0;
    for (const m of this.motors.values()) if (!m.separated) thrust += m.thrust;

    const strapOns = [...this.motors.values()].filter((m) => m.id.startsWith("SOM"));
    const strapOnAvg =
      strapOns.length > 0 ? strapOns.reduce((a, m) => a + m.propellant, 0) / strapOns.length : 0;

    const horizontal = Math.sqrt(Math.max(0, s.velocity ** 2 - s.verticalSpeed ** 2));

    this.cachedSnapshot = {
      state: this.state,
      countdown: Math.max(0, IGNITION_T - t),
      holdDown: this.holdDown,
      activeStage: this.activeStageIndex(),
      telemetry: {
        flightTime: s.flightTime,
        missionTime: t,
        historicalDate: historicalDate(t),
        altitude: s.altitude,
        downrange: s.downrange,
        velocity: s.velocity,
        verticalSpeed: s.verticalSpeed,
        acceleration: s.acceleration,
        gForce: Math.abs(s.acceleration) / G0 + (this.holdDown ? 1 : 0),
        mach: atm.a > 0 ? s.velocity / atm.a : 0,
        dynamicPressure: dynamicPressure(atm.rho, s.velocity),
        ambientPressure: atm.p,
        airDensity: atm.rho,
        mass,
        thrust,
        twr: twr(thrust, mass),
        throttle: this.plume,
        pitch: s.pitch,
        // The controlled trajectory is planar, so yaw and roll are reported as
        // the commanded zero rather than invented numbers.
        yaw: 0,
        roll: 0,
        orbit: orbitalElements(Math.min(s.altitude, 3e7), horizontal, s.verticalSpeed),
        marsProgress: s.marsProgress,
        distanceToMars: EARTH_MARS_DISTANCE * (1 - s.marsProgress),
        propellant: {
          ps1: this.motors.get("PS1")?.propellant ?? 0,
          ps2: this.motors.get("PS2")?.propellant ?? 0,
          ps3: this.motors.get("PS3")?.propellant ?? 0,
          ps4: this.motors.get("PS4")?.propellant ?? 0,
          strapOns: strapOnAvg,
        },
      },
      motors: [...this.motors.values()],
      bodies: this.bodies,
      weather: this.weather.state(),
      events: this.events,
      plume: this.plume,
      plumeExpansion: this.plumeExpansion,
      delugeFlow: this.delugeFlow,
      padSmoke: this.padSmoke,
      shake: this.shake,
      ignitionFlash: this.ignitionFlash,
      awaitingCommander: phaseSpec(this.state)?.awaitsCommander ?? false,
      paused: this.clock.paused,
      timeRate: this.clock.rate,
      abortReason: this.abortReason,
      missionSuccess: this.state === "MARS_ORBIT" || this.state === "MISSION_COMPLETE",
    };
    return this.cachedSnapshot;
  }
}

export { PHASES, GROUND_LIT, AIR_LIT };
export const isGate = (s: MissionState) => phaseSpec(s)?.awaitsCommander ?? false;
