import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { BoxBatch, CylBatch, type Xform } from "./instancing";
import { concrete, engineMetal } from "./textures";
import type { SimulationEngine } from "@/sim/engine";

const TOWER_X = -23;
const TOWER_H = 146;
const HALF = 6.5;

/** Structural steel lattice: columns, ring beams, K-bracing, floor plates. */
function TowerStructure() {
  const items = useMemo<Xform[]>(() => {
    const out: Xform[] = [];
    const corners: [number, number][] = [
      [-HALF, -HALF],
      [HALF, -HALF],
      [HALF, HALF],
      [-HALF, HALF],
    ];
    // main columns
    for (const [x, z] of corners) {
      out.push({ p: [x, TOWER_H / 2, z], s: [1.5, TOWER_H, 1.5] });
      out.push({ p: [x * 0.42, TOWER_H / 2, z * 0.42], s: [0.8, TOWER_H, 0.8] });
    }
    const levels = Math.floor(TOWER_H / 6);
    for (let l = 0; l <= levels; l++) {
      const y = l * 6;
      // ring beams
      out.push({ p: [0, y, -HALF], s: [HALF * 2, 0.7, 0.7] });
      out.push({ p: [0, y, HALF], s: [HALF * 2, 0.7, 0.7] });
      out.push({ p: [-HALF, y, 0], s: [0.7, 0.7, HALF * 2] });
      out.push({ p: [HALF, y, 0], s: [0.7, 0.7, HALF * 2] });
      // diagonals on all four faces, alternating direction
      if (l < levels) {
        const dir = l % 2 === 0 ? 1 : -1;
        const len = Math.hypot(HALF * 2, 6);
        const ang = Math.atan2(6, HALF * 2) * dir;
        out.push({ p: [0, y + 3, -HALF], s: [len, 0.45, 0.45], r: [0, 0, ang] });
        out.push({ p: [0, y + 3, HALF], s: [len, 0.45, 0.45], r: [0, 0, -ang] });
        out.push({ p: [-HALF, y + 3, 0], s: [0.45, 0.45, len], r: [ang, 0, 0] });
        out.push({ p: [HALF, y + 3, 0], s: [0.45, 0.45, len], r: [-ang, 0, 0] });
      }
      // grating platforms every other level
      if (l % 2 === 0 && l > 0) {
        out.push({ p: [0, y + 0.4, 0], s: [HALF * 2 + 1.6, 0.18, HALF * 2 + 1.6] });
        // handrails
        out.push({ p: [0, y + 1.6, -HALF - 0.8], s: [HALF * 2 + 1.6, 0.09, 0.09] });
        out.push({ p: [0, y + 1.6, HALF + 0.8], s: [HALF * 2 + 1.6, 0.09, 0.09] });
        out.push({ p: [-HALF - 0.8, y + 1.6, 0], s: [0.09, 0.09, HALF * 2 + 1.6] });
        out.push({ p: [HALF + 0.8, y + 1.6, 0], s: [0.09, 0.09, HALF * 2 + 1.6] });
      }
      // stair stringers
      out.push({ p: [HALF + 1.4, y + 3, 0], s: [2.4, 0.16, 0.5], r: [0, 0, 0.62] });
    }
    return out;
  }, []);

  const rails = useMemo<Xform[]>(() => {
    // vertical elevator guide rails + counterweight track
    const out: Xform[] = [];
    out.push({ p: [-HALF - 1.3, TOWER_H / 2, -2.4], s: [0.5, TOWER_H, 0.5] });
    out.push({ p: [-HALF - 1.3, TOWER_H / 2, 2.4], s: [0.5, TOWER_H, 0.5] });
    for (let i = 0; i < 90; i++) out.push({ p: [-HALF - 1.3, i * 1.6, 0], s: [0.3, 0.1, 4.8] });
    return out;
  }, []);

  return (
    <group position={[TOWER_X, 0, 0]}>
      <BoxBatch items={items} color="#5c6268" metalness={0.9} roughness={0.52} castShadow />
      <BoxBatch items={rails} color="#43484d" metalness={0.95} roughness={0.4} />
      {/* elevator car */}
      <Elevator />
      {/* lightning mast */}
      <mesh position={[0, TOWER_H + 22, 0]}>
        <cylinderGeometry args={[0.28, 0.6, 44, 10]} />
        <meshStandardMaterial color="#4c5257" metalness={0.9} roughness={0.5} />
      </mesh>
      <mesh position={[0, TOWER_H + 44.5, 0]}>
        <sphereGeometry args={[0.5, 12, 12]} />
        <meshStandardMaterial color="#ff2d20" emissive="#ff2d20" emissiveIntensity={3} />
      </mesh>
    </group>
  );
}

