import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";

export interface Xform {
  p: [number, number, number];
  s?: [number, number, number];
  r?: [number, number, number];
}

/** Batches a large set of unit-box transforms into one instanced draw call. */
export function BoxBatch({
  items,
  color = "#6b7178",
  metalness = 0.92,
  roughness = 0.48,
  castShadow = false,
  children,
}: {
  items: Xform[];
  color?: string;
  metalness?: number;
  roughness?: number;
  castShadow?: boolean;
  children?: ReactNode;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => {
      dummy.position.set(it.p[0], it.p[1], it.p[2]);
      const r = it.r ?? [0, 0, 0];
      dummy.rotation.set(r[0], r[1], r[2]);
      const s = it.s ?? [1, 1, 1];
      dummy.scale.set(s[0], s[1], s[2]);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, dummy]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, items.length)]} castShadow={castShadow} receiveShadow={castShadow}>
      <boxGeometry args={[1, 1, 1]} />
      {children ?? <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />}
    </instancedMesh>
  );
}

/** Same idea for cylindrical hardware (pipes, conduits, bolts). */
export function CylBatch({
  items,
  color = "#8d949c",
  metalness = 0.95,
  roughness = 0.35,
  radialSegments = 8,
}: {
  items: Xform[];
  color?: string;
  metalness?: number;
  roughness?: number;
  radialSegments?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => {
      dummy.position.set(it.p[0], it.p[1], it.p[2]);
      const r = it.r ?? [0, 0, 0];
      dummy.rotation.set(r[0], r[1], r[2]);
      const s = it.s ?? [1, 1, 1];
      dummy.scale.set(s[0], s[1], s[2]);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, dummy]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, items.length)]}>
      <cylinderGeometry args={[0.5, 0.5, 1, radialSegments]} />
      <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />
    </instancedMesh>
  );
}
