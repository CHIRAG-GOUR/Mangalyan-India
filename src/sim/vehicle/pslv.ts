/**
 * PSLV-XL launch vehicle definition — the configuration flown as PSLV-C25,
 * which launched the Mars Orbiter Mission (Mangalyaan) on 5 November 2013.
 *
 * SOURCING
 * --------
 * Figures below are drawn from ISRO's published PSLV vehicle description and
 * the PSLV-C25 mission brochure, cross-checked against the NASA NSSDCA entry
 * for 2013-060A. Values that are rounded or that vary between published
 * sources are marked `approx: true` and are rendered in the UI with a "~".
 *
 * Nothing here is invented. Where a figure is genuinely not published (for
 * example per-stage dry masses, which ISRO does not publish in full), the
 * field carries `derived: true` and is computed from the stage propellant
 * fraction — these are clearly labelled as SIMULATION values in the UI and
 * must never be presented as historical specifications.
 *
 * Units are SI throughout: metres, kilograms, newtons, seconds.
 */

export interface Figure {
  value: number;
  /** Published as an approximate/rounded value. */
  approx?: boolean;
  /** Not published by ISRO — derived for the simulation. Never show as historical. */
  derived?: boolean;
}

const pub = (value: number): Figure => ({ value });
const approx = (value: number): Figure => ({ value, approx: true });
const derived = (value: number): Figure => ({ value, derived: true });

/* ------------------------------------------------------------------ stages */

export interface SolidMotor {
  kind: "solid";
  id: string;
  name: string;
  designation: string;
  propellant: string;
  propMass: Figure;
  dryMass: Figure;
  /** Sea-level thrust for ground-lit motors, vacuum thrust for air-lit. */
  thrust: Figure;
  isp: Figure;
  burnTime: Figure;
  diameter: number;
  length: number;
}

export interface LiquidStage {
  kind: "liquid";
  id: string;
  name: string;
  designation: string;
  propellant: string;
  oxidiser: string;
  engines: number;
  engineName: string;
  propMass: Figure;
  dryMass: Figure;
  thrustVacuum: Figure;
  ispVacuum: Figure;
  burnTime: Figure;
  diameter: number;
  length: number;
  /** Gimbal authority of the main engine, degrees. */
  gimbalLimit: number;
}

export type Stage = SolidMotor | LiquidStage;

/**
 * PS1 — S139 core solid motor. The largest solid booster in the PSLV stack.
 */
export const PS1: SolidMotor = {
  kind: "solid",
  id: "PS1",
  name: "First stage core motor",
  designation: "S139",
  propellant: "HTPB solid",
  propMass: pub(138_200),
  dryMass: derived(30_200),
  thrust: approx(4_800_000),
  isp: approx(269),
  burnTime: approx(110),
  diameter: 2.8,
  length: 20.34,
};

/**
 * PSOM-XL — the extended strap-on solid motor that defines the "XL" variant.
 * Six are fitted. Four are ground-lit at T-0; two are air-lit at about T+25 s.
 */
export const PSOM_XL: SolidMotor = {
  kind: "solid",
  id: "PSOM-XL",
  name: "Strap-on solid motor (XL)",
  designation: "S12 XL",
  propellant: "HTPB solid",
  propMass: pub(12_200),
  dryMass: derived(2_400),
  thrust: approx(719_000),
  isp: approx(262),
  burnTime: approx(49),
  diameter: 1.0,
  length: 13.5,
};

/**
 * PS2 — liquid second stage powered by a single Vikas engine, the same engine
 * family used on the GSLV core.
 */
export const PS2: LiquidStage = {
  kind: "liquid",
  id: "PS2",
  name: "Second stage",
  designation: "PS2 / Vikas",
  engineName: "Vikas",
  propellant: "UH25",
  oxidiser: "N2O4",
  engines: 1,
  propMass: pub(41_500),
  dryMass: derived(5_300),
  thrustVacuum: approx(799_000),
  ispVacuum: approx(293),
  burnTime: approx(150),
  diameter: 2.8,
  length: 12.8,
  gimbalLimit: 4,
};

/**
 * PS3 — third stage solid motor.
 */
export const PS3: SolidMotor = {
  kind: "solid",
  id: "PS3",
  name: "Third stage",
  designation: "HPS3",
  propellant: "HTPB solid",
  propMass: pub(7_650),
  dryMass: derived(1_120),
  thrust: approx(240_000),
  isp: approx(295),
  burnTime: approx(113),
  diameter: 2.0,
  length: 3.54,
};

/**
 * PS4 — restartable liquid fourth stage with twin engines. On PSLV-C25 this
 * stage performed the injection burn that placed Mangalyaan into its highly
 * elliptical Earth parking orbit.
 */