function Elevator() {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.elapsedTime * 0.06;
    ref.current.position.y = 20 + 55 * (0.5 + 0.5 * Math.sin(t));
  });
  return (
    <group ref={ref} position={[-HALF - 2.6, 30, 0]}>
      <mesh castShadow>
        <boxGeometry args={[2.6, 3.4, 4.4]} />
        <meshStandardMaterial color="#787f86" metalness={0.7} roughness={0.5} />
      </mesh>
      <pointLight position={[0, 0, 0]} color="#cfe3ff" intensity={12} distance={22} decay={2} />
    </group>
  );
}

/** Retractable service arms + crew access arm with white room. */
function ServiceArms({ engine }: { engine: SimulationEngine }) {
  const arms = [14, 30, 46, 58, 68, 84] as const;
  const groups = useRef<(THREE.Group | null)[]>([]);
  const crew = useRef<THREE.Group>(null);
  useFrame(() => {
    const t = engine.snapshot().telemetry.missionTime - 10;
    // arms retract during terminal count, staggered
    groups.current.forEach((g, i) => {
      if (!g) return;
      const retractAt = -18 + i * 1.2;
      const k = THREE.MathUtils.clamp((t - retractAt) / 3.5, 0, 1);
      g.rotation.y = -k * 1.5;
    });
    if (crew.current) {
      const k = THREE.MathUtils.clamp((t + 26) / 6, 0, 1);
      crew.current.rotation.y = -k * 1.75;
    }
  });
  return (
    <group position={[TOWER_X + HALF, 0, 0]}>
      {arms.map((y, i) => (
        <group
          key={y}
          position={[0, y, 0]}
          ref={(el) => {
            groups.current[i] = el;
          }}
        >
          <mesh position={[7.5, 0, 0]} castShadow>
            <boxGeometry args={[15, 1.1, 2.2]} />
            <meshStandardMaterial color="#606870" metalness={0.9} roughness={0.5} />
          </mesh>
          <mesh position={[7.5, 1.1, 0]}>
            <boxGeometry args={[14, 0.1, 2.6]} />
            <meshStandardMaterial color="#4b5158" metalness={0.85} roughness={0.6} />
          </mesh>
          {/* umbilical head + hoses */}
          <mesh position={[15.6, 0.2, 0]} castShadow>
            <boxGeometry args={[1.6, 2.4, 2.8]} />
            <meshStandardMaterial color="#9aa1a8" metalness={0.9} roughness={0.35} />
          </mesh>
          <CylBatch
            items={[
              { p: [8, -0.9, 0.7], s: [0.5, 15, 0.5], r: [0, 0, Math.PI / 2] },
              { p: [8, -0.9, -0.7], s: [0.36, 15, 0.36], r: [0, 0, Math.PI / 2] },
              { p: [8, -1.5, 0], s: [0.28, 15, 0.28], r: [0, 0, Math.PI / 2] },
            ]}
            color="#b3b9c0"
          />
          <pointLight position={[13, 1.5, 0]} color="#ffcf8a" intensity={9} distance={26} decay={2} />
        </group>
      ))}
      {/* crew access arm + white room */}
      <group position={[0, 96, 0]} ref={crew}>
        <mesh position={[8, 0, 0]} castShadow>
          <boxGeometry args={[16, 2.6, 3.4]} />
          <meshStandardMaterial color="#c8ccd0" metalness={0.4} roughness={0.6} />
        </mesh>
        <mesh position={[16.6, 0.4, 0]} castShadow>
          <boxGeometry args={[3.2, 4.6, 4.6]} />
          <meshStandardMaterial color="#dfe3e7" metalness={0.3} roughness={0.55} />
        </mesh>
        <pointLight position={[15, 1, 0]} color="#e8f2ff" intensity={22} distance={40} decay={2} />
      </group>
    </group>
  );
}

