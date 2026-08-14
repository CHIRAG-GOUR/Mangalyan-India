import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { hullAlbedo, hullRoughness, engineMetal } from "./textures";
import type { LaunchSimulation } from "@/sim/simulation";

export const R = 4.5; // core radius
export const S1_TOP = 70;
export const INTERSTAGE_TOP = 74.5;
export const S2_TOP = 104;
export const NOSE_TOP = 118;

/** Engine bell centres in the engine plane — 3 / 6 / 12 rings, 21 total. */
export function engineLayout(): { x: number; z: number; ring: number }[] {
  const out: { x: number; z: number; ring: number }[] = [];
  const rings: [number, number, number][] = [
    [3, 1.35, 0],
    [6, 2.85, 1],
    [12, 3.95, 2],
  ];
  for (const [count, radius, ring] of rings) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (ring === 1 ? 0.26 : 0);
      out.push({ x: Math.cos(a) * radius, z: Math.sin(a) * radius, ring });
    }
  }
  return out;
}

export const ENGINES = engineLayout();

function bellGeometry(rThroat = 0.28, rExit = 1.02, len = 3.1, segs = 26) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // bell contour: rapid expansion then parabolic
    const r = rThroat + (rExit - rThroat) * Math.pow(t, 0.62);
    pts.push(new THREE.Vector2(r, -t * len));
  }
  return new THREE.LatheGeometry(pts, 40);
}

function noseGeometry() {
  const pts: THREE.Vector2[] = [];
  const len = NOSE_TOP - S2_TOP;
  const segs = 40;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // von Karman-ish ogive
    const theta = Math.acos(1 - 2 * t);
    const y = Math.sqrt((theta - Math.sin(2 * theta) / 2) / Math.PI);
    pts.push(new THREE.Vector2(R * (1 - y) + 0.02, t * len));
  }
  pts.reverse();
  return new THREE.LatheGeometry(
    pts.map((p) => new THREE.Vector2(Math.max(0.02, p.x), p.y)),
    64,
  );
}

