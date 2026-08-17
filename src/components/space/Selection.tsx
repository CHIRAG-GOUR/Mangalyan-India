import { useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  CORE_R,
  FAIRING_LEN,
  FAIRING_R,
  NOSE_TOP,
  PS1_TOP,
  PS2_TOP,
  PS3_TOP,
  PS4_TOP,
  SPACECRAFT_Y,
  STRAP_ON_ANGLES,
  STRAP_ON_BASE,
  STRAP_ON_LEN,
  STRAP_ON_R,
  STRAP_ON_RING,
} from "./PSLV";
import { viewStore } from "@/sim/viewStore";
import type { SimulationEngine } from "@/sim/engine";

/**
 * Object selection (spec §7).
 *
 * Invisible proxy volumes wrap each component. Pointing at one highlights it
 * subtly and clicking selects it, which opens the engineering inspector in the
 * HUD. Using proxies rather than the detailed meshes keeps picking cheap and
 * gives every component one clean hit target instead of dozens of sub-meshes.
 */

interface Pickable {
  id: string;
  position: [number, number, number];
  /** Cylinder radius and height of the proxy volume. */
  radius: number;
  height: number;
}

const PICKABLES: Pickable[] = [
  { id: "PS1", position: [0, PS1_TOP / 2, 0], radius: CORE_R, height: PS1_TOP },
  { id: "PS2", position: [0, (PS1_TOP + PS2_TOP) / 2, 0], radius: CORE_R, height: PS2_TOP - PS1_TOP },
  { id: "PS3", position: [0, (PS2_TOP + PS3_TOP) / 2, 0], radius: 1.0, height: PS3_TOP - PS2_TOP },
  { id: "PS4", position: [0, (PS3_TOP + PS4_TOP) / 2, 0], radius: CORE_R, height: PS4_TOP - PS3_TOP },
  { id: "BAY", position: [0, PS4_TOP + 0.6, 0], radius: CORE_R, height: 1.2 },
  // Covers the bus and the high-gain antenna above it. Derived from the mesh's
  // own mount height rather than a second independent literal.
  { id: "SPACECRAFT", position: [0, SPACECRAFT_Y + 0.15, 0], radius: 1.0, height: 1.7 },
  // The fairing encloses PS4 and the spacecraft, running from NOSE_TOP down by
  // its own 8.3 m length — the pick volume has to match the shell that is
  // actually drawn, or clicks land on whatever is inside it.
  {
    id: "SHIELD",
    position: [0, NOSE_TOP - FAIRING_LEN / 2, 0],
    radius: FAIRING_R,
    height: FAIRING_LEN,
  },
  ...STRAP_ON_ANGLES.map((a, i) => ({
    id: `SOM${i + 1}`,
    position: [
      Math.cos(a) * STRAP_ON_RING,
      STRAP_ON_BASE + STRAP_ON_LEN / 2,
      Math.sin(a) * STRAP_ON_RING,
    ] as [number, number, number],
    radius: STRAP_ON_R,
    height: STRAP_ON_LEN,
  })),
];

function Proxy({ item, engine }: { item: Pickable; engine: SimulationEngine }) {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    const view = viewStore.get();
    const present =
      engine.stack.has(item.id) && !engine.snapshot().motors.find((m) => m.id === item.id)?.separated;
    if (mesh.current) mesh.current.visible = present;
    if (!mat.current) return;
    // A restrained rim highlight — selection should read as an engineering
    // callout, not a video-game glow.
    const selected = view.selected === item.id;
    const hovered = view.hovered === item.id;
    mat.current.opacity = selected ? 0.22 : hovered ? 0.1 : 0;
    mat.current.color.set(selected ? "#7fd4ff" : "#ffffff");
  });

  return (
    <mesh
      ref={mesh}
      position={item.position}
      onPointerOver={(e) => {
        e.stopPropagation();
        viewStore.hover(item.id);
      }}
      onPointerOut={() => viewStore.hover(null)}
      onPointerMove={(e) => {
        e.stopPropagation();
        viewStore.setFocusPoint([e.point.x, e.point.y, e.point.z]);
      }}
      onClick={(e) => {
        e.stopPropagation();
        viewStore.select(viewStore.get().selected === item.id ? null : item.id);
      }}
    >
      <cylinderGeometry args={[item.radius * 1.06, item.radius * 1.06, item.height, 16, 1, true]} />
      <meshBasicMaterial
        ref={mat}
        transparent
        opacity={0}
        depthWrite={false}
        side={THREE.DoubleSide}
        color="#ffffff"
      />
    </mesh>
  );
}

export function Selection({ engine }: { engine: SimulationEngine }) {
  const { gl } = useThree();

  // Cursor feedback so it is obvious the vehicle is interactive.
  useFrame(() => {
    gl.domElement.style.cursor = viewStore.get().hovered ? "pointer" : "default";
  });

  return (
    <group
      onPointerMissed={() => {
        viewStore.select(null);
        viewStore.hover(null);
        // Otherwise a double-click on empty space focuses the last component
        // the cursor happened to cross, which reads as the camera jumping.
        viewStore.setFocusPoint(null);
      }}
    >
      {PICKABLES.map((p) => (
        <Proxy key={p.id} item={p} engine={engine} />
      ))}
    </group>
  );
}
