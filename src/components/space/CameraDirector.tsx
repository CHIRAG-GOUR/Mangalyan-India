import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { LaunchSimulation } from "@/sim/simulation";
import { viewStore, type CameraId } from "@/sim/viewStore";
import { NOSE_TOP } from "./Rocket";

/**
 * Cinematic camera director. Every shot is derived from live vehicle state:
 * position, velocity and structural vibration. Auto mode cuts on mission events.
 */

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

interface Shot {
  pos: (v: THREE.Vector3, s: LaunchSimulation, t: number) => void;
  look: (v: THREE.Vector3, s: LaunchSimulation, t: number) => void;
  fov: number;
  /** how tightly the camera follows: 0 = locked tripod, 1 = instant */
  lag: number;
  shake: number;
}

const vehicleY = (sim: LaunchSimulation) => sim.s.altitude;
const vehicleX = (sim: LaunchSimulation) => sim.s.downrange;

const SHOTS: Record<CameraId, Shot> = {
  WIDE: {
    pos: (v, s, t) => {
      const alt = vehicleY(s);
      const d = 250 + Math.min(alt * 0.9, 2600);
      v.set(Math.cos(t * 0.035) * d, 55 + alt * 0.32, Math.sin(t * 0.035) * d + 120);
    },
    look: (v, s) => v.set(vehicleX(s) * 0.4, vehicleY(s) + 55, 0),
    fov: 38,
    lag: 0.05,
    shake: 0.35,
  },
  PAD: {
    pos: (v, s, t) => v.set(78 + Math.sin(t * 0.08) * 6, 34, 96),
    look: (v, s) => v.set(0, Math.min(vehicleY(s) + 55, 420), 0),
    fov: 34,
    lag: 0.09,
    shake: 0.9,
  },
  ENGINE: {
    pos: (v, s, t) => v.set(26 + Math.sin(t * 0.12) * 2.5, Math.min(vehicleY(s) + 6, 90) + 2, 22),
    look: (v, s) => v.set(0, Math.min(vehicleY(s) + 2, 80), 0),
    fov: 42,
    lag: 0.14,
    shake: 1.0,
  },
  TOWER: {
    pos: (v) => v.set(-23 + 8, 108, 9),
    look: (v, s) => v.set(0, THREE.MathUtils.clamp(vehicleY(s) + 60, 60, 900), 0),
    fov: 46,
    lag: 0.12,
    shake: 0.8,
  },
  GROUND: {
    pos: (v) => v.set(44, 3.2, -52),
    look: (v, s) => v.set(0, Math.min(vehicleY(s) + 40, 1600), 0),
    fov: 30,
    lag: 0.1,
    shake: 1.0,
  },
  TRACK: {
    pos: (v, s) => {
      const alt = vehicleY(s);
      v.set(1400, 60 + alt * 0.06, 1500);
    },
    look: (v, s) => v.set(vehicleX(s), vehicleY(s) + 40, 0),
    fov: THREE.MathUtils.clamp(14, 6, 20),
    lag: 0.06,
    shake: 0.25,
  },
  ONBOARD: {
    pos: (v, s) => v.set(vehicleX(s) + 7.5, vehicleY(s) + 58, 7.5),
    look: (v, s) => v.set(vehicleX(s), vehicleY(s) + 10, 0),
    fov: 62,
    lag: 0.55,
    shake: 0.55,
  },
  ORBIT: {
    pos: (v, s, t) => {
      const a = t * 0.16;
      v.set(vehicleX(s) + Math.cos(a) * 165, vehicleY(s) + 70, Math.sin(a) * 165);
    },
    look: (v, s) => v.set(vehicleX(s), vehicleY(s) + 58, 0),
    fov: 40,
    lag: 0.08,
    shake: 0.3,
  },
};

export function CameraDirector({ sim, onDistance }: { sim: LaunchSimulation; onDistance?: (d: number) => void }) {
  const { camera } = useThree();
  const target = useMemo(() => new THREE.Vector3(0, 60, 0), []);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(0, 60, 0), []);
  const lastCut = useRef(0);
  const active = useRef<CameraId>("WIDE");

  useFrame(({ clock }, dt) => {
    const s = sim.s;
    const t = clock.elapsedTime;
    const view = viewStore.get();

    // ---- auto direction: cut shots on mission milestones ------------------
    if (view.auto) {
      let want: CameraId = "WIDE";
      if (s.t < -14) want = "WIDE";
      else if (s.t < -7) want = "TOWER";
      else if (s.t < -3.2) want = "ENGINE";
      else if (s.t < 1.2) want = "PAD";
      else if (s.altitude < 260) want = "GROUND";
      else if (s.altitude < 3500) want = "PAD";
      else if (s.altitude < 26_000) want = "TRACK";
      else want = "ONBOARD";
      if (want !== active.current && t - lastCut.current > 1.1) {
        active.current = want;
        lastCut.current = t;
        viewStore.setCamera(want, true);
      }
    } else {
      active.current = view.camera;
    }

    const shot = SHOTS[active.current] ?? SHOTS.WIDE;
    shot.pos(desired, sim, t);
    shot.look(tmp2, sim, t);

    const k = 1 - Math.pow(1 - shot.lag, Math.max(0.001, dt) * 60);
    camera.position.lerp(desired, Math.min(1, k));
    look.lerp(tmp2, Math.min(1, k * 1.3));

    // ---- physically motivated shake --------------------------------------
    const dist = camera.position.distanceTo(tmp.set(vehicleX(sim), vehicleY(sim) + 55, 0));
    const acoustic = s.shake * shot.shake * THREE.MathUtils.clamp(320 / Math.max(40, dist), 0.05, 1.6);
    const amp = acoustic * 0.55;
    const jx = (Math.sin(t * 47.3) + Math.sin(t * 91.7) * 0.5) * amp;
    const jy = (Math.sin(t * 61.1) + Math.sin(t * 113.3) * 0.5) * amp;
    const jz = Math.sin(t * 71.9) * amp * 0.5;
    camera.position.x += jx * 0.35;
    camera.position.y += jy * 0.35;

    target.copy(look);
    camera.lookAt(target);
    camera.rotateZ(jz * 0.006);

    const cam = camera as THREE.PerspectiveCamera;
    const fovTarget = shot.fov;
    cam.fov += (fovTarget - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();

    onDistance?.(dist);
    void NOSE_TOP;
  });
  return null;
}
