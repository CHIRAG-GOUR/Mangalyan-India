import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { NOSE_TOP, PS1_TOP, PS2_TOP, PS3_TOP } from "./PSLV";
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

/**
 * How long the director holds the separation shot, in mission-clock seconds.
 *
 * The staging run fires at t = 24, 27, 30, 35, 39 and 43 — gaps of three to
 * five seconds. A hold shorter than the longest gap makes the director cut back
 * to the follow shot between every separation, and since each cut cross-fades
 * over 1.6 s between framings 60 m and 340 m apart, the camera never settles:
 * it reads as constant lag and flip-flopping. At 5.5 s the whole staging
 * sequence chains into one continuous shot that re-aims at each joint as it
 * goes, and releases once the vehicle is done shedding hardware.
 *
 * Measured on the mission clock, not wall time, so it holds equally at 0.25x
 * and 5x.
 */
const SEP_HOLD = 5.5;

/** Slow vertical sweep for the close-up, centred on whatever is left flying. */
function closeSweep(e: SimulationEngine, t: number) {
  return vehicleCentre(e) - 12 + 24 * (0.5 + 0.5 * Math.sin(t * 0.045));
}

/** Where on the stack a component sits, and which way its mechanism throws it. */
function jointOf(id: string) {
  const som = /^SOM(\d)$/.exec(id);
  if (som) return { y: 9, bearing: ((Number(som[1]) - 1) / 6) * Math.PI * 2 };
  if (id.startsWith("SHIELD")) return { y: 41, bearing: id === "SHIELD2" ? Math.PI : 0 };
  if (id === "PS1") return { y: PS1_TOP, bearing: 0 };
  if (id === "PS2") return { y: PS2_TOP, bearing: 0 };
  return { y: PS3_TOP, bearing: 0 };
}

/**
 * Height and departure bearing of the separation currently being framed.
 *
 * Only the most recent event counts. The hold runs 5.5 s so that consecutive
 * staging events chain into one continuous shot, but that means hardware from
 * the previous event is often still inside the window — averaging across it
 * aimed the PS1 shot at 300°, a blend of the strap-ons that had left three
 * seconds earlier and the stage actually separating.
 *
 * The bearing comes from the component ids, not from where the bodies are. At
 * the instant of release a body is still exactly on the vehicle so there is no
 * offset to measure; a moment later the axial drift swamps the lateral one and
 * a measured angle would swing round to point down the flight axis, dragging
 * the camera with it.
 *
 * Opposed pairs — the two shield halves, or strap-ons on both sides — cancel
 * out. Those fall back to the first body's bearing, which puts the camera
 * broadside to the split, exactly where it wants to be.
 */
function separationFrame(e: SimulationEngine) {
  const s = e.snapshot();
  const t = s.telemetry;

  let latest = -Infinity;
  for (const b of s.bodies) {
    if (t.missionTime - b.separatedAt > SEP_HOLD) continue;
    if (b.separatedAt > latest) latest = b.separatedAt;
  }
  if (latest === -Infinity) return { y: 20, bearing: 0 };

  let sx = 0;
  let sz = 0;
  let first = 0;
  let n = 0;
  let y = 20;
  for (const b of s.bodies) {
    // Everything released by one keyframe shares a timestamp exactly; the
    // epsilon only guards against float drift.
    if (Math.abs(b.separatedAt - latest) > 1e-6) continue;
    const j = jointOf(b.id);
    if (n === 0) first = j.bearing;
    y = j.y;
    sx += Math.cos(j.bearing);
    sz += Math.sin(j.bearing);
    n++;
  }
  const bearing = Math.hypot(sx, sz) < 0.15 * n ? first : Math.atan2(sz, sx);
  return { y, bearing };
}

interface Shot {
  pos: (v: THREE.Vector3, e: SimulationEngine, t: number) => void;
  look: (v: THREE.Vector3, e: SimulationEngine, t: number) => void;
  fov: number;
  shake: number;
}

const altOf = (e: SimulationEngine) => e.snapshot().telemetry.altitude;

/**
 * Mid-height of what is actually left of the vehicle.
 *
 * The stack is drawn at fixed heights and spent stages are removed from the
 * bottom, so the surviving vehicle climbs the Y axis as the flight goes on: the
 * full stack is centred at 22 m, but after PS3 separation only the 36.7–44.4 m
 * section remains. Every shot aimed at a hard-coded y = 22, which left the
 * spacecraft drifting to the top of frame over empty space.
 */
