import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { noiseTexture } from "./textures";
import { NOZZLES, PS1_TOP, PS2_TOP, PS3_TOP } from "./PSLV";
import {
  LOGDEPTH_FRAG,
  LOGDEPTH_PARS_FRAG,
  LOGDEPTH_PARS_VERT,
  LOGDEPTH_VERT,
} from "./shaderChunks";
import type { SimulationEngine } from "@/sim/engine";

/**
 * Engine exhaust: volumetric-looking shader plume with mach diamonds,
 * altitude-dependent expansion, ground impingement and light emission.
 */

const plumeVert = /* glsl */ `
  ${LOGDEPTH_PARS_VERT}
  uniform float uTime;
  uniform float uPower;
  uniform float uExpand;
  varying vec2 vUv;
  varying float vRadial;
  void main() {
    vUv = uv;
    // expand the plume envelope with altitude (underexpanded -> overexpanded)
    float t = 1.0 - uv.y;                 // 0 at throat, 1 at far field
    float flare = mix(1.0, 3.4, uExpand) * pow(t, 0.85);
    vec3 p = position;
    float bulge = 1.0 + flare * 1.15 + sin(t * 9.0 - uTime * 6.0) * 0.10 * t;
    p.xz *= bulge;
    p.y *= mix(0.35, 1.0, uPower);
    vRadial = length(position.xz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    ${LOGDEPTH_VERT}
  }
`;

const plumeFrag = /* glsl */ `
  ${LOGDEPTH_PARS_FRAG}
  uniform float uTime;
  uniform float uPower;
  uniform float uExpand;
  uniform sampler2D uNoise;
  varying vec2 vUv;
  varying float vRadial;

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += texture2D(uNoise, p).r * a;
      p *= 2.03;
      p.y -= uTime * 0.35;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    ${LOGDEPTH_FRAG}
    float t = 1.0 - vUv.y;                        // along the plume
    // scrolling turbulence, faster near the throat
    vec2 q = vec2(vUv.x * 3.0, vUv.y * 1.6 + uTime * (1.6 + 2.2 * uPower));
    float n = fbm(q);
    float n2 = fbm(q * 2.7 + 13.0);

    // radial falloff so edges feather
    float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);

    // mach diamonds: standing shock pattern strongest at low altitude
    float diamonds = pow(abs(sin(t * 26.0 - 0.4)), 6.0) * (1.0 - uExpand) * (1.0 - t * 1.4);

    float core = smoothstep(0.55, 0.0, t) ;
    float body = smoothstep(1.05, 0.05, t);
    float density = body * (0.45 + 0.85 * n) * edge;
    density = mix(density, density * (0.5 + n2), 0.5);
    density += diamonds * 0.9 * core;

    // temperature ramp: white-blue throat -> yellow -> orange -> dull red
    vec3 cThroat = vec3(1.35, 1.25, 1.15);
    vec3 cHot    = vec3(1.30, 0.86, 0.42);
    vec3 cMid    = vec3(1.00, 0.42, 0.13);
    vec3 cCool   = vec3(0.42, 0.10, 0.05);
    float temp = clamp(1.0 - t * 1.25 + n * 0.22, 0.0, 1.0);
    vec3 col = mix(cCool, cMid, smoothstep(0.05, 0.45, temp));
    col = mix(col, cHot, smoothstep(0.4, 0.78, temp));
    col = mix(col, cThroat, smoothstep(0.8, 1.0, temp));

    float alpha = clamp(density, 0.0, 1.0) * uPower;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * (1.2 + 2.4 * core) * uPower, alpha);
  }
`;

function plumeGeometry(len: number, r: number) {
  const pts: THREE.Vector2[] = [];
  const segs = 46;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const rr = r * (0.55 + 1.35 * Math.pow(t, 0.7)) * (1 - 0.25 * Math.pow(t, 6));
    pts.push(new THREE.Vector2(Math.max(0.02, rr), -t * len));
  }
  const g = new THREE.LatheGeometry(pts, 34);
  return g;
}

function usePlumeMaterial(add = true) {
  const noise = noiseTexture(128);
  return useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: plumeVert,
      fragmentShader: plumeFrag,
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 0 },
        uExpand: { value: 0 },
        uNoise: { value: noise },
      },
      transparent: true,
      depthWrite: false,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
  }, [noise, add]);
}

/** A single nozzle's plume, visible only while its motor is lit. */
function NozzlePlume({
  id,
  x,
  z,
  geometry,
  material,
  engine,
}: {
  id: string;
  x: number;
  z: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  engine: SimulationEngine;
}) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const motor = engine.snapshot().motors.find((m) => m.id === id);
    if (!ref.current) return;
    const live = !!motor && !motor.separated && motor.ignition > 0.02;
    ref.current.visible = live;
    if (live) ref.current.scale.setScalar(0.6 + 0.4 * motor.ignition);
  });
  return <mesh ref={ref} geometry={geometry} material={material} position={[x, -1.9, z]} visible={false} />;
}