/** Launch mount: hold-down clamps, flame trench, deluge headers. */
function LaunchMount({ engine }: { engine: SimulationEngine }) {
  const metal = engineMetal();
  const clampRefs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const open = engine.snapshot().holdDown ? 0 : 1;
    clampRefs.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, -open * 1.1, 0.08 + i * 0.002);
    });
  });
  const clamps = useMemo(() => Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2), []);
  return (
    <group>
      {/* mount table over the trench */}
      <mesh position={[0, -1.2, 0]} receiveShadow>
        <cylinderGeometry args={[13, 14.5, 3, 48, 1, true]} />
        <meshStandardMaterial map={metal} color="#3f4348" metalness={0.85} roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.2, 0]} receiveShadow>
        <torusGeometry args={[9, 1.1, 10, 56]} />
        <meshStandardMaterial map={metal} color="#4a4e53" metalness={0.9} roughness={0.5} />
      </mesh>
      {/* hold-down clamps */}
      {clamps.map((a, i) => (
        <group
          key={a}
          position={[Math.cos(a) * 5.1, 1.2, Math.sin(a) * 5.1]}
          rotation={[0, -a, 0]}
          ref={(el) => {
            clampRefs.current[i] = el;
          }}
        >
          <mesh castShadow>
            <boxGeometry args={[1.6, 2.6, 1.2]} />
            <meshStandardMaterial color="#6e747a" metalness={0.92} roughness={0.42} />
          </mesh>
          <mesh position={[-0.9, 1.3, 0]}>
            <boxGeometry args={[1.4, 0.5, 1.0]} />
            <meshStandardMaterial color="#8f959c" metalness={0.95} roughness={0.35} />
          </mesh>
        </group>
      ))}
      {/* deluge headers ringing the mount */}
      <CylBatch
        items={Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2;
          return { p: [Math.cos(a) * 11, 1.4, Math.sin(a) * 11], s: [0.34, 3.2, 0.34] } as Xform;
        })}
        color="#7c848c"
      />
      <mesh position={[0, 1.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[11, 0.42, 8, 48]} />
        <meshStandardMaterial color="#5c646c" metalness={0.9} roughness={0.45} />
      </mesh>
    </group>
  );
}