function vehicleCentre(e: SimulationEngine) {
  switch (e.snapshot().activeStage) {
    case 2:
      return (PS1_TOP + NOSE_TOP) / 2;
    case 3:
      return (PS2_TOP + NOSE_TOP) / 2;
    case 4:
      return (PS3_TOP + NOSE_TOP) / 2;
    default:
      return 22;
  }
}

/**
 * Camera standoff. The rocket is 44 m; at ~150 m with a 38° field of view it
 * occupies roughly 40% of frame height, which is the target for the important
 * flight moments.
 *
 * The standoff still opens up with altitude to give separations room, but far
 * less than it used to. Pulling back was buying nothing: the Earth's limb is
 * thousands of kilometres away, so moving the camera from 150 m to 900 m
 * changes its apparent size by nothing measurable and shrinks the vehicle from
 * 40% of frame height to 7%. The old curve made the rocket a sliver for the
 * entire space phase — exactly the shots it should be carrying.
 */
function standoff(alt: number) {
  return THREE.MathUtils.clamp(120 + Math.pow(Math.max(0, alt), 0.42) * 1.9, 120, 340);
}

const SHOTS: Record<Exclude<CameraId, "FREE">, Shot> = {
  // Establishing shot: whole facility in frame before the count.
  WIDE: {
    pos: (v, e, t) => {
      const d = standoff(altOf(e)) * 1.5;
      v.set(Math.cos(t * 0.05) * d, 40 + Math.min(altOf(e) * 0.05, 120), Math.sin(t * 0.05) * d + 40);
    },
    look: (v, e) => v.set(0, vehicleCentre(e) + 2, 0),
    fov: 40,
    shake: 0.35,
  },
  // Pad perimeter: rocket, tower, deck, deluge and smoke all in frame.
  PAD: {
    pos: (v, e, t) => {
      const d = standoff(altOf(e)) * 0.9;
      v.set(d * 0.72 + Math.sin(t * 0.09) * 4, 26 + Math.min(altOf(e) * 0.16, 90), d * 0.66);
    },
    look: (v, e) => v.set(0, vehicleCentre(e), 0),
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
    look: (v, e) => v.set(0, vehicleCentre(e), 0),
    fov: 30,
    shake: 0.35,
  },
  ONBOARD: {
    pos: (v) => v.set(3.2, NOSE_TOP * 0.5, 3.2),
    look: (v) => v.set(0, NOSE_TOP * 0.05, 0),
    fov: 64,
    shake: 0.55,
  },
  /**
   * Close-up detail. Tight enough that the hull, raceways, stiffener rings and
   * nozzles actually read, drifting slowly up and down the stack while it
   * orbits so the whole vehicle gets shown rather than one frozen crop.
   */
  CLOSE: {
    pos: (v, e, t) => {
      const a = t * 0.11;
      v.set(Math.cos(a) * 58, closeSweep(e, t), Math.sin(a) * 58);
    },
    look: (v, e, t) => v.set(0, closeSweep(e, t), 0),
    fov: 32,
    shake: 0.75,
  },
  /**
   * Separation cam: low and broadside to the joint that is letting go.
   *
   * Three things make this shot work rather than merely point at the vehicle.
   * It stands 90° off the bearing the hardware is thrown along, so the pieces
   * swing out across frame instead of straight away from the lens or behind
   * the stack. It sits below the joint looking up, which is the angle that
   * reads as something coming off a rocket rather than two objects drifting.
   * And at 34 m on a 34° lens it frames about 21 m of stack — the joint, the
   * hardware leaving it and enough vehicle for context — instead of the whole
   * 44 m at arm's length, where the actual event is a few pixels.
   *
   * The drift is a ±9° sway rather than a continuous orbit: over a 5.5 s hold
   * the old sweep turned 60°, which on top of the 1.6 s cross-fade never let
   * the shot settle.
   */
  SEP: {
    pos: (v, e, t) => {
      const { y, bearing } = separationFrame(e);
      const a = bearing + Math.PI * 0.5 + Math.sin(t * 0.11) * 0.16;
      v.set(Math.cos(a) * 34, y - 7, Math.sin(a) * 34);
    },
    look: (v, e) => v.set(0, separationFrame(e).y + 3, 0),
    fov: 34,
    shake: 0.7,
  },
  // Orbiting follow shot: the workhorse for space, framed so Earth or Mars
  // sits behind the vehicle rather than pointing into empty black.
  FOLLOW: {
    pos: (v, e, t) => {
      const d = standoff(altOf(e));
      const a = t * 0.09;
      v.set(Math.cos(a) * d, 26 + d * 0.16, Math.sin(a) * d);
    },
    look: (v, e) => v.set(0, vehicleCentre(e), 0),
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
    // Set once rather than as a prop, so a re-render cannot discard the user's
    // pan. Directed shots overwrite it on handover into FREE anyway.
    controls.current?.target.set(0, 22, 0);
  }, []);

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

    /* ---- orbit control state -------------------------------------------- */
    // This component deliberately never re-renders on view changes: it reads
    // viewStore inside the frame loop, and re-rendering would also make drei
    // re-apply the `target` prop and throw away whatever the user had panned
    // to. So the controls are driven imperatively here instead — passing
    // `enabled` as a prop meant it kept whatever value it had at mount (false,
    // since the mission opens on WIDE) and FREE orbit never actually engaged.
    if (controls.current) {
      const c = controls.current;
      c.enabled = view.camera === "FREE";
      // On the pad the camera has to stay above the ground and near the
      // vehicle. In space there is no ground to clip into and the useful
      // framings are much further out, so the limits open up with altitude.
      const space = THREE.MathUtils.clamp((alt - 20_000) / 60_000, 0, 1);
      c.maxPolarAngle = THREE.MathUtils.lerp(Math.PI * 0.495, Math.PI * 0.995, space);
      c.maxDistance = THREE.MathUtils.lerp(6_000, 120_000, space);
    }

    // Note when hardware separates so the director can hold a wider shot and
    // let the audience actually see it leave (spec §18, §19).
    if (snap.bodies.length !== lastBodies.current) {
      const gained = snap.bodies.length > lastBodies.current;
      lastBodies.current = snap.bodies.length;
      // Only new hardware counts. Recycling the mission empties the list and
      // rewinds the clock, which would otherwise read as a separation and open
      // the recycled count on the separation cam.
      sepAt.current = gained ? snap.telemetry.missionTime : -99;
    }
    const framingSeparation = snap.telemetry.missionTime - sepAt.current < SEP_HOLD;

    /* ---- automatic direction ------------------------------------------- */
    if (view.auto && view.camera !== "FREE") {
      let want: CameraId = "WIDE";
      if (snap.state === "ASSEMBLY" || snap.state === "INSPECTION") want = "WIDE";
      else if (snap.state === "DEPARTMENT_APPROVAL" || snap.state === "LAUNCH_READY") want = "TOWER";
      else if (snap.state === "LAUNCH_AUTHORIZED") want = "ENGINE";
      else if (snap.state === "COUNTDOWN") want = snap.countdown > 4 ? "TOWER" : "ENGINE";
      // Stay on the pad through the early climb so the facility, smoke and
      // exhaust are all still in frame — this is the shot that conveys scale.
      // A separation outranks the altitude rules wherever it happens — it is
      // the most interesting thing in the flight and it is over in seconds.
      else if (framingSeparation) want = "SEP";
      else if (alt < 2_500) want = "PAD";
      else if (alt < 40_000) want = "GROUND";
      else want = "FOLLOW";

      // Minimum shot length so the director cannot chatter between angles.
      // A separation cuts immediately; nothing else is worth missing it for.
      if (want !== activeShot.current && (want === "SEP" || t - lastCut.current > 2.0)) {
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
      onDistance?.(
        controls.current ? camera.position.distanceTo(controls.current.target) : camera.position.length(),
      );
      return;
    }
    if (wasFree.current) {
      // Coming back from manual control: cross-fade into the directed shot
      // instead of snapping to wherever the director wants the camera.
      fromPos.copy(camera.position);
      fromLook.copy(lookAt);
      blend.current = 0;
      wasFree.current = false;
    }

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
    // Widen slightly while a separation is in frame so both bodies fit. The
    // separation shot already tracks the spread with its standoff, so widening
    // it as well would just push the hardware away again.
    const fovTarget =
      shot.fov + (framingSeparation && activeShot.current !== "SEP" ? 8 : 0);
    cam.fov += (fovTarget - cam.fov) * Math.min(1, dt * 2.2);
    cam.updateProjectionMatrix();

    onDistance?.(dist);
  });

  return (
    // `enabled`, `maxDistance`, `maxPolarAngle` and `target` are all driven from
    // the frame loop above — they are intentionally not props, because drei
    // re-applies props on every render and that would fight the user's input.
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.7}
      zoomSpeed={0.9}
      panSpeed={0.7}
      // Keeps the camera out of the vehicle.
      minDistance={12}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      }}
    />
  );
}
