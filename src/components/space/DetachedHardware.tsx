import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { engineMetal } from "./textures";
import { CORE_R, STRAP_ON_LEN, STRAP_ON_R } from "./PSLV";
import type { SimulationEngine } from "@/sim/engine";

/**
 * Separated hardware (spec §20–22).
 *
 * Nothing is ever deleted when it separates. Each body keeps its own state
 * vector in the simulation and is drawn here on its real trajectory, tumbling,
 * for the rest of the flight — strap-on motors, spent stages and both heat
 * shield halves.
 *
 * Separation is the most interesting thing that happens in the flight and it is
 * over in about two seconds, so it gets the detail: the pyro flash at the joint,
 * the retro motors that physically push the hardware clear, frost and debris
 * shaken off the interstage, and re-entry heating on whatever comes back down.
 */

const MAX_BODIES = 12;

/** Seconds of retro-motor burn after a body lets go. */
const RETRO_BURN = 0.85;
/** Seconds the pyro flash stays visible. */
const FLASH_TIME = 0.34;

/**
 * Heat shield half.
 *
 * The fairing is a 3.2 m ogive, so a half-shell of it is a lathe of the ogive
 * profile swept through π — not a plain half-cylinder, which read as a piece of
 * pipe rather than the nose of the vehicle.
 */
function shieldHalfGeometry() {
  const pts: THREE.Vector2[] = [];
  const rBase = 1.6;
  const cylinder = 4.2;
  const cone = 4.1;
  const segs = 26;
  pts.push(new THREE.Vector2(rBase, -cylinder / 2 - cone / 2));
  pts.push(new THREE.Vector2(rBase, cylinder - cylinder / 2 - cone / 2));
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const theta = Math.acos(1 - 2 * t);
    const y = Math.sqrt((theta - Math.sin(2 * theta) / 2) / Math.PI);
    pts.push(
      new THREE.Vector2(Math.max(0.02, rBase * (1 - y)), cylinder + t * cone - cylinder / 2 - cone / 2),
    );
  }
  return new THREE.LatheGeometry(pts, 28, 0, Math.PI);
}

/** Lathe bell for the spent stage's engine. */
function bellGeometry(rThroat: number, rExit: number, len: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    pts.push(new THREE.Vector2(rThroat + (rExit - rThroat) * Math.pow(t, 0.62), -t * len));
  }
  return new THREE.LatheGeometry(pts, 28);
}

/** Short, bright cone for a retro/ullage motor firing. */
function retroGeometry() {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    pts.push(new THREE.Vector2(Math.max(0.02, 0.16 * (1 + t * 2.6) * (1 - t * 0.55)), -t * 5.2));
  }
  return new THREE.LatheGeometry(pts, 16);
}

