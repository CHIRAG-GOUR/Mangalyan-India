/**
 * GravityModel + OrbitModel — two-body mechanics about Earth.
 *
 * The ascent integrator works in a planar downrange/altitude frame; these
 * helpers convert that state into the orbital elements shown on the telemetry
 * panel (apoapsis, periapsis, orbital energy).
 */

export const R_EARTH = 6_371_000;
/** Earth standard gravitational parameter, m³/s² */
export const MU_EARTH = 3.986004418e14;
export const G0 = 9.80665;

/** Local gravitational acceleration at a given altitude, m/s². */
export function gravity(altitude: number) {
  const r = R_EARTH + altitude;
  return MU_EARTH / (r * r);
}

/** Circular orbital velocity at a given altitude, m/s. */
export function circularVelocity(altitude: number) {
  return Math.sqrt(MU_EARTH / (R_EARTH + altitude));
}

export interface OrbitalElements {
  /** Semi-major axis, m. Infinite for escape trajectories. */
  semiMajorAxis: number;
  eccentricity: number;
  /** Altitude of apoapsis above the surface, m. Infinite on escape. */
  apoapsis: number;
  /** Altitude of periapsis above the surface, m. Negative if it intersects. */
  periapsis: number;
  /** Specific orbital energy, J/kg. Negative when bound. */
  energy: number;
  bound: boolean;
}

/**
 * Orbital elements from a planar state.
 *
 * @param altitude  altitude above the surface, m
 * @param vHorizontal  horizontal (downrange) velocity component, m/s
 * @param vVertical    vertical (radial) velocity component, m/s
 */
export function orbitalElements(
  altitude: number,
  vHorizontal: number,
  vVertical: number,
): OrbitalElements {
  const r = R_EARTH + altitude;
  const speedSq = vHorizontal * vHorizontal + vVertical * vVertical;
  const energy = 0.5 * speedSq - MU_EARTH / r;

  // Specific angular momentum comes only from the horizontal component.
  const h = Math.abs(vHorizontal) * r;

  if (energy >= 0 || !Number.isFinite(energy)) {
    return {
      semiMajorAxis: Infinity,
      eccentricity: 1,
      apoapsis: Infinity,
      periapsis: r - R_EARTH,
      energy,
      bound: false,
    };
  }

  const a = -MU_EARTH / (2 * energy);
  const ecc = Math.sqrt(Math.max(0, 1 + (2 * energy * h * h) / (MU_EARTH * MU_EARTH)));

  return {
    semiMajorAxis: a,
    eccentricity: ecc,
    apoapsis: a * (1 + ecc) - R_EARTH,
    periapsis: a * (1 - ecc) - R_EARTH,
    energy,
    bound: true,
  };
}

/** Tsiolkovsky rocket equation. Returns ideal delta-v, m/s. */
export function deltaV(isp: number, wetMass: number, dryMass: number) {
  if (dryMass <= 0 || wetMass <= dryMass) return 0;
  return isp * G0 * Math.log(wetMass / dryMass);
}

/** Thrust-to-weight ratio. */
export function twr(thrust: number, mass: number, g = G0) {
  return mass > 0 ? thrust / (mass * g) : 0;
}