/**
 * Where the burning stage's engine plane sits, indexed by active stage (1–4).
 *
 * The merged exhaust column used to be pinned to y = -3 — the base of the full
 * stack — for the entire flight. Once PS1, PS2 and PS3 have gone the remaining
 * vehicle sits at y ≈ 33–44, so the flame was drawn about forty metres away
 * from the spacecraft it was supposed to be coming out of. After the vehicle
 * pitches over, that offset lies along the flight axis, which puts the flame
 * ahead of the spacecraft with a visible gap between them.
 */
const STAGE_ENGINE_Y = [-3, -3, PS1_TOP, PS2_TOP, PS3_TOP];

/**
 * Upper stages are far smaller than the first stage and its six strap-ons — the
 * PS4 is a two-engine liquid stage, not a solid booster cluster — so the column
 * is scaled to the stage that is actually burning.
 */
const STAGE_PLUME_SCALE = [1, 1, 0.68, 0.46, 0.3];

/** One plume per nozzle (short) plus one merged column (long). */
export function Plume({ engine }: { engine: SimulationEngine }) {
  const coreGeo = useMemo(() => plumeGeometry(9, 0.95), []);
  const strapOnGeo = useMemo(() => plumeGeometry(6, 0.4), []);
  const mergedGeo = useMemo(() => plumeGeometry(34, 1.9), []);
  const matA = usePlumeMaterial();
  const matB = usePlumeMaterial();
  const light = useRef<THREE.PointLight>(null);
  const light2 = useRef<THREE.PointLight>(null);
  const groundGlow = useRef<THREE.Mesh>(null);
  const mergedRef = useRef<THREE.Group>(null);

  useFrame(({ clock }, dt) => {
    const s = engine.snapshot();
    const p = s.plume;
    const motors = s.motors;
    matA.uniforms["uTime"]!.value = clock.elapsedTime;
    matB.uniforms["uTime"]!.value = clock.elapsedTime * 0.7;
    matA.uniforms["uPower"]!.value = p;
    matB.uniforms["uPower"]!.value = p * 0.85;
    matA.uniforms["uExpand"]!.value = s.plumeExpansion;
    matB.uniforms["uExpand"]!.value = s.plumeExpansion;

    // The exhaust leaves whichever stage is currently lit, not the pad-level
    // base of the original stack.
    const engineY = STAGE_ENGINE_Y[s.activeStage] ?? -3;
    const stageScale = STAGE_PLUME_SCALE[s.activeStage] ?? 1;

    const flicker = 0.86 + 0.14 * Math.sin(clock.elapsedTime * 37.0) * Math.sin(clock.elapsedTime * 13.7);
    if (light.current) {
      light.current.intensity = p * 900_000 * flicker * stageScale;
      light.current.color.setRGB(1, 0.55 + 0.1 * flicker, 0.24);
      light.current.position.y = engineY;
    }
    if (light2.current) {
      light2.current.intensity = p * 160_000 * flicker * stageScale;
      light2.current.position.y = engineY + 9;
    }
    if (mergedRef.current) {
      mergedRef.current.visible = p > 0.02;
      mergedRef.current.position.y = engineY;
      // merged column shortens once out of ground effect
      const near = Math.exp(-s.telemetry.altitude / 900);
      mergedRef.current.scale.setScalar((0.55 + 0.75 * near + 0.5 * s.plumeExpansion) * stageScale);
    }
    if (groundGlow.current) {
      const near = Math.exp(-s.telemetry.altitude / 260);
      const m = groundGlow.current.material as THREE.MeshBasicMaterial;
      m.opacity = p * near * 0.85;
      groundGlow.current.scale.setScalar(1 + near * 0.6 + p * 0.3);
      groundGlow.current.visible = m.opacity > 0.01;
      }
  });

  return (
    <group>
      {NOZZLES.map((n) => (
        <NozzlePlume
          key={n.id}
          id={n.id}
          x={n.x}
          z={n.z}
          geometry={n.id === "PS1" ? coreGeo : strapOnGeo}
          material={matA}
          engine={engine}
        />
      ))}
      <group ref={mergedRef} position={[0, -3, 0]}>
        <mesh geometry={mergedGeo} material={matB} />
      </group>
      {/* engine-plane light: this is what lights the pad, tower and smoke */}
      <pointLight ref={light} position={[0, -3, 0]} distance={900} decay={2} color="#ff8a3c" />
      <pointLight ref={light2} position={[0, 6, 0]} distance={260} decay={2} color="#ffb066" />
      {/* impingement glow on the deflector */}
      <mesh ref={groundGlow} position={[0, -6.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[11, 48]} />
        <meshBasicMaterial color="#ffb15e" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}
