/**
 * AtmosphereModel — layered exponential fit to the standard atmosphere.
 *
 * Accurate enough to drive dynamic pressure, Mach number, nozzle expansion,
 * drag and the audio mix. Not intended as a reference atmosphere model.
 */

export interface AtmosphereSample {
  /** Density, kg/m³ */
  rho: number;
  /** Static pressure, Pa */
  p: number;
  /** Temperature, K */
  T: number;
  /** Speed of sound, m/s */
  a: number;
}

const SEA_LEVEL_P = 101_325;
const SEA_LEVEL_RHO = 1.225;
const R_SPECIFIC = 287.05;
const GAMMA = 1.4;

/** Altitude above which the atmosphere is treated as vacuum. */
export const KARMAN_LINE = 100_000;

export function atmosphere(altitude: number): AtmosphereSample {
  const h = Math.max(0, altitude);

  // Density and pressure use slightly different scale heights, which keeps the
  // pressure ratio (and therefore nozzle expansion) behaving sensibly.
  const rho = h > 90_000 ? 0 : SEA_LEVEL_RHO * Math.exp(-h / 8_500);
  const p = h > KARMAN_LINE ? 0 : SEA_LEVEL_P * Math.exp(-h / 7_900);

  // Troposphere lapse to the tropopause, then a mild stratospheric inversion.
  const tropo = 288.15 - 0.0065 * Math.min(h, 11_000);
  const strato = h > 20_000 ? 0.0015 * (h - 20_000) : 0;
  const T = Math.max(180, tropo + strato);

  const a = Math.sqrt(GAMMA * R_SPECIFIC * T);
  return { rho, p, T, a };
}

/** Ratio of ambient to sea-level pressure — drives thrust and Isp lapse. */
export function pressureRatio(altitude: number) {
  return atmosphere(altitude).p / SEA_LEVEL_P;
}

/**
 * Drag coefficient as a function of Mach number. Subsonic plateau, transonic
 * rise peaking just above Mach 1, then a supersonic decay.
 */
export function dragCoefficient(mach: number) {
  const transonic = 0.32 * Math.exp(-(((mach - 1.05) / 0.45) ** 2));
  return 0.28 + transonic;
}

/** Dynamic pressure q = ½ρv², Pa. */
export function dynamicPressure(rho: number, speed: number) {
  return 0.5 * rho * speed * speed;
}

/** Drag force, N. */
export function dragForce(q: number, mach: number, area: number) {
  return q * dragCoefficient(mach) * area;
}
