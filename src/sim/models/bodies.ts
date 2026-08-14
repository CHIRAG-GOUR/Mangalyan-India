/**
 * Detached hardware tracking (spec §20–22).
 *
 * When something separates it is NOT removed from the scene. It becomes an
 * independent body with its own state vector, integrated under gravity and
 * drag exactly like the vehicle, and it stays visible and trackable for the
 * rest of the flight.
 */

import { atmosphere, dragForce, dynamicPressure } from "./atmosphere";
import { gravity } from "./orbit";

export type BodyKind = "STRAP_ON" | "STAGE" | "FAIRING" | "SPACECRAFT";

export type BodyStatus = "ATTACHED" | "SEPARATED" | "REENTRY" | "IMPACT" | "DECAYED";

export interface DetachedBody {
  id: string;
  label: string;
  kind: BodyKind;
  /** Downrange position, m. */
  x: number;
  /** Altitude, m. */
  y: number;
  /** Lateral offset from the flight plane, m. Gives separation visual depth. */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Attitude, radians. Separated hardware tumbles. */
  rot: number;
  rotRate: number;
  /** Tumble axis wobble, radians. */
  tumble: number;
  tumbleRate: number;
  mass: number;
  dragArea: number;
  status: BodyStatus;
  /** Mission time at separation, s. */
  separatedAt: number;
  /** Peak altitude reached after separation, m. */
  apogee: number;
  /** Distance from the active vehicle, m. */
  range: number;
}

export interface SeparationSpec {
  id: string;
  label: string;
  kind: BodyKind;
  mass: number;
  dragArea: number;
  /** Lateral push imparted by the separation mechanism, m/s. */
  lateralImpulse: number;
  /** Retro impulse along the flight axis, m/s. Negative slows the body. */
  axialImpulse: number;
  /** Initial tumble rate, rad/s. */
  tumbleRate: number;
  /** Radial direction of the push, radians. */
  bearing: number;
}

/**
 * Creates a detached body from the vehicle's current state plus the impulse
 * imparted by its separation mechanism.
 */
export function separate(
  spec: SeparationSpec,
  vehicle: { x: number; y: number; vx: number; vy: number; pitch: number },
  t: number,
): DetachedBody {
  // The separation push acts perpendicular to the flight axis.
  const perpX = -Math.sin(vehicle.pitch);
  const perpY = Math.cos(vehicle.pitch);
  const push = spec.lateralImpulse;

  return {
    id: spec.id,
    label: spec.label,
    kind: spec.kind,
    x: vehicle.x,
    y: vehicle.y,
    z: 0,
    vx: vehicle.vx + perpX * push * Math.cos(spec.bearing) + Math.cos(vehicle.pitch) * spec.axialImpulse,
    vy: vehicle.vy + perpY * push * Math.cos(spec.bearing) + Math.sin(vehicle.pitch) * spec.axialImpulse,
    vz: push * Math.sin(spec.bearing),
    rot: vehicle.pitch,
    rotRate: spec.tumbleRate,
    tumble: 0,
    tumbleRate: spec.tumbleRate * 0.6,
    mass: spec.mass,
    dragArea: spec.dragArea,
    status: "SEPARATED",
    separatedAt: t,
    apogee: vehicle.y,
    range: 0,
  };
}

/**
 * Integrates one detached body. Same physics as the vehicle, minus thrust.
 * Bodies that reach the ground are marked IMPACT and stop moving; they remain
 * in the scene rather than being deleted.
 */
export function integrateBody(b: DetachedBody, dt: number) {
  if (b.status === "IMPACT" || b.status === "DECAYED") return;

  const atm = atmosphere(b.y);
  const speed = Math.hypot(b.vx, b.vy, b.vz);
  const mach = atm.a > 0 ? speed / atm.a : 0;
  const q = dynamicPressure(atm.rho, speed);
  const drag = dragForce(q, mach, b.dragArea);
  const g = gravity(b.y);

  // Drag opposes the velocity vector.
  if (speed > 0.1 && drag > 0) {
    const decel = drag / b.mass;
    b.vx -= (b.vx / speed) * decel * dt;
    b.vy -= (b.vy / speed) * decel * dt;
    b.vz -= (b.vz / speed) * decel * dt;
  }
  b.vy -= g * dt;

  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;

  // Tumbling is damped by the atmosphere as the body descends.
  const damp = 1 - Math.min(0.4, atm.rho * 0.08) * dt;
  b.rotRate *= damp;
  b.tumbleRate *= damp;
  b.rot += b.rotRate * dt;
  b.tumble += b.tumbleRate * dt;

  if (b.y > b.apogee) b.apogee = b.y;

  // Re-entry heating becomes visible on the way back down.
  if (b.status === "SEPARATED" && b.vy < 0 && b.y < 90_000 && q > 8_000) {
    b.status = "REENTRY";
  }

  if (b.y <= 0) {
    b.y = 0;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.rotRate = 0;
    b.tumbleRate = 0;
    b.status = "IMPACT";
  }
}

/** Updates each body's range from the active vehicle. */
export function updateRanges(bodies: DetachedBody[], vx: number, vy: number) {
  for (const b of bodies) {
    b.range = Math.hypot(b.x - vx, b.y - vy, b.z);
  }
}