/** Flame trench with steel deflector, sunk below the pad deck. */
function FlameTrench() {
  const metal = engineMetal();
  const walls = useMemo<Xform[]>(
    () => [
      { p: [0, -9, -13], s: [70, 18, 2] },
      { p: [0, -9, 13], s: [70, 18, 2] },
      { p: [-36, -9, 0], s: [2, 18, 26] },
      { p: [0, -18.2, 0], s: [72, 1.2, 26] },
    ],
    [],
  );
  return (
    <group>
      <BoxBatch items={walls} color="#33363a" metalness={0.4} roughness={0.85} />
      {/* wedge deflector under the engines */}
      <mesh position={[6, -10, 0]} rotation={[0, 0, Math.PI / 2]}>
        <coneGeometry args={[13, 26, 4, 1]} />
        <meshStandardMaterial map={metal} color="#2c2f33" metalness={0.7} roughness={0.6} />
      </mesh>
      {/* trench exit glow catcher */}
      <mesh position={[34, -8, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[26, 20]} />
        <meshStandardMaterial color="#101215" roughness={1} />
      </mesh>
    </group>
  );
}

/** Ground plane, roads, pad apron. */
function Ground() {
  const tex = concrete();
  const mat = useMemo(() => {
    const t = tex.clone();
    t.repeat.set(24, 24);
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t, color: "#6e7276", roughness: 0.95, metalness: 0.05 });
  }, [tex]);
  const apron = useMemo(() => {
    const t = tex.clone();
    t.repeat.set(6, 6);
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t, color: "#8a8d90", roughness: 0.9, metalness: 0.05 });
  }, [tex]);
  return (
    <group>
      {/*
        The pad apron proper. This used to be a 6 km square of concrete with
        black beyond it; the surrounding island, coastline and sea now come from
        Terrain, which is fully opaque by 1400 m out, so this only has to cover
        the facility itself. Note the whole complex is drawn at FACILITY_SCALE
        (0.52), so this radius lands at ~1.5 km in world metres — just past the
        point where the terrain has taken over.
      */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow material={mat}>
        <circleGeometry args={[2900, 96]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow material={apron}>
        <circleGeometry args={[130, 64]} />
      </mesh>
    </group>
  );
}

/** Tank farm, water tower, pipe runs, vehicles, personnel — scale references. */
function GroundSupport() {
  const pipes = useMemo<Xform[]>(() => {
    const out: Xform[] = [];
    for (let i = 0; i < 5; i++) {
      out.push({ p: [-60 + i * 0.0, 1.4 + i * 0.9, -70 + i * 2], s: [0.9, 210, 0.9], r: [Math.PI / 2, 0, 0] });
    }
    for (let i = 0; i < 4; i++) {
      out.push({ p: [-100 + i * 3, 1.2, 40], s: [0.7, 150, 0.7], r: [0, 0, Math.PI / 2] });
    }
    return out;
  }, []);
  const supports = useMemo<Xform[]>(() => {
    const out: Xform[] = [];
    for (let i = 0; i < 26; i++) out.push({ p: [-60, 1, -100 + i * 8], s: [1.2, 2.4, 1.2] });
    for (let i = 0; i < 20; i++) out.push({ p: [-100 + i * 7, 0.8, 40], s: [1.0, 2.0, 1.0] });
    return out;
  }, []);
  const fence = useMemo<Xform[]>(() => {
    const out: Xform[] = [];
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2;
      out.push({ p: [Math.cos(a) * 165, 1.6, Math.sin(a) * 165], s: [0.16, 3.2, 0.16] });
    }
    return out;
  }, []);

  return (
    <group>
      <BoxBatch items={supports} color="#4e5358" />
      <CylBatch items={pipes} color="#9aa2aa" roughness={0.5} />
      <BoxBatch items={fence} color="#3c4045" metalness={0.7} roughness={0.7} />

      {/* cryogenic spheres */}
      {[
        [-120, -60, 15],
        [-150, -20, 18],
        [-118, 25, 13],
      ].map(([x, z, r], i) => (
        <group key={i} position={[x!, r! + 4, z!]}>
          <mesh castShadow>
            <sphereGeometry args={[r!, 32, 24]} />
            <meshStandardMaterial color="#e6e9ec" metalness={0.35} roughness={0.42} />
          </mesh>
          <CylBatch
            items={Array.from({ length: 6 }, (_, k) => {
              const a = (k / 6) * Math.PI * 2;
              return { p: [Math.cos(a) * r! * 0.8, -r! * 0.6, Math.sin(a) * r! * 0.8], s: [1, r!, 1] } as Xform;
            })}
            color="#5a6066"
          />
        </group>
      ))}
      {/* water tower for the deluge system */}
      <group position={[70, 0, -70]}>
        <mesh position={[0, 34, 0]} castShadow>
          <cylinderGeometry args={[13, 13, 26, 32, 1, false]} />
          <meshStandardMaterial color="#c3c8cd" metalness={0.4} roughness={0.55} />
        </mesh>
        <BoxBatch
          items={Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return { p: [Math.cos(a) * 10, 10.5, Math.sin(a) * 10], s: [1.2, 21, 1.2] } as Xform;
          })}
          color="#4e5358"
        />
      </group>
      {/* support buildings */}
      {[
        [150, 90, 34, 12, 22],
        [190, 40, 26, 9, 18],
        [120, 140, 44, 10, 26],
      ].map(([x, z, w, h, d], i) => (
        <group key={i} position={[x!, h! / 2, z!]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w!, h!, d!]} />
            <meshStandardMaterial color="#575c61" metalness={0.2} roughness={0.8} />
          </mesh>
          {Array.from({ length: 8 }).map((_, k) => (
            <mesh key={k} position={[-w! / 2 - 0.06, -h! / 4 + (k % 2) * 4, -d! / 2 + 3 + k * 2.4]}>
              <planeGeometry args={[1.6, 1.1]} />
              <meshBasicMaterial color={k % 3 === 0 ? "#ffd9a0" : "#8fb8d8"} />
            </mesh>
          ))}
        </group>
      ))}
      <Vehicles />
      <Personnel />
      <FloodMasts />
    </group>
  );
}

