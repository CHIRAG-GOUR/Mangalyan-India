import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { NOSE_TOP } from "./PSLV";
import { viewStore, type CameraId } from "@/sim/viewStore";
import type { SimulationEngine } from "@/sim/engine";

/**
 * Camera system (spec §5, §6).
 *
 * FREE      — full manual control: left-drag orbit, right-drag pan, wheel
 *             zoom, double-click focus, damped.
 * Directed  — cinematic shots composed from live mission state.
 *
 * COMPOSITION NOTE
 * ----------------
 * The vehicle is rendered at the origin and the world translates beneath it,
 * so holding the camera at a roughly constant distance keeps the rocket a
 * stable fraction of the frame while the launch complex visibly falls away.
 * That is what sells the scale: the rocket stays readable and the facility
 * shrinks beneath it, rather than the rocket becoming a dot in empty space.
 *
 * Every shot change cross-fades through `blend` rather than cutting, so the
 * camera never teleports.
 */

const tmp = new THREE.Vector3();

interface Shot {
  pos: (v: THREE.Vector3, e: SimulationEngine, t: number) => void;
  look: (v: THREE.Vector3, e: SimulationEngine, t: number) => void;
  fov: number;
  shake: number;
}

const altOf = (e: SimulationEngine) => e.snapshot().telemetry.altitude;

/**
 * Camera standoff. The rocket is 44 m; at ~150 m with a 38° field of view it
 * occupies roughly 40% of frame height, which is the target for the important
 * flight moments. The standoff opens up gently with altitude so the horizon
 * and atmospheric limb come into view without losing the vehicle.
 */
function standoff(alt: number) {
  return THREE.MathUtils.clamp(120 + Math.pow(Math.max(0, alt), 0.42) * 5.5, 120, 900);
}

const SHOTS: Record<Exclude<CameraId, "FREE">, Shot> = {
  // Establishing shot: whole facility in frame before the count.
  WIDE: {
    pos: (v, e, t) => {
      const d = standoff(altOf(e)) * 1.5;
      v.set(Math.cos(t * 0.05) * d, 40 + Math.min(altOf(e) * 0.05, 120), Math.sin(t * 0.05) * d + 40);
    },
    look: (v) => v.set(0, 24, 0),
    fov: 40,
    shake: 0.35,
  },
  // Pad perimeter: rocket, tower, deck, deluge and smoke all in frame.
  PAD: {
    pos: (v, e, t) => {
      const d = standoff(altOf(e)) * 0.9;
      v.set(d * 0.72 + Math.sin(t * 0.09) * 4, 26 + Math.min(altOf(e) * 0.16, 90), d * 0.66);
    },
    look: (v) => v.set(0, 22, 0),
    fov: 42,
    shake: 0.9,
  },
  ENGINE: {
    pos: (v, _e, t) => v.set(13 + Math.sin(t * 0.12) * 1.4, 5, 11),
    look: (v) => v.set(0, 6, 0),
    fov: 44,
    shake: 1.0,
  },
  TOWER: {
    pos: (v) => v.set(-14, 38, 10),
    look: (v) => v.set(0, 26, 0),
    fov: 50,
    shake: 0.8,
  },
  // Ground cam: looks up past the tower as the vehicle climbs away.
  GROUND: {
    pos: (v, e) => {
      const a = altOf(e);
      return v.set(46, 3 + Math.min(a * 0.05, 40), -40);
    },
    look: (v) => v.set(0, 30, 0),
    fov: 36,
    shake: 1.0,
  },
  // Long-range tracker: keeps the vehicle framed against the horizon.
  TRACK: {
    pos: (v, e, t) => {
      const d = standoff(altOf(e)) * 1.9;
      v.set(Math.cos(t * 0.02) * d, 30 + Math.min(altOf(e) * 0.02, 220), Math.sin(t * 0.02) * d);
    },
    look: (v) => v.set(0, 22, 0),
    fov: 30,
    shake: 0.35,
  },
  ONBOARD: {
    pos: (v) => v.set(3.2, NOSE_TOP * 0.5, 3.2),
    look: (v) => v.set(0, NOSE_TOP * 0.05, 0),
    fov: 64,
    shake: 0.55,
  },
  // Orbiting follow shot: the workhorse for space, framed so Earth or Mars
  // sits behind the vehicle rather than pointing into empty black.
  FOLLOW: {
    pos: (v, e, t) => {
      const d = standoff(altOf(e));
      const a = t * 0.09;
      v.set(Math.cos(a) * d, 26 + d * 0.16, Math.sin(a) * d);
    },
    look: (v) => v.set(0, 22, 0),
    fov: 38,
    shake: 0.3,
  },
};

