/**
 * Physically-driven launch simulation.
 *
 * Everything the visuals, audio, camera and telemetry show is derived from this
 * integrator. No baked animation curves, no random telemetry.
 *
 * Units: SI (metres, seconds, kilograms, newtons). World units = metres.
 */

export type MissionPhase =
  | "STANDBY"
  | "PRESTART"
  | "STARTUP"
  | "IGNITION"
  | "LIFTOFF"
  | "ASCENT"
  | "MAXQ"
  | "STAGING"
  | "SECOND_STAGE"
  | "SPACE";

export interface EngineState {
  /** 0..1 spool of the turbopump */
  spool: number;
  /** chamber pressure, bar */
  chamber: number;
  /** gimbal angle, radians */
  gimbal: number;
  healthy: boolean;
}

export interface MissionEvent {
  t: number;
  label: string;
  kind: "info" | "go" | "warn";
}

const R_EARTH = 6_371_000;
const MU = 3.986004418e14;
const G0 = 9.80665;

/** Vehicle definition — a super-heavy two-stage LOX/CH4 launcher. */
export const VEHICLE = {
  name: "ARES IX",
  height: 118, // m
  coreRadius: 4.5, // m
  stage1: {
    engines: 21,
    thrustSeaLevel: 2.35e6, // N per engine
    thrustVacuum: 2.55e6,
    ispSeaLevel: 327,
    ispVacuum: 348,
    dryMass: 180_000,
    propMass: 2_650_000,
  },
  stage2: {
    engines: 6,
    thrustVacuum: 2.2e6,
    ispVacuum: 371,
    dryMass: 95_000,
    propMass: 980_000,
  },
  payload: 120_000,
  dragArea: Math.PI * 4.5 * 4.5,
} as const;

const STAGE1_TOTAL = VEHICLE.stage1.dryMass + VEHICLE.stage1.propMass;
const STAGE2_TOTAL = VEHICLE.stage2.dryMass + VEHICLE.stage2.propMass;

export interface SimSnapshot {
  /** mission elapsed time, negative during countdown */
  t: number;
  phase: MissionPhase;
  holdDown: boolean;
  altitude: number;
  downrange: number;
  velocity: number;
  verticalSpeed: number;
  machNumber: number;
  acceleration: number;
  gForce: number;
  dynamicPressure: number;
  ambientPressure: number;
  airDensity: number;
  throttle: number;
  /** 0..1 aggregated plume intensity used by VFX */
  plume: number;
  /** plume expansion factor: 0 sea level, 1 vacuum */
  plumeExpansion: number;
  thrust: number;
  mass: number;
  stage: 1 | 2;
  prop1: number;
  prop2: number;
  pitch: number; // radians from horizon (pi/2 = straight up)
  engines: EngineState[];
  delugeFlow: number; // 0..1
  padSmoke: number; // 0..1 amount of ground cloud
  shake: number; // 0..1 structural vibration amplitude
  apoapsis: number;
  events: MissionEvent[];
  ignitionFlash: number;
  running: boolean;
}

const COUNTDOWN_FROM = -22;

function atmosphere(h: number) {
  // Layered exponential fit, good enough to drive q, plume and audio.
  const hk = Math.max(0, h);
  const rho = 1.225 * Math.exp(-hk / 8500) * (hk > 90_000 ? 0 : 1);
  const p = 101_325 * Math.exp(-hk / 7900) * (hk > 100_000 ? 0 : 1);
  const T = Math.max(180, 288.15 - 0.0065 * Math.min(hk, 11_000) + (hk > 20_000 ? 0.0015 * (hk - 20_000) : 0));
  const a = Math.sqrt(1.4 * 287.05 * T);
  return { rho, p, a };
}

export class LaunchSimulation {
  s: SimSnapshot;
  private accum = 0;
  private firedEvents = new Set<string>();
  private vx = 0;
  private vy = 0;

  constructor() {
    this.s = this.initial();
  }

