import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { hullAlbedo, hullRoughness, engineMetal } from "./textures";
import type { SimulationEngine } from "@/sim/engine";

/**
 * PSLV-XL — the launch vehicle configuration flown as PSLV-C25 for the Mars
 * Orbiter Mission.
 *
 * Built procedurally at the same fidelity as the rest of the scene: lathe-
 * generated nozzles and ogive, PBR hull materials from the shared procedural
 * texture set, real plumbing and raceways, and per-motor separation driven by
 * the simulation rather than by visibility toggles.
 *
 * Dimensions follow the published vehicle: 44.4 m tall, 2.8 m core, six 1 m
 * strap-on motors, 3.2 m heat shield.
 */

/* --------------------------------------------------------------- geometry */

export const CORE_R = 1.4;
export const PS1_TOP = 20.34;
export const PS2_TOP = 33.14;
export const PS3_TOP = 36.68;
export const PS4_TOP = 39.68;
export const NOSE_TOP = 44.4;

export const STRAP_ON_R = 0.5;
export const STRAP_ON_RING = CORE_R + STRAP_ON_R + 0.08;
export const STRAP_ON_BASE = 1.6;
export const STRAP_ON_LEN = 13.5;

/** Angular position of each strap-on, matching the stack component ids. */
export const STRAP_ON_ANGLES = Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2);

/** Nozzle positions used by the plume: PS1 core plus the six strap-ons. */
export const NOZZLES = [
  { id: "PS1", x: 0, z: 0, radius: 1.05 },
  ...STRAP_ON_ANGLES.map((a, i) => ({
    id: `SOM${i + 1}`,
    x: Math.cos(a) * STRAP_ON_RING,
    z: Math.sin(a) * STRAP_ON_RING,
    radius: 0.42,
  })),
];

/** Lathe-generated bell nozzle with a parabolic contour. */
function bellGeometry(rThroat: number, rExit: number, len: number, segs = 24) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const r = rThroat + (rExit - rThroat) * Math.pow(t, 0.62);
    pts.push(new THREE.Vector2(r, -t * len));
  }
  return new THREE.LatheGeometry(pts, 36);
}

export const FAIRING_R = 1.6;
const FAIRING_BARREL = 4.2;
const FAIRING_CONE = 4.1;
/** Published PSLV heat shield length, 8.3 m. */
export const FAIRING_LEN = FAIRING_BARREL + FAIRING_CONE;

/**
 * Height of the spacecraft bus centre. Exported so the selection proxy is
 * derived from the same number as the mesh — they were two independent literals
 * and drifted 0.48 m apart the moment the payload was repositioned to fit
 * inside the ogive.
 */
export const SPACECRAFT_Y = PS4_TOP + 1.62;
/** Bus edge length. */
export const SPACECRAFT_SIZE = 0.9;

/**
 * Ogive heat shield profile — PSLV's payload fairing.
 *
 * Von Kármán (LV-Haack) contour. Near the base the radius falls off as t^0.75,
 * so uniform sampling wastes points on the straight part of the nose and puts a
 * visible shoulder right where the ogive leaves the barrel — the first step
 * used to drop the radius by 9% in one segment. Sampling as (i/segs)^1.8
 * clusters the points where the curve actually turns, and the profile now
 * starts at exactly the barrel radius so the join is continuous.
 */
export function shieldProfile() {
  const pts: THREE.Vector2[] = [];
  const segs = 72;
  pts.push(new THREE.Vector2(FAIRING_R, 0));
  pts.push(new THREE.Vector2(FAIRING_R, FAIRING_BARREL));
  for (let i = 1; i <= segs; i++) {
    const t = Math.pow(i / segs, 1.8);
    const theta = Math.acos(THREE.MathUtils.clamp(1 - 2 * t, -1, 1));
    const y = Math.sqrt(Math.max(0, (theta - Math.sin(2 * theta) / 2) / Math.PI));
    // 4 mm at the apex: small enough to read as a point at any zoom the camera
    // can reach, large enough to avoid degenerate lathe triangles at the tip.
    pts.push(
      new THREE.Vector2(
        Math.max(0.004, FAIRING_R * (1 - y)),
        FAIRING_BARREL + t * FAIRING_CONE,
      ),
    );
  }
  return pts;
}

function shieldGeometry() {
  return new THREE.LatheGeometry(shieldProfile(), 72);
}

