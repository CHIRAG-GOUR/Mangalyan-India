import * as THREE from "three";

/**
 * One sun and one moon for the whole scene.
 *
 * These used to be declared three times with three different values — the sky
 * lit from one direction, the planet from another, the vehicle from a third —
 * so nothing in frame agreed about where the light was coming from. Every
 * shader and every light now reads from here.
 *
 * The sun sits 14.5° below the pad's horizon: this is a night launch, with the
 * moon up. That angle is also the whole point of the ascent — the horizon drops
 * away as the vehicle climbs, and the sun clears the Earth's limb at about
 * 210 km, right as the vehicle reaches its parking orbit.
 */
export const SUN_DIR = new THREE.Vector3(-0.4, -0.25, 0.85).normalize();
export const MOON_DIR = new THREE.Vector3(0.55, 0.42, -0.72).normalize();

export const R_EARTH = 6_371_000;

/**
 * How far above the local horizontal the sun sits, as an angle from nadir. The
 * planet covers everything within `asin(R / (R + altitude))` of straight down,
 * so comparing the two says whether the sun is above the limb yet.
 */
const SUN_NADIR_ANGLE = Math.acos(-SUN_DIR.y);

/** Angular radius of the Earth measured from nadir, in radians. */
export function earthLimbAngle(altitude: number) {
  return Math.asin(THREE.MathUtils.clamp(R_EARTH / (R_EARTH + Math.max(0, altitude)), 0, 1));
}

/** 0 while the sun is behind the Earth, 1 once it is clear of the limb. */
export function sunElevation(altitude: number) {
  return (
    1 -
    THREE.MathUtils.smoothstep(
      earthLimbAngle(altitude),
      SUN_NADIR_ANGLE - 0.035,
      SUN_NADIR_ANGLE + 0.035,
    )
  );
}
