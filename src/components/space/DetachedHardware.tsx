import { useRef } from "react";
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
 */

const MAX_BODIES = 12;

/** Half-shell geometry for a jettisoned heat shield panel. */
function shieldHalfGeometry() {
  return new THREE.CylinderGeometry(1.6, 1.6, 8.3, 24, 1, true, 0, Math.PI);
}

function BodyMesh({
  index,
  engine,
}: {
  index: number;
  engine: SimulationEngine;
}) {
  const group = useRef<THREE.Group>(null);
  const strapOn = useRef<THREE.Group>(null);
  const stage = useRef<THREE.Group>(null);
  const fairing = useRef<THREE.Group>(null);
  const metal = engineMetal();

  useFrame(() => {
    const body = engine.snapshot().bodies[index];
    const g = group.current;
    if (!g) return;

    if (!body) {
      g.visible = false;
      return;
    }

    g.visible = true;
    // The scene renders the vehicle at the origin with the world translated
    // beneath it, so detached hardware is drawn relative to the vehicle.
    const s = engine.snapshot().telemetry;
    g.position.set(body.x - s.downrange, body.y - s.altitude, body.z);
    g.rotation.set(body.tumble * 0.6, body.tumble, body.rot);

    if (strapOn.current) strapOn.current.visible = body.kind === "STRAP_ON";
    if (stage.current) stage.current.visible = body.kind === "STAGE";
    if (fairing.current) fairing.current.visible = body.kind === "FAIRING";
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
          <meshStandardMaterial map={metal} color="#5c6167" metalness={0.9} roughness={0.45} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* spent stage */}
      <group ref={stage}>
        <mesh castShadow>
          <cylinderGeometry args={[CORE_R, CORE_R, 12, 32, 1, true]} />
          <meshStandardMaterial map={metal} color="#9aa0a6" metalness={0.7} roughness={0.55} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -6.4, 0]}>
          <cylinderGeometry args={[0.4, 1.05, 2.2, 24, 1, true]} />
          <meshStandardMaterial map={metal} color="#5c6167" metalness={0.92} roughness={0.42} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* heat shield half */}
      <group ref={fairing}>
        <mesh geometry={shieldHalfGeometry()} castShadow>
          <meshStandardMaterial color="#e8eaed" metalness={0.3} roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
      </group>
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