/**
 * Raised seam where the two fairing halves meet, following the ogive all the
 * way to the apex.
 *
 * This was a single flat plate 3.24 m deep spanning y = 0..8 — sized for the
 * 3.2 m barrel, but the ogive has tapered to a 3 cm radius by y = 8, so the
 * plate stood proud of the cone and cut the nose off with a blunt angled face.
 */
function shieldSeamGeometry(sign: number) {
  const path = shieldProfile().map(
    (p) => new THREE.Vector3(0, p.y, sign * (p.x + 0.012)),
  );
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 96, 0.03, 6, false);
}

/* ------------------------------------------------------------- sub-assemblies */

/** Cable and pressurant raceway running the length of the core. */
function Raceway({ angle, top }: { angle: number; top: number }) {
  const x = Math.cos(angle) * (CORE_R + 0.12);
  const z = Math.sin(angle) * (CORE_R + 0.12);
  return (
    <group position={[x, 0, z]} rotation={[0, -angle, 0]}>
      <mesh position={[0, top / 2, 0]} castShadow>
        <boxGeometry args={[0.22, top, 0.5]} />
        <meshStandardMaterial color="#cbd0d6" metalness={0.6} roughness={0.55} />
      </mesh>
      {Array.from({ length: Math.floor(top / 2.4) }).map((_, i) => (
        <mesh key={i} position={[0.14, 1.6 + i * 2.4, 0]}>
          <boxGeometry args={[0.16, 0.1, 0.62]} />
          <meshStandardMaterial color="#6f767e" metalness={0.9} roughness={0.45} />
        </mesh>
      ))}
    </group>
  );
}