/** Small repeated hardware, batched into instanced meshes. */
function Fasteners({ count = 700 }: { count?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useMemo(() => {
    const m = ref.current;
    if (!m) return;
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const filled = useRef(false);
  useFrame(() => {
    if (filled.current || !ref.current) return;
    for (let i = 0; i < count; i++) {
      const y = 2 + Math.random() * (S2_TOP - 4);
      const a = Math.random() * Math.PI * 2;
      dummy.position.set(Math.cos(a) * (R + 0.03), y, Math.sin(a) * (R + 0.03));
      dummy.rotation.set(0, -a, Math.PI / 2);
      const s = 0.5 + Math.random() * 0.8;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
    filled.current = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} castShadow={false}>
      <cylinderGeometry args={[0.07, 0.07, 0.05, 6]} />
      <meshStandardMaterial color="#8d949c" metalness={0.95} roughness={0.42} />
    </instancedMesh>
  );
}

function StringerRings() {
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = 34;
  const done = useRef(false);
  useFrame(() => {
    if (done.current || !ref.current) return;
    for (let i = 0; i < count; i++) {
      dummy.position.set(0, 3 + i * 2.9, 0);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
    done.current = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <torusGeometry args={[R + 0.05, 0.075, 6, 56]} />
      <meshStandardMaterial color="#9ba2aa" metalness={0.9} roughness={0.5} />
    </instancedMesh>
  );
}

/** Cable/plumbing raceway running the length of the vehicle. */
function Raceway({ angle }: { angle: number }) {
  const x = Math.cos(angle) * (R + 0.34);
  const z = Math.sin(angle) * (R + 0.34);
  return (
    <group position={[x, 0, z]} rotation={[0, -angle, 0]}>
      <mesh position={[0, S1_TOP / 2, 0]} castShadow>
        <boxGeometry args={[0.7, S1_TOP, 1.5]} />
        <meshStandardMaterial color="#c9ccd1" metalness={0.6} roughness={0.55} />
      </mesh>
      <mesh position={[0.32, (S2_TOP + INTERSTAGE_TOP) / 2, 0]} castShadow>
        <boxGeometry args={[0.42, S2_TOP - INTERSTAGE_TOP, 1.05]} />
        <meshStandardMaterial color="#c2c6cc" metalness={0.6} roughness={0.55} />
      </mesh>
      {/* external pressurant lines */}
      {[-0.45, 0.45].map((o) => (
        <mesh key={o} position={[0.42, S1_TOP / 2, o]} castShadow>
          <cylinderGeometry args={[0.13, 0.13, S1_TOP - 2, 12]} />
          <meshStandardMaterial color="#adb4bc" metalness={0.95} roughness={0.28} />
        </mesh>
      ))}
      {/* clamps */}
      {Array.from({ length: 22 }).map((_, i) => (
        <mesh key={i} position={[0.42, 4 + i * 3, 0]}>
          <boxGeometry args={[0.5, 0.22, 1.4]} />
          <meshStandardMaterial color="#6f767e" metalness={0.9} roughness={0.45} />
        </mesh>
      ))}
    </group>
  );
}

function GridFin({ angle }: { angle: number }) {
  const x = Math.cos(angle) * (R + 0.1);
  const z = Math.sin(angle) * (R + 0.1);
  const bars = 7;
  return (
    <group position={[x, S1_TOP - 6.5, z]} rotation={[0, -angle, 0]}>
      <mesh position={[0.8, 0, 0]}>
        <boxGeometry args={[1.8, 3.6, 5.4]} />
        <meshStandardMaterial color="#3c4045" metalness={0.85} roughness={0.55} transparent opacity={0.25} />
      </mesh>
      {Array.from({ length: bars }).map((_, i) => (
        <mesh key={`h${i}`} position={[0.8, -1.7 + (i * 3.4) / (bars - 1), 0]}>
          <boxGeometry args={[1.8, 0.09, 5.4]} />
          <meshStandardMaterial color="#585f66" metalness={0.9} roughness={0.4} />
        </mesh>
      ))}
      {Array.from({ length: 9 }).map((_, i) => (
        <mesh key={`v${i}`} position={[0.8, 0, -2.6 + (i * 5.2) / 8]}>
          <boxGeometry args={[1.8, 3.5, 0.09]} />
          <meshStandardMaterial color="#585f66" metalness={0.9} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0.1, 0, 0]}>
        <boxGeometry args={[0.6, 1.4, 1.4]} />
        <meshStandardMaterial color="#2f3337" metalness={0.9} roughness={0.5} />
      </mesh>
    </group>
  );
}

function RcsPod({ angle, y }: { angle: number; y: number }) {
  const x = Math.cos(angle) * R;
  const z = Math.sin(angle) * R;
  return (
    <group position={[x, y, z]} rotation={[0, -angle, 0]}>
      <mesh castShadow>
        <boxGeometry args={[0.55, 1.1, 1.6]} />
        <meshStandardMaterial color="#b9bec5" metalness={0.7} roughness={0.45} />
      </mesh>
      {[-0.42, 0.42].map((o) => (
        <mesh key={o} position={[0.34, 0, o]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.09, 0.14, 0.35, 12]} />
          <meshStandardMaterial color="#1d1f22" metalness={0.6} roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

function SingleEngine({
  x,
  z,
  index,
  sim,
}: {
  x: number;
  z: number;
  index: number;
  sim: LaunchSimulation;
}) {
  const gimbal = useRef<THREE.Group>(null);
  const bell = useMemo(() => bellGeometry(), []);
  const glowRef = useRef<THREE.MeshBasicMaterial>(null);
  const metal = engineMetal();

  useFrame(() => {
    const e = sim.s.engines[index];
    if (!e) return;
    if (gimbal.current) {
      gimbal.current.rotation.z = e.gimbal * Math.cos(index);
      gimbal.current.rotation.x = e.gimbal * Math.sin(index);
    }
    if (glowRef.current) {
      const hot = Math.min(1, e.chamber / 300) * sim.s.plume;
      glowRef.current.opacity = hot;
      glowRef.current.color.setRGB(1, 0.62 + 0.3 * hot, 0.34 + 0.4 * hot);
    }
  });

  return (
    <group position={[x, 0, z]}>
      {/* thrust mount */}
      <mesh position={[0, 0.7, 0]}>
        <cylinderGeometry args={[0.55, 0.42, 1.4, 14]} />
        <meshStandardMaterial map={metal} color="#7d8288" metalness={0.95} roughness={0.42} />
      </mesh>
      {/* turbopump assembly */}
      <mesh position={[0.55, 0.55, 0.2]} rotation={[0.2, 0, 0.3]}>
        <cylinderGeometry args={[0.28, 0.3, 0.8, 14]} />
        <meshStandardMaterial color="#9aa0a6" metalness={0.98} roughness={0.25} />
      </mesh>
      <mesh position={[-0.5, 0.5, -0.25]} rotation={[-0.15, 0, -0.28]}>
        <cylinderGeometry args={[0.24, 0.26, 0.7, 14]} />
        <meshStandardMaterial color="#8b9096" metalness={0.98} roughness={0.3} />
      </mesh>
      {/* propellant feed lines */}
      {[0.5, -0.5].map((s, i) => (
        <mesh key={i} position={[s * 0.62, 1.2, s * 0.28]} rotation={[0.35 * s, 0, -0.5 * s]}>
          <cylinderGeometry args={[0.13, 0.13, 1.6, 10]} />
          <meshStandardMaterial color="#b6bcc2" metalness={0.95} roughness={0.3} />
        </mesh>
      ))}
      <group ref={gimbal}>
        {/* combustion chamber */}
        <mesh position={[0, -0.15, 0]}>
          <cylinderGeometry args={[0.32, 0.28, 0.7, 20]} />
          <meshStandardMaterial color="#5e5148" metalness={0.9} roughness={0.5} />
        </mesh>
        {/* regenerative cooling wrap */}
        <mesh position={[0, -0.15, 0]}>
          <torusGeometry args={[0.34, 0.05, 6, 24]} />
          <meshStandardMaterial color="#c8ccd0" metalness={0.98} roughness={0.22} />
        </mesh>
        {/* nozzle */}
        <mesh geometry={bell} position={[0, -0.5, 0]} castShadow>
          <meshStandardMaterial
            map={metal}
            color="#6a6e73"
            metalness={0.95}
            roughness={0.36}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* nozzle interior heat glow */}
        <mesh position={[0, -3.45, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.0, 24]} />
          <meshBasicMaterial ref={glowRef} color="#ff9a4d" transparent opacity={0} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

export function Rocket({ sim }: { sim: LaunchSimulation }) {
  const albedo = hullAlbedo();
  const rough = hullRoughness();
  const metal = engineMetal();
  const nose = useMemo(() => noseGeometry(), []);

  const hullMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      map: albedo,
      roughnessMap: rough,
      color: new THREE.Color("#e9ebee"),
      metalness: 0.42,
      roughness: 0.55,
      envMapIntensity: 1.1,
    });
    albedo.repeat.set(3, 4);
    rough.repeat.set(3, 4);
    return m;
  }, [albedo, rough]);

  const stripeRef = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (stripeRef.current) {
      // pad service lighting strobe on the vehicle beacons
      const b = Math.sin(clock.elapsedTime * 3.2) > 0.72 ? 1 : 0.05;
      stripeRef.current.emissiveIntensity = b * 4;
    }
  });

  return (
    <group>
      {/* ---------- STAGE 1 ---------- */}
      <mesh position={[0, S1_TOP / 2, 0]} material={hullMat} castShadow receiveShadow>
        <cylinderGeometry args={[R, R, S1_TOP, 96, 1, true]} />
      </mesh>
      {/* internal tank dome shading band */}
      <mesh position={[0, 40, 0]}>
        <cylinderGeometry args={[R + 0.012, R + 0.012, 1.2, 64, 1, true]} />
        <meshStandardMaterial color="#3b4046" metalness={0.7} roughness={0.5} side={THREE.DoubleSide} />
      </mesh>
      {/* thermal protection blanket band above engines */}
      <mesh position={[0, 7, 0]}>
        <cylinderGeometry args={[R + 0.03, R + 0.03, 8, 64, 1, true]} />
        <meshStandardMaterial map={metal} color="#8c7a5c" metalness={0.55} roughness={0.85} side={THREE.DoubleSide} />
      </mesh>

      <StringerRings />
      <Fasteners />
      {[0.35, 2.1, 3.9, 5.2].map((a) => (
        <Raceway key={a} angle={a} />
      ))}
      {[0.8, 2.4, 3.95, 5.5].map((a) => (
        <GridFin key={a} angle={a} />
      ))}
      {[0.5, 1.9, 3.4, 4.9].map((a) => (
        <RcsPod key={a} angle={a} y={S2_TOP - 8} />
      ))}
      {[1.2, 4.3].map((a) => (
        <RcsPod key={`b${a}`} angle={a} y={S1_TOP - 16} />
      ))}

      {/* umbilical / quick-disconnect plates */}
      {[
        [1.55, 12],
        [1.55, 44],
        [1.55, 62],
        [1.55, 86],
      ].map(([a, y], i) => (
        <group key={i} position={[Math.cos(a!) * (R + 0.1), y!, Math.sin(a!) * (R + 0.1)]} rotation={[0, -a!, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.5, 2.6, 3.2]} />
            <meshStandardMaterial color="#8f959c" metalness={0.85} roughness={0.4} />
          </mesh>
          <mesh position={[0.32, 0, 0]}>
            <boxGeometry args={[0.2, 2.0, 2.6]} />
            <meshStandardMaterial color="#26292d" metalness={0.5} roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* ---------- INTERSTAGE ---------- */}
      <mesh position={[0, (S1_TOP + INTERSTAGE_TOP) / 2, 0]} castShadow>
        <cylinderGeometry args={[R + 0.02, R + 0.02, INTERSTAGE_TOP - S1_TOP, 96, 1, true]} />
        <meshStandardMaterial map={metal} color="#4c5257" metalness={0.85} roughness={0.5} side={THREE.DoubleSide} />
      </mesh>
      {/* separation ring + pushers */}
      <mesh position={[0, S1_TOP + 0.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[R + 0.1, 0.16, 8, 64]} />
        <meshStandardMaterial color="#b2b8bf" metalness={0.95} roughness={0.3} />
      </mesh>

      {/* ---------- STAGE 2 ---------- */}
      <mesh position={[0, (INTERSTAGE_TOP + S2_TOP) / 2, 0]} material={hullMat} castShadow receiveShadow>
        <cylinderGeometry args={[R, R, S2_TOP - INTERSTAGE_TOP, 96, 1, true]} />
      </mesh>
      {/* ---------- FAIRING / NOSE ---------- */}
      <mesh geometry={nose} position={[0, S2_TOP, 0]} material={hullMat} castShadow />
      {/* fairing split line */}
      <mesh position={[0, S2_TOP + 6.5, 0]} rotation={[0, 0, 0]}>
        <boxGeometry args={[0.06, 13, R * 1.35]} />
        <meshStandardMaterial color="#7b8188" metalness={0.8} roughness={0.5} />
      </mesh>
      {/* nose beacon */}
      <mesh position={[0, NOSE_TOP + 0.4, 0]}>
        <sphereGeometry args={[0.22, 16, 16]} />
        <meshStandardMaterial ref={stripeRef} color="#ff3b30" emissive="#ff3b30" emissiveIntensity={2} />
      </mesh>

      {/* ---------- ENGINE SECTION ---------- */}
      {/* thrust structure / base heat shield */}
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[R - 0.05, R - 0.35, 0.4, 64]} />
        <meshStandardMaterial map={metal} color="#3a3d41" metalness={0.9} roughness={0.55} />
      </mesh>
      {/* skirt */}
      <mesh position={[0, 1.6, 0]} castShadow>
        <cylinderGeometry args={[R, R + 0.15, 3, 96, 1, true]} />
        <meshStandardMaterial map={metal} color="#575c62" metalness={0.9} roughness={0.45} side={THREE.DoubleSide} />
      </mesh>
      {/* manifold ring plumbing */}
      {[0.9, 1.9].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[3.6, 0.16, 8, 48]} />
          <meshStandardMaterial color="#aab0b7" metalness={0.97} roughness={0.26} />
        </mesh>
      ))}
      {ENGINES.map((e, i) => (
        <SingleEngine key={i} x={e.x} z={e.z} index={i} sim={sim} />
      ))}
    </group>
  );
}