function BodyMesh({ index, engine }: { index: number; engine: SimulationEngine }) {
  const group = useRef<THREE.Group>(null);
  const strapOn = useRef<THREE.Group>(null);
  const stage = useRef<THREE.Group>(null);
  const fairing = useRef<THREE.Group>(null);
  const retros = useRef<THREE.Group>(null);
  const flash = useRef<THREE.Mesh>(null);
  const flashLight = useRef<THREE.PointLight>(null);
  const debris = useRef<THREE.Points>(null);
  const heat = useRef<THREE.Mesh>(null);
  const metal = engineMetal();

  const shieldGeo = useMemo(() => shieldHalfGeometry(), []);
  const bellGeo = useMemo(() => bellGeometry(0.4, 1.05, 2.4), []);
  const retroGeo = useMemo(() => retroGeometry(), []);

  const retroMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#ffd9a8",
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const flashMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#fff3d6",
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );
  const heatMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#ff7a2e",
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );

  // Frost and insulation shaken off the joint. Fixed random directions, scaled
  // out over the first second so it reads as a burst rather than a cloud.
  const debrisGeo = useMemo(() => {
    const n = 90;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const r = 0.4 + Math.random() * 1.6;
      p[i * 3] = Math.sin(b) * Math.cos(a) * r;
      p[i * 3 + 1] = Math.cos(b) * r * 0.7;
      p[i * 3 + 2] = Math.sin(b) * Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    return g;
  }, []);
  const debrisMat = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: "#cfd8e4",
        size: 0.22,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  useFrame(() => {
    const snap = engine.snapshot();
    const body = snap.bodies[index];
    const g = group.current;
    if (!g) return;

    if (!body) {
      g.visible = false;
      return;
    }

    g.visible = true;
    // The scene renders the vehicle at the origin with the world translated
    // beneath it, so detached hardware is drawn relative to the vehicle.
    const s = snap.telemetry;
    g.position.set(body.x - s.downrange, body.y - s.altitude, body.z);
    g.rotation.set(body.tumble * 0.6, body.tumble, body.rot);

    if (strapOn.current) strapOn.current.visible = body.kind === "STRAP_ON";
    if (stage.current) stage.current.visible = body.kind === "STAGE";
    if (fairing.current) fairing.current.visible = body.kind === "FAIRING";

    const age = s.missionTime - body.separatedAt;

    // --- pyro flash at the joint ----------------------------------------
    const fk = Math.max(0, 1 - age / FLASH_TIME);
    const flashK = fk * fk;
    flashMat.opacity = flashK * 0.9;
    if (flash.current) {
      flash.current.visible = flashK > 0.01;
      flash.current.scale.setScalar(1 + (1 - flashK) * 7);
    }
    if (flashLight.current) flashLight.current.intensity = flashK * 4200;

    // --- retro motors ----------------------------------------------------
    // These are what physically push the hardware clear, so they fire along the
    // body's own axis for the first fraction of a second.
    const rk = Math.max(0, 1 - age / RETRO_BURN);
    retroMat.opacity = Math.pow(rk, 0.6) * 0.85;
    if (retros.current) {
      retros.current.visible = rk > 0.02;
      retros.current.scale.setScalar(0.55 + rk * 0.75);
    }

    // --- shed debris -----------------------------------------------------
    const dk = Math.max(0, 1 - age / 1.6);
    debrisMat.opacity = dk * 0.7;
    if (debris.current) {
      debris.current.visible = dk > 0.02;
      debris.current.scale.setScalar(1 + (1 - dk) * 9);
    }

    // --- re-entry heating -------------------------------------------------
    // The simulation already flags bodies that are back in measurable air on
    // the way down; this is that flag made visible.
    const reentry = body.status === "REENTRY" ? 1 : 0;
    heatMat.opacity = reentry * 0.55;
    if (heat.current) heat.current.visible = reentry > 0;
  });

  return (
    <group ref={group} visible={false}>
      {/* spent strap-on motor */}
      <group ref={strapOn}>
        <mesh castShadow>
          <cylinderGeometry args={[STRAP_ON_R, STRAP_ON_R, STRAP_ON_LEN, 24, 1, true]} />
          <meshStandardMaterial
            color="#d8dade"
            metalness={0.4}
            roughness={0.6}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, STRAP_ON_LEN / 2, 0]}>
          <coneGeometry args={[STRAP_ON_R, 1.5, 20]} />
          <meshStandardMaterial color="#d2d5d9" metalness={0.4} roughness={0.6} />
        </mesh>
        <mesh position={[0, -STRAP_ON_LEN / 2 - 0.5, 0]}>
          <cylinderGeometry args={[0.16, 0.42, 1.1, 18, 1, true]} />
          <meshStandardMaterial
            map={metal}
            color="#5c6167"
            metalness={0.9}
            roughness={0.45}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* spent stage: barrel, interstage ring and a scorched engine bell */}
      <group ref={stage}>
        <mesh castShadow>
          <cylinderGeometry args={[CORE_R, CORE_R, 12, 32, 1, true]} />
          <meshStandardMaterial
            map={metal}
            color="#9aa0a6"
            metalness={0.7}
            roughness={0.55}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* torn interstage collar at the separation plane */}
        <mesh position={[0, 6, 0]}>
          <cylinderGeometry args={[CORE_R * 1.02, CORE_R * 1.02, 1.1, 32, 1, true]} />
          <meshStandardMaterial
            map={metal}
            color="#4a4f55"
            metalness={0.85}
            roughness={0.5}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh geometry={bellGeo} position={[0, -6.0, 0]}>
          <meshStandardMaterial
            map={metal}
            color="#4e5359"
            metalness={0.92}
            roughness={0.42}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* heat shield half — real ogive profile, swept through π */}
      <group ref={fairing}>
        <mesh geometry={shieldGeo} castShadow>
          <meshStandardMaterial
            color="#e8eaed"
            metalness={0.3}
            roughness={0.5}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* retro / ullage motors pushing the hardware clear */}
      <group ref={retros} visible={false}>
        {[0, Math.PI * 0.66, Math.PI * 1.33].map((a, i) => (
          <mesh
            key={i}
            geometry={retroGeo}
            material={retroMat}
            position={[Math.cos(a) * 0.9, 2.2, Math.sin(a) * 0.9]}
            rotation={[Math.PI, 0, 0]}
          />
        ))}
      </group>

      {/* pyrotechnic flash at the joint */}
      <mesh ref={flash} material={flashMat} visible={false}>
        <sphereGeometry args={[0.9, 16, 12]} />
      </mesh>
      <pointLight ref={flashLight} intensity={0} distance={220} decay={2} color="#ffdca8" />

      {/* frost and insulation shaken off the interstage */}
      <points ref={debris} geometry={debrisGeo} material={debrisMat} visible={false} />

      {/* re-entry heating on the way back down */}
      <mesh ref={heat} material={heatMat} visible={false}>
        <sphereGeometry args={[8, 16, 12]} />
      </mesh>
    </group>
  );
}

export function DetachedHardware({ engine }: { engine: SimulationEngine }) {
  return (
    <group>
      {Array.from({ length: MAX_BODIES }).map((_, i) => (
        <BodyMesh key={i} index={i} engine={engine} />
      ))}
    </group>
  );
}