/** Structural stiffening rings, instanced. */
function StiffenerRings({ from, to, radius, count }: { from: number; to: number; radius: number; count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const done = useRef(false);
  useFrame(() => {
    if (done.current || !ref.current) return;
    for (let i = 0; i < count; i++) {
      dummy.position.set(0, from + ((to - from) * i) / Math.max(1, count - 1), 0);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
    done.current = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <torusGeometry args={[radius + 0.02, 0.035, 6, 40]} />
      <meshStandardMaterial color="#a8aeb6" metalness={0.9} roughness={0.5} />
    </instancedMesh>
  );
}

/**
 * One PSOM-XL strap-on motor. Hidden once the simulation reports it separated
 * — at which point the detached-hardware renderer takes it over, so it is
 * never simply deleted from the scene.
 */
function StrapOn({ index, engine }: { index: number; engine: SimulationEngine }) {
  const group = useRef<THREE.Group>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const angle = STRAP_ON_ANGLES[index]!;
  const bell = useMemo(() => bellGeometry(0.16, 0.42, 1.15), []);
  const metal = engineMetal();
  const id = `SOM${index + 1}`;

  useFrame(() => {
    const motor = engine.snapshot().motors.find((m) => m.id === id);
    if (group.current) {
      group.current.visible = !!motor && !motor.separated && engine.stack.has(id);
    }
    if (glow.current && motor) {
      const hot = motor.ignition;
      glow.current.opacity = hot;
      glow.current.color.setRGB(1, 0.6 + 0.32 * hot, 0.3 + 0.4 * hot);
    }
  });

  return (
    <group ref={group} position={[Math.cos(angle) * STRAP_ON_RING, 0, Math.sin(angle) * STRAP_ON_RING]}>
      {/* motor case */}
      <mesh position={[0, STRAP_ON_BASE + STRAP_ON_LEN / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[STRAP_ON_R, STRAP_ON_R, STRAP_ON_LEN, 40, 1, true]} />
        <meshStandardMaterial color="#e8eaec" metalness={0.35} roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      {/* forward ogive */}
      <mesh position={[0, STRAP_ON_BASE + STRAP_ON_LEN, 0]} castShadow>
        <coneGeometry args={[STRAP_ON_R, 1.5, 32]} />
        <meshStandardMaterial color="#e2e5e8" metalness={0.35} roughness={0.55} />
      </mesh>
      {/* aft skirt and nozzle */}
      <mesh position={[0, STRAP_ON_BASE - 0.35, 0]}>
        <cylinderGeometry args={[STRAP_ON_R, STRAP_ON_R * 0.8, 0.7, 28]} />
        <meshStandardMaterial map={metal} color="#585d63" metalness={0.9} roughness={0.45} />
      </mesh>
      <mesh geometry={bell} position={[0, STRAP_ON_BASE - 0.7, 0]} castShadow>
        <meshStandardMaterial map={metal} color="#6a6e73" metalness={0.95} roughness={0.38} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, STRAP_ON_BASE - 1.82, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.4, 20]} />
        <meshBasicMaterial ref={glow} color="#ff9a4d" transparent opacity={0} side={THREE.DoubleSide} />
      </mesh>
      {/* attachment struts to the core */}
      {[STRAP_ON_BASE + 1.2, STRAP_ON_BASE + STRAP_ON_LEN - 1.5].map((y) => (
        <mesh key={y} position={[-0.55, y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.07, 0.07, 0.7, 10]} />
          <meshStandardMaterial color="#8f959c" metalness={0.92} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/** The PS1 core motor with its single large nozzle. */
function CoreStage({ engine, hullMat }: { engine: SimulationEngine; hullMat: THREE.Material }) {
  const group = useRef<THREE.Group>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const bell = useMemo(() => bellGeometry(0.4, 1.05, 2.6), []);
  const metal = engineMetal();

  useFrame(() => {
    const motor = engine.snapshot().motors.find((m) => m.id === "PS1");
    if (group.current) group.current.visible = !!motor && !motor.separated && engine.stack.has("PS1");
    if (glow.current && motor) {
      glow.current.opacity = motor.ignition;
      glow.current.color.setRGB(1, 0.6 + 0.3 * motor.ignition, 0.3 + 0.4 * motor.ignition);
    }
  });

  return (
    <group ref={group}>
      <mesh position={[0, PS1_TOP / 2, 0]} material={hullMat} castShadow receiveShadow>
        <cylinderGeometry args={[CORE_R, CORE_R, PS1_TOP, 64, 1, true]} />
      </mesh>
      {/* thermal blanket band above the nozzle */}
      <mesh position={[0, 2.4, 0]}>
        <cylinderGeometry args={[CORE_R + 0.02, CORE_R + 0.02, 3.2, 48, 1, true]} />
        <meshStandardMaterial map={metal} color="#8c7a5c" metalness={0.5} roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      <StiffenerRings from={4} to={PS1_TOP - 1} radius={CORE_R} count={9} />
      {[0.5, 2.6, 3.7, 5.8].map((a) => (
        <Raceway key={a} angle={a} top={PS1_TOP - 1} />
      ))}
      {/* base heat shield and nozzle */}
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[CORE_R - 0.02, CORE_R - 0.2, 0.6, 48]} />
        <meshStandardMaterial map={metal} color="#3a3d41" metalness={0.9} roughness={0.55} />
      </mesh>
      <mesh geometry={bell} position={[0, -0.1, 0]} castShadow>
        <meshStandardMaterial map={metal} color="#6a6e73" metalness={0.95} roughness={0.36} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -2.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.02, 24]} />
        <meshBasicMaterial ref={glow} color="#ff9a4d" transparent opacity={0} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** PS2 — the liquid Vikas stage, with a visibly gimballing nozzle. */
function SecondStage({ engine, hullMat }: { engine: SimulationEngine; hullMat: THREE.Material }) {
  const group = useRef<THREE.Group>(null);
  const gimbal = useRef<THREE.Group>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const bell = useMemo(() => bellGeometry(0.22, 0.62, 1.5), []);
  const metal = engineMetal();
  const len = PS2_TOP - PS1_TOP;

  useFrame(() => {
    const motor = engine.snapshot().motors.find((m) => m.id === "PS2");
    if (group.current) group.current.visible = !!motor && !motor.separated && engine.stack.has("PS2");
    if (gimbal.current && motor) {
      gimbal.current.rotation.z = motor.gimbal;
      gimbal.current.rotation.x = motor.gimbal * 0.6;
    }
    if (glow.current && motor) glow.current.opacity = motor.ignition;
  });

  return (
    <group ref={group} position={[0, PS1_TOP, 0]}>
      {/* interstage truss between PS1 and PS2 */}
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[CORE_R + 0.01, CORE_R + 0.01, 1.2, 48, 1, true]} />
        <meshStandardMaterial map={metal} color="#4c5257" metalness={0.85} roughness={0.5} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, len / 2 + 0.6, 0]} material={hullMat} castShadow receiveShadow>
        <cylinderGeometry args={[CORE_R, CORE_R, len - 1.2, 64, 1, true]} />
      </mesh>
      <StiffenerRings from={2} to={len - 1} radius={CORE_R} count={5} />
      {[0.5, 3.7].map((a) => (
        <Raceway key={a} angle={a} top={len - 0.5} />
      ))}
      {/* Vikas engine */}
      <group ref={gimbal} position={[0, 0.2, 0]}>
        <mesh position={[0, -0.1, 0]}>
          <cylinderGeometry args={[0.24, 0.2, 0.5, 18]} />
          <meshStandardMaterial color="#5e5148" metalness={0.9} roughness={0.5} />
        </mesh>
        <mesh geometry={bell} position={[0, -0.35, 0]} castShadow>
          <meshStandardMaterial map={metal} color="#6a6e73" metalness={0.95} roughness={0.36} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -1.87, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.6, 20]} />
          <meshBasicMaterial ref={glow} color="#ffb066" transparent opacity={0} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {/* turbopump and feed lines */}
      {[0.45, -0.45].map((s, i) => (
        <mesh key={i} position={[s, 1.0, s * 0.4]} rotation={[0.2 * s, 0, -0.3 * s]}>
          <cylinderGeometry args={[0.09, 0.09, 1.2, 10]} />
          <meshStandardMaterial color="#b6bcc2" metalness={0.95} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

/** PS3 — the smaller-diameter solid third stage. */
function ThirdStage({ engine }: { engine: SimulationEngine }) {
  const group = useRef<THREE.Group>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const bell = useMemo(() => bellGeometry(0.14, 0.46, 1.1), []);
  const metal = engineMetal();
  const len = PS3_TOP - PS2_TOP;

  useFrame(() => {
    const motor = engine.snapshot().motors.find((m) => m.id === "PS3");
    if (group.current) group.current.visible = !!motor && !motor.separated && engine.stack.has("PS3");
    if (glow.current && motor) glow.current.opacity = motor.ignition;
  });

  return (
    <group ref={group} position={[0, PS2_TOP, 0]}>
      {/* conical adapter from the 2.8 m core down to the 2.0 m stage */}
      <mesh position={[0, -0.5, 0]}>
        <cylinderGeometry args={[1.0, CORE_R, 1.0, 48, 1, true]} />
        <meshStandardMaterial map={metal} color="#4c5257" metalness={0.85} roughness={0.5} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, len / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.0, 1.0, len, 48, 1, true]} />
        <meshStandardMaterial color="#e6e8ea" metalness={0.4} roughness={0.5} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={bell} position={[0, -0.35, 0]}>
        <meshStandardMaterial map={metal} color="#6a6e73" metalness={0.95} roughness={0.38} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -1.47, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.44, 18]} />
        <meshBasicMaterial ref={glow} color="#ffb066" transparent opacity={0} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** PS4, equipment bay and the Mangalyaan spacecraft inside the heat shield. */
function UpperAssembly({ engine }: { engine: SimulationEngine }) {
  const shieldRef = useRef<THREE.Group>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const wings = useRef<(THREE.Group | null)[]>([]);
  const deploy = useRef(0);
  const shield = useMemo(() => shieldGeometry(), []);
  const seams = useMemo(() => [shieldSeamGeometry(1), shieldSeamGeometry(-1)], []);
  const metal = engineMetal();
  const len = PS4_TOP - PS3_TOP;

  useFrame((_, dt) => {
    const snap = engine.snapshot();
    const shielded = engine.stack.has("SHIELD");
    if (shieldRef.current) shieldRef.current.visible = shielded;
    const ps4 = snap.motors.find((m) => m.id === "PS4");
    if (glow.current && ps4) glow.current.opacity = ps4.ignition * 0.8;

    // Solar wings stay folded against the bus until the fairing is gone. They
    // were drawn permanently deployed, spanning 4.3 m inside a 3.2 m shell —
    // so they stuck straight through the heat shield for the whole ascent.
    deploy.current = THREE.MathUtils.clamp(
      deploy.current + (shielded ? -dt : dt) * 0.45,
      0,
      1,
    );
    const k = deploy.current * deploy.current * (3 - 2 * deploy.current);
    wings.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.z = (i === 0 ? -1 : 1) * (Math.PI / 2) * (1 - k);
      // A real array is several panels that concertina; stowed, it is a short
      // thick stack against the bus, not a full-span wing folded upright — the
      // full span does not fit inside the ogive at this height.
      g.scale.x = THREE.MathUtils.lerp(0.42, 1, k);
    });
  });

  return (
    <group position={[0, PS3_TOP, 0]}>
      {/* PS4 stage body */}
      <mesh position={[0, len / 2, 0]} castShadow>
        <cylinderGeometry args={[CORE_R, CORE_R, len, 48, 1, true]} />
        <meshStandardMaterial color="#dfe2e5" metalness={0.45} roughness={0.5} side={THREE.DoubleSide} />
      </mesh>
      {/* twin PS4 engines */}
      {[-0.5, 0.5].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, -0.25, 0]}>
            <cylinderGeometry args={[0.12, 0.22, 0.5, 16]} />
            <meshStandardMaterial map={metal} color="#6a6e73" metalness={0.95} roughness={0.38} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, -0.55, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.5, 16]} />
        <meshBasicMaterial ref={glow} color="#8fd0ff" transparent opacity={0} side={THREE.DoubleSide} />
      </mesh>

      {/* equipment bay — kept inside the fairing's cylindrical section */}
      <mesh position={[0, len + 0.3, 0]} castShadow>
        <cylinderGeometry args={[CORE_R, CORE_R, 0.6, 48]} />
        <meshStandardMaterial color="#b9bec5" metalness={0.7} roughness={0.42} />
      </mesh>
      {/*
        Payload adapter. The bay used to run 1.2 m straight up at full stage
        diameter, which carried a 1.4 m radius into the ogive where the shell
        has closed to 1.13 m. Real vehicles taper from the stage interface down
        to the spacecraft's, which is both correct and what makes it fit.
      */}
      <mesh position={[0, len + 0.885, 0]} castShadow>
        <cylinderGeometry args={[0.5, CORE_R, 0.57, 48, 1, true]} />
        <meshStandardMaterial
          color="#aab0b8"
          metalness={0.75}
          roughness={0.45}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/*
        Mangalyaan: bus, solar wings, high-gain antenna.

        Sits just above the equipment bay, which puts it in the ogive where the
        shell is already closing in — so everything here is sized against the
        fairing radius at its own height rather than against the 3.2 m barrel.
      */}
      <group position={[0, SPACECRAFT_Y - PS3_TOP, 0]}>
        <mesh castShadow>
          <boxGeometry args={[SPACECRAFT_SIZE, SPACECRAFT_SIZE, SPACECRAFT_SIZE]} />
          <meshStandardMaterial color="#c9a227" metalness={0.85} roughness={0.35} />
        </mesh>
        {[-1, 1].map((s, i) => (
          // Hinged at the edge of the bus. Stowed, the array is a folded stack
          // held flat against the bus; deployed, it swings out to full span.
          <group
            key={s}
            ref={(g) => {
              wings.current[i] = g;
            }}
            position={[s * 0.42, 0, 0]}
          >
            <mesh position={[s * 0.8, 0, 0]} castShadow>
              <boxGeometry args={[1.6, 0.03, 0.7]} />
              <meshStandardMaterial color="#1b2f57" metalness={0.5} roughness={0.35} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.72, 0]} rotation={[Math.PI, 0, 0]}>
          <sphereGeometry args={[0.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2.6]} />
          <meshStandardMaterial color="#d8dbe0" metalness={0.6} roughness={0.4} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/*
        Heat shield — hidden the moment the simulation jettisons it.

        Seated so its apex lands on NOSE_TOP. It used to sit on top of PS4,
        which put the 8.3 m shield's tip at 47.98 m on a vehicle declared
        44.4 m tall — 3.6 m of overshoot, and it left PS4 outside the fairing
        when the real shield encloses it.
      */}
      <group ref={shieldRef} position={[0, NOSE_TOP - PS3_TOP - FAIRING_LEN, 0]}>
        <mesh geometry={shield} castShadow>
          <meshStandardMaterial color="#eef0f2" metalness={0.3} roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {/* longitudinal split line, hugging the contour on both sides */}
        {seams.map((g, i) => (
          <mesh key={i} geometry={g} castShadow>
            <meshStandardMaterial color="#7b8188" metalness={0.8} roughness={0.5} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ vehicle */

export function PSLV({ engine }: { engine: SimulationEngine }) {
  const albedo = hullAlbedo();
  const rough = hullRoughness();

  const hullMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      map: albedo,
      roughnessMap: rough,
      color: new THREE.Color("#eceef0"),
      metalness: 0.38,
      roughness: 0.52,
      envMapIntensity: 1.1,
    });
    albedo.repeat.set(2, 3);
    rough.repeat.set(2, 3);
    return m;
  }, [albedo, rough]);

  return (
    <group>
      <CoreStage engine={engine} hullMat={hullMat} />
      {STRAP_ON_ANGLES.map((_, i) => (
        <StrapOn key={i} index={i} engine={engine} />
      ))}
      <SecondStage engine={engine} hullMat={hullMat} />
      <ThirdStage engine={engine} />
      <UpperAssembly engine={engine} />
    </group>
  );
}