export function CameraRig({
  engine,
  onDistance,
}: {
  engine: SimulationEngine;
  onDistance?: (d: number) => void;
}) {
  const { camera, gl } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);

  const desired = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => new THREE.Vector3(0, 22, 0), []);
  const lookAt = useMemo(() => new THREE.Vector3(0, 22, 0), []);
  // Held positions for cross-fading out of the previous shot.
  const fromPos = useMemo(() => new THREE.Vector3(), []);
  const fromLook = useMemo(() => new THREE.Vector3(), []);
  const blend = useRef(1);
  const activeShot = useRef<CameraId>("WIDE");
  const wasFree = useRef(false);
  const lastCut = useRef(0);
  /** Mission time at which the last separation happened, for framing it. */
  const sepAt = useRef(-99);
  const lastBodies = useRef(0);

  useEffect(() => {
    const el = gl.domElement;
    const onDouble = () => {
      if (viewStore.get().camera !== "FREE") viewStore.setCamera("FREE");
      const focus = viewStore.get().focusPoint;
      if (focus && controls.current) controls.current.target.set(focus[0], focus[1], focus[2]);
    };
    el.addEventListener("dblclick", onDouble);
    return () => el.removeEventListener("dblclick", onDouble);
  }, [gl]);

  useFrame(({ clock }, dt) => {
    const view = viewStore.get();
    const snap = engine.snapshot();
    const t = clock.elapsedTime;
    const alt = snap.telemetry.altitude;

    // Note when hardware separates so the director can hold a wider shot and
    // let the audience actually see it leave (spec §18, §19).
    if (snap.bodies.length !== lastBodies.current) {
      lastBodies.current = snap.bodies.length;
      sepAt.current = t;
    }
    const framingSeparation = t - sepAt.current < 3.2;

    /* ---- automatic direction ------------------------------------------- */
    if (view.auto && view.camera !== "FREE") {
      let want: CameraId = "WIDE";
      if (snap.state === "ASSEMBLY" || snap.state === "INSPECTION") want = "WIDE";
      else if (snap.state === "DEPARTMENT_APPROVAL" || snap.state === "LAUNCH_READY") want = "TOWER";
      else if (snap.state === "LAUNCH_AUTHORIZED") want = "ENGINE";
      else if (snap.state === "COUNTDOWN") want = snap.countdown > 4 ? "TOWER" : "ENGINE";
      // Stay on the pad through the early climb so the facility, smoke and
      // exhaust are all still in frame — this is the shot that conveys scale.
      else if (alt < 2_500) want = "PAD";
      else if (alt < 40_000) want = "GROUND";
      else if (framingSeparation) want = "TRACK";
      else want = "FOLLOW";

      // Minimum shot length so the director cannot chatter between angles.
      if (want !== activeShot.current && t - lastCut.current > 2.0) {
        fromPos.copy(camera.position);
        fromLook.copy(lookAt);
        blend.current = 0;
        activeShot.current = want;
        lastCut.current = t;
        viewStore.setCamera(want, true);
      }
    } else if (view.camera !== activeShot.current && view.camera !== "FREE") {
      fromPos.copy(camera.position);
      fromLook.copy(lookAt);
      blend.current = 0;
      activeShot.current = view.camera;
    }

    /* ---- free camera ---------------------------------------------------- */
    if (view.camera === "FREE") {
      if (!wasFree.current && controls.current) {
        // Hand over from wherever the directed shot was looking, so the view
        // does not jump when the user takes control.
        controls.current.target.copy(lookAt);
        wasFree.current = true;
      }
      controls.current?.update();
      onDistance?.(camera.position.length());
      return;
    }
    wasFree.current = false;

    /* ---- directed shot --------------------------------------------------- */
    const shot = SHOTS[activeShot.current as Exclude<CameraId, "FREE">] ?? SHOTS.WIDE;
    shot.pos(desired, engine, t);
    shot.look(target, engine, t);

    // Cross-fade out of the previous shot over ~1.6 s, eased.
    blend.current = Math.min(1, blend.current + dt / 1.6);
    const k = blend.current * blend.current * (3 - 2 * blend.current);

    if (k < 1) {
      camera.position.copy(fromPos).lerp(desired, k);
      lookAt.copy(fromLook).lerp(target, k);
    } else {
      // Settled: follow with light damping so motion stays fluid.
      const f = 1 - Math.pow(0.02, dt);
      camera.position.lerp(desired, f);
      lookAt.lerp(target, f);
    }

    /* ---- acoustic shake -------------------------------------------------- */
    const dist = camera.position.distanceTo(tmp.set(0, 22, 0));
    const acoustic =
      snap.shake * shot.shake * THREE.MathUtils.clamp(180 / Math.max(30, dist), 0.05, 1.4);
    const amp = acoustic * 0.22;
    camera.position.x += (Math.sin(t * 47.3) + Math.sin(t * 91.7) * 0.5) * amp * 0.3;
    camera.position.y += (Math.sin(t * 61.1) + Math.sin(t * 113.3) * 0.5) * amp * 0.3;

    camera.lookAt(lookAt);
    camera.rotateZ(Math.sin(t * 71.9) * amp * 0.003);

    const cam = camera as THREE.PerspectiveCamera;
    // Widen slightly while a separation is in frame so both bodies fit.
    const fovTarget = shot.fov + (framingSeparation ? 8 : 0);
    cam.fov += (fovTarget - cam.fov) * Math.min(1, dt * 2.2);
    cam.updateProjectionMatrix();

    onDistance?.(dist);
  });

  return (
    <OrbitControls
      ref={controls}
      enabled={viewStore.get().camera === "FREE"}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.7}
      zoomSpeed={0.9}
      panSpeed={0.7}
      // Keeps the camera out of the vehicle and out of the terrain shell.
      minDistance={12}
      maxDistance={6_000}
      maxPolarAngle={Math.PI * 0.495}
      target={[0, 22, 0]}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      }}
    />
  );
}