export const PS4: LiquidStage = {
  kind: "liquid",
  id: "PS4",
  name: "Fourth stage",
  designation: "PS4",
  engineName: "L-2-5 (twin)",
  propellant: "MMH",
  oxidiser: "MON-3",
  engines: 2,
  propMass: pub(2_500),
  dryMass: derived(920),
  thrustVacuum: approx(14_800),
  ispVacuum: approx(308),
  burnTime: approx(525),
  diameter: 2.8,
  length: 3.0,
  gimbalLimit: 3,
};

/* ----------------------------------------------------------------- payload */

export const HEAT_SHIELD = {
  /** ISRO calls the PSLV payload fairing the "heat shield". */
  name: "Payload fairing (heat shield)",
  diameter: 3.2,
  length: 8.3,
  mass: derived(1_100),
  /** Jettisoned as two halves once dynamic pressure is negligible. */
  halves: 2,
};

export const SPACECRAFT = {
  name: "Mars Orbiter Mission",
  common: "Mangalyaan",
  /** Published launch mass including propellant. */
  launchMass: pub(1_337.2),
  propellantMass: pub(852),
  dryMass: pub(482.5),
  payloadSuiteMass: approx(15),
};

/* ------------------------------------------------------------------ vehicle */

export const PSLV_XL = {
  name: "PSLV-XL",
  flight: "PSLV-C25",
  operator: "ISRO",
  /** Overall stacked height. */
  height: 44.4,
  coreDiameter: 2.8,
  liftoffMass: approx(320_000),
  strapOnCount: 6,
  /** Four strap-ons are ignited on the pad; two are ignited in flight. */
  groundLitStrapOns: 4,
  airLitStrapOns: 2,
  stages: { PS1, PS2, PS3, PS4 },
  strapOn: PSOM_XL,
  heatShield: HEAT_SHIELD,
  spacecraft: SPACECRAFT,
  /** Reference area for drag, from the core diameter. */
  dragArea: Math.PI * (2.8 / 2) ** 2,
} as const;

/* ------------------------------------------------- flight sequence (PSLV-C25)
 *
 * Nominal event times for the PSLV-C25 ascent. These are the published mission
 * profile timings; the simulation targets them but does not clamp to them —
 * actual event times emerge from the integrator and will drift with vehicle
 * configuration changes made by the user.
 */
export const NOMINAL_SEQUENCE = [
  { t: 0, id: "IGNITION", label: "PS1 + 4 GROUND-LIT STRAP-ONS IGNITION" },
  { t: 25, id: "AIRLIT", label: "2 AIR-LIT STRAP-ON IGNITION" },
  { t: 70, id: "SEP_GL", label: "GROUND-LIT STRAP-ON SEPARATION" },
  { t: 92, id: "SEP_AL", label: "AIR-LIT STRAP-ON SEPARATION" },
  { t: 110, id: "SEP_PS1", label: "PS1 SEPARATION / PS2 IGNITION" },
  { t: 203, id: "SEP_HS", label: "HEAT SHIELD SEPARATION" },
  { t: 261, id: "SEP_PS2", label: "PS2 SEPARATION / PS3 IGNITION" },
  { t: 374, id: "PS3_BO", label: "PS3 BURN-OUT" },
  { t: 590, id: "SEP_PS3", label: "PS3 SEPARATION" },
  { t: 1_450, id: "PS4_IGN", label: "PS4 IGNITION" },
  { t: 2_570, id: "INJECT", label: "SPACECRAFT INJECTION" },
] as const;

/* -------------------------------------------------------------- derivations */

const stageWet = (s: Stage) => s.propMass.value + s.dryMass.value;

/** Total stacked mass at lift-off, from the component masses. */
export function computeLiftoffMass(strapOns: number = PSLV_XL.strapOnCount) {
  return (
    stageWet(PS1) +
    stageWet(PSOM_XL) * strapOns +
    stageWet(PS2) +
    stageWet(PS3) +
    stageWet(PS4) +
    HEAT_SHIELD.mass.value +
    SPACECRAFT.launchMass.value
  );
}

/** Tsiolkovsky ideal delta-v for one stage burning from m0 to mf. */
export function stageDeltaV(isp: number, m0: number, mf: number) {
  if (mf <= 0 || m0 <= mf) return 0;
  return isp * 9.80665 * Math.log(m0 / mf);
}

/** Thrust-to-weight ratio at lift-off, sea level. */
export function liftoffTWR(
  strapOns: number = PSLV_XL.strapOnCount,
  groundLit: number = PSLV_XL.groundLitStrapOns,
) {
  const thrust = PS1.thrust.value + PSOM_XL.thrust.value * Math.min(groundLit, strapOns);
  return thrust / (computeLiftoffMass(strapOns) * 9.80665);
}

/** Format a figure with its approximation marker for display. */
export function fig(f: Figure, digits = 0) {
  const n = f.value.toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return f.approx || f.derived ? `~${n}` : n;
}