  private initial(): SimSnapshot {
    const engines: EngineState[] = Array.from({ length: VEHICLE.stage1.engines }, () => ({
      spool: 0,
      chamber: 0,
      gimbal: 0,
      healthy: true,
    }));
    return {
      t: COUNTDOWN_FROM,
      phase: "STANDBY",
      holdDown: true,
      altitude: 0,
      downrange: 0,
      velocity: 0,
      verticalSpeed: 0,
      machNumber: 0,
      acceleration: 0,
      gForce: 1,
      dynamicPressure: 0,
      ambientPressure: 101_325,
      airDensity: 1.225,
      throttle: 0,
      plume: 0,
      plumeExpansion: 0,
      thrust: 0,
      mass: STAGE1_TOTAL + STAGE2_TOTAL + VEHICLE.payload,
      stage: 1,
      prop1: 1,
      prop2: 1,
      pitch: Math.PI / 2,
      engines,
      delugeFlow: 0,
      padSmoke: 0,
      shake: 0,
      apoapsis: 0,
      events: [],
      ignitionFlash: 0,
      running: false,
    };
  }

  reset() {
    this.accum = 0;
    this.vx = 0;
    this.vy = 0;
    this.firedEvents.clear();
    this.s = this.initial();
  }

  start() {
    this.s.running = true;
  }

  private event(key: string, label: string, kind: MissionEvent["kind"] = "info") {
    if (this.firedEvents.has(key)) return;
    this.firedEvents.add(key);
    this.s.events = [{ t: this.s.t, label, kind }, ...this.s.events].slice(0, 40);
  }

  /** Fixed-step integration for stability, driven from the render loop. */
  update(dtReal: number) {
    if (!this.s.running) return;
    const step = 1 / 120;
    this.accum += Math.min(dtReal, 0.25);
    let guard = 0;
    while (this.accum >= step && guard++ < 60) {
      this.integrate(step);
      this.accum -= step;
    }
  }