function Vehicles() {
  const bodies = useMemo<Xform[]>(() => {
    const spots: [number, number, number][] = [
      [46, 0, 62],
      [58, 0, 66],
      [-52, 0, 62],
      [70, 0, 30],
      [-70, 0, -52],
      [36, 0, -74],
    ];
    const out: Xform[] = [];
    spots.forEach(([x, , z], i) => {
      const ry = i * 0.7;
      out.push({ p: [x, 1.6, z], s: [9, 2.6, 3.1], r: [0, ry, 0] });
      out.push({ p: [x + Math.cos(ry) * 5, 2.9, z - Math.sin(ry) * 5], s: [2.6, 2.4, 3.0], r: [0, ry, 0] });
    });
    return out;
  }, []);
  const wheels = useMemo<Xform[]>(() => {
    const out: Xform[] = [];
    bodies.forEach((b, i) => {
      if (i % 2 === 1) return;
      for (let k = -1; k <= 1; k += 2) {
        for (let j = -1; j <= 1; j += 2) {
          out.push({
            p: [b.p[0] + k * 3, 0.7, b.p[2] + j * 1.6],
            s: [1.4, 1.4, 0.7],
            r: [Math.PI / 2, 0, Math.PI / 2],
          });
        }
      }
    });
    return out;
  }, [bodies]);
  return (
    <group>
      <BoxBatch items={bodies} color="#c9ccd0" metalness={0.5} roughness={0.5} castShadow />
      <CylBatch items={wheels} color="#181a1c" metalness={0.1} roughness={0.95} />
    </group>
  );
}

/** Human silhouettes give the vehicle its true scale. */
function Personnel() {
  const items = useMemo<Xform[]>(() => {
    const out: Xform[] = [];
    const spots: [number, number][] = [
      [26, 34],
      [29, 36],
      [32, 33],
      [-30, 30],
      [-34, 27],
      [44, 55],
      [48, 58],
      [51, 54],
      [-46, -30],
      [18, -40],
      [22, -43],
    ];
    for (const [x, z] of spots) {
      out.push({ p: [x, 0.9, z], s: [0.52, 1.8, 0.3] });
      out.push({ p: [x, 1.95, z], s: [0.34, 0.34, 0.3] });
    }
    return out;
  }, []);
  return <BoxBatch items={items} color="#e2e6ea" metalness={0.1} roughness={0.85} castShadow />;
}

/** Xenon flood masts washing the vehicle in cool light. */
function FloodMasts() {
  const spots: [number, number][] = [
    [62, 62],
    [62, -62],
    [-70, 70],
    [-80, -60],
  ];
  return (
    <group>
      {spots.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 26, 0]}>
            <cylinderGeometry args={[0.7, 1.1, 52, 10]} />
            <meshStandardMaterial color="#4a4f54" metalness={0.85} roughness={0.55} />
          </mesh>
          <mesh position={[0, 53, 0]}>
            <boxGeometry args={[6, 1.6, 2]} />
            <meshStandardMaterial color="#2f3337" metalness={0.7} roughness={0.6} />
          </mesh>
          <mesh position={[0, 52.4, 0]}>
            <boxGeometry args={[5.6, 0.5, 1.7]} />
            <meshBasicMaterial color="#e7f1ff" />
          </mesh>
          <spotLight
            position={[0, 52, 0]}
            target-position={[0, 40, 0]}
            angle={0.42}
            penumbra={0.7}
            intensity={i < 2 ? 90000 : 55000}
            distance={520}
            decay={2}
            color="#cfe0ff"
            castShadow={i === 0}
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0006}
          />
        </group>
      ))}
    </group>
  );
}

export function LaunchComplex({ engine }: { engine: SimulationEngine }) {
  return (
    <group>
      <Ground />
      <FlameTrench />
      <LaunchMount engine={engine} />
      <TowerStructure />
      <ServiceArms engine={engine} />
      <GroundSupport />
    </group>
  );
}