  private integrate(dt: number) {
    const s = this.s;
    s.t += dt;
    const t = s.t;

    // ---- sequencing -------------------------------------------------------
    if (t < -12) {
      s.phase = "STANDBY";
    } else if (t < -6.5) {
      s.phase = "PRESTART";
      this.event("prestart", "TERMINAL COUNT AUTOSEQUENCE START", "go");
    } else if (t < -2.9) {
      s.phase = "STARTUP";
      this.event("startup", "TURBOPUMP SPINUP / CHILLDOWN COMPLETE", "go");
    } else if (t < 0) {
      s.phase = "IGNITION";
      this.event("ignition", "ENGINE START SEQUENCE — 21 ENGINES", "warn");
    }

    // deluge starts just before ignition
    const delugeTarget = t > -6 && s.altitude < 900 ? 1 : 0;
    s.delugeFlow += (delugeTarget - s.delugeFlow) * Math.min(1, dt * (delugeTarget > s.delugeFlow ? 1.6 : 0.5));
    if (t > -6) this.event("deluge", "WATER DELUGE / SOUND SUPPRESSION ACTIVE", "go");

    // ---- engine spool & chamber pressure ----------------------------------
    // staggered start, three groups
    const nEng = s.engines.length;
    for (let i = 0; i < nEng; i++) {
      const e = s.engines[i]!;
      const group = i % 3;
      const startT = -2.9 + group * 0.45;
      const spoolTarget = s.stage === 1 ? (t >= startT ? 1 : 0) : 0;
      const rate = 1 / 1.15;
      e.spool += Math.sign(spoolTarget - e.spool) * Math.min(Math.abs(spoolTarget - e.spool), dt * rate);
      const targetChamber = e.spool * 300 * (s.throttle > 0 ? s.throttle : e.spool);
      e.chamber += (targetChamber - e.chamber) * Math.min(1, dt * 5);
      // gimbal follows guidance with a small limit-cycle
      const cmd = (Math.PI / 2 - s.pitch) * 0.25 + Math.sin(t * 2.3 + i) * 0.004;
      e.gimbal += (cmd - e.gimbal) * Math.min(1, dt * 4);
    }
    const avgSpool = s.engines.reduce((a, e) => a + e.spool, 0) / nEng;

    // ---- throttle ---------------------------------------------------------
    let throttleCmd = 0;
    if (s.stage === 1) {
      if (t >= -2.9) throttleCmd = avgSpool;
      // throttle bucket through max-q
      if (s.dynamicPressure > 26_000) throttleCmd *= 0.72;
      if (s.prop1 <= 0.0005) throttleCmd = 0;
    } else {
      throttleCmd = s.prop2 > 0.0005 ? 1 : 0;
    }
    s.throttle += (throttleCmd - s.throttle) * Math.min(1, dt * 6);

    // ---- atmosphere -------------------------------------------------------
    const atm = atmosphere(s.altitude);
    s.airDensity = atm.rho;
    s.ambientPressure = atm.p;
    const pRatio = atm.p / 101_325;

    // ---- mass -------------------------------------------------------------
    const st1 = VEHICLE.stage1;
    const st2 = VEHICLE.stage2;
    const stage2Wet = st2.dryMass + st2.propMass * s.prop2;
    const massStage1 = st1.dryMass + st1.propMass * s.prop1;
    s.mass = (s.stage === 1 ? massStage1 : 0) + stage2Wet + VEHICLE.payload;

    // ---- thrust -----------------------------------------------------------
    let thrust = 0;
    let isp = 1;
    if (s.stage === 1) {
      const perEngine = st1.thrustVacuum - (st1.thrustVacuum - st1.thrustSeaLevel) * pRatio;
      const active = s.engines.filter((e) => e.healthy).length;
      thrust = perEngine * active * s.throttle;
      isp = st1.ispVacuum - (st1.ispVacuum - st1.ispSeaLevel) * pRatio;
    } else {
      thrust = st2.thrustVacuum * st2.engines * s.throttle;
      isp = st2.ispVacuum;
    }
    s.thrust = thrust;

    // ---- propellant -------------------------------------------------------
    if (thrust > 0) {
      const mdot = thrust / (isp * G0);
      if (s.stage === 1) s.prop1 = Math.max(0, s.prop1 - (mdot * dt) / st1.propMass);
      else s.prop2 = Math.max(0, s.prop2 - (mdot * dt) / st2.propMass);
    }

    // ---- hold-down release ------------------------------------------------
    const weight = s.mass * G0;
    if (s.holdDown) {
      if (thrust > weight * 1.06 && t >= 0) {
        s.holdDown = false;
        s.phase = "LIFTOFF";
        this.event("liftoff", "HOLD-DOWN RELEASE — VEHICLE HAS CLEARED THE MOUNT", "go");
      } else {
        // clamped: no motion, but structure loads up
        s.acceleration = 0;
        s.velocity = 0;
        s.verticalSpeed = 0;
      }
    }

    // ---- guidance (pitch program) ----------------------------------------
    if (!s.holdDown) {
      const h = s.altitude;
      let pitchDeg = 90;
      if (h > 900) {
        const k = Math.min(1, Math.pow((h - 900) / 78_000, 0.72));
        pitchDeg = 90 - 78 * k;
      }
      s.pitch = (pitchDeg * Math.PI) / 180;
    }

    // ---- dynamics ---------------------------------------------------------
    if (!s.holdDown) {
      const r = R_EARTH + s.altitude;
      const g = MU / (r * r);
      const speed = Math.hypot(this.vx, this.vy);
      const q = 0.5 * atm.rho * speed * speed;
      s.dynamicPressure = q;
      const cd = 0.28 + 0.32 * Math.exp(-Math.pow((speed / atm.a - 1.05) / 0.45, 2));
      const drag = q * cd * VEHICLE.dragArea;
      const dirx = speed > 1 ? this.vx / speed : Math.cos(s.pitch);
      const diry = speed > 1 ? this.vy / speed : Math.sin(s.pitch);

      const ax = (thrust * Math.cos(s.pitch) - drag * dirx) / s.mass;
      const ay = (thrust * Math.sin(s.pitch) - drag * diry) / s.mass - g;

      this.vx += ax * dt;
      this.vy += ay * dt;
      s.downrange += this.vx * dt;
      s.altitude = Math.max(0, s.altitude + this.vy * dt);
      s.velocity = Math.hypot(this.vx, this.vy);
      s.verticalSpeed = this.vy;
      s.acceleration = Math.hypot(ax, ay + g);
      s.gForce = s.acceleration / G0;
      s.machNumber = atm.a > 0 ? s.velocity / atm.a : 0;

      // crude apoapsis from vis-viva of current state
      const vh = Math.abs(this.vx);
      const energy = 0.5 * s.velocity * s.velocity - MU / r;
      const hMom = vh * r;
      if (energy < 0) {
        const a = -MU / (2 * energy);
        const ecc = Math.sqrt(Math.max(0, 1 + (2 * energy * hMom * hMom) / (MU * MU)));
        s.apoapsis = a * (1 + ecc) - R_EARTH;
      } else {
        s.apoapsis = Infinity;
      }
    } else {
      s.dynamicPressure = 0;
      s.gForce = 1;
    }

    // ---- phases / events --------------------------------------------------
    if (!s.holdDown && s.altitude > 60) {
      if (s.altitude > 300 && s.phase === "LIFTOFF") {
        s.phase = "ASCENT";
        this.event("towerclear", "TOWER CLEAR — PITCH PROGRAM NOMINAL", "go");
      }
      if (s.dynamicPressure > 26_000) {
        s.phase = "MAXQ";
        this.event("maxq", "MAX DYNAMIC PRESSURE — THROTTLE BUCKET", "warn");
      } else if (s.phase === "MAXQ") {
        s.phase = "ASCENT";
        this.event("maxqpass", "THROUGH MAX-Q — THROTTLE UP", "go");
      }
      if (s.stage === 1 && s.prop1 <= 0.0006) {
        this.event("meco", "MECO — MAIN ENGINE CUTOFF", "warn");
        if (s.throttle < 0.05) {
          s.stage = 2;
          s.phase = "STAGING";
          this.event("sep", "STAGE SEPARATION CONFIRMED / SES-1", "go");
        }
      }
      if (s.stage === 2 && s.altitude > 100_000) {
        s.phase = "SPACE";
        this.event("space", "VEHICLE IS IN SPACE — FAIRING VENT NOMINAL", "go");
      } else if (s.stage === 2 && s.phase === "STAGING" && s.altitude > 0) {
        s.phase = "SECOND_STAGE";
      }
    }

    // ---- derived VFX / audio drivers -------------------------------------
    const plumeTarget = s.throttle * (s.stage === 1 ? 1 : 0.62);
    s.plume += (plumeTarget - s.plume) * Math.min(1, dt * 8);
    s.plumeExpansion = 1 - Math.min(1, pRatio * 1.15);
    s.ignitionFlash = Math.max(0, s.ignitionFlash - dt * 2.2);
    if (t > -2.9 && t < -2.75) s.ignitionFlash = 1;

    const groundProximity = Math.exp(-s.altitude / 420);
    const smokeTarget = Math.max(s.plume * groundProximity, s.delugeFlow * 0.55 * groundProximity);
    s.padSmoke += (smokeTarget - s.padSmoke) * Math.min(1, dt * (smokeTarget > s.padSmoke ? 2.2 : 0.12));

    const aeroShake = Math.min(1, s.dynamicPressure / 32_000) * 0.7;
    s.shake = Math.min(1, s.plume * (0.55 + 0.45 * groundProximity) + aeroShake) * (s.holdDown ? 0.45 : 1);
  }
}

export const formatMET = (t: number) => {
  const sign = t < 0 ? "-" : "+";
  const a = Math.abs(t);
  const h = Math.floor(a / 3600);
  const m = Math.floor((a % 3600) / 60);
  const sec = Math.floor(a % 60);
  const ms = Math.floor((a % 1) * 10);
  return `T${sign}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${ms}`;
};
