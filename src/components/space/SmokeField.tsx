import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { puff } from "./textures";
import {
  LOGDEPTH_FRAG,
  LOGDEPTH_PARS_FRAG,
  LOGDEPTH_PARS_VERT,
  LOGDEPTH_VERT,
} from "./shaderChunks";
import type { SimulationEngine } from "@/sim/engine";

/**
 * GPU particle system. All motion is integrated analytically in the vertex
 * shader, so tens of thousands of puffs cost nothing on the CPU.
 *
 * mode 0 = exhaust smoke (dark, fast, radial from the trench)
 * mode 1 = deluge steam (bright, buoyant, sticks near the pad)
 */

const vert = /* glsl */ `
  ${LOGDEPTH_PARS_VERT}
  attribute vec4 aSeed;      // x,z direction seed | y speed | w phase
  attribute float aLife;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uSize;
  uniform float uBuoyancy;
  uniform float uSpread;
  uniform vec3 uWind;
  uniform float uSourceRadius;
  uniform float uMode;
  varying float vAge;
  varying float vSeed;
  varying float vDist;

  void main() {
    float life = aLife;
    float tt = mod(uTime * aSeed.y + aSeed.w * life, life);
    float age = tt / life;                  // 0..1
    vAge = age;
    vSeed = aSeed.w;

    // radial ejection from the flame trench, decelerating (drag)
    vec2 dir = normalize(vec2(aSeed.x, aSeed.z) + 0.0001);
    float v0 = uSpread * (0.5 + aSeed.w * 0.8);
    float radial = v0 * (1.0 - exp(-tt * 0.55)) / 0.55;
    float rise = uBuoyancy * pow(tt, 1.35) * (0.4 + aSeed.w * 0.9);

    // curl-ish wobble so columns are not straight
    float wob = sin(tt * 0.9 + aSeed.w * 20.0) * (2.0 + radial * 0.12);
    vec3 p;
    p.xz = dir * (uSourceRadius + radial) + vec2(wob, -wob * 0.7);
    p.y = rise + aSeed.x * 2.0;
    p += uWind * tt;

    // ground clamp
    p.y = max(p.y, 0.6 + age * 2.0);

    vDist = length(p.xz);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float grow = uSize * (0.35 + age * 2.6);
    float fade = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.55, 1.0, age));
    gl_PointSize = grow * (300.0 / max(1.0, -mv.z)) * mix(0.6, 1.0, uIntensity);
    if (uIntensity < 0.01 || fade <= 0.001) gl_PointSize = 0.0;
    gl_Position = projectionMatrix * mv;
    ${LOGDEPTH_VERT}
  }
`;

const frag = /* glsl */ `
  ${LOGDEPTH_PARS_FRAG}
  uniform sampler2D uMap;
  uniform float uIntensity;
  uniform vec3 uTint;
  uniform vec3 uLightColor;
  uniform float uLightPower;
  uniform float uMode;
  varying float vAge;
  varying float vSeed;
  varying float vDist;

  void main() {
    ${LOGDEPTH_FRAG}
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a;
    if (a < 0.01) discard;

    // fade in, then dissipate
    float fade = smoothstep(0.0, 0.08, vAge) * (1.0 - smoothstep(0.5, 1.0, vAge));
    // self-shadowing: older, higher puffs are lighter (scattering)
    vec3 base = uTint * (0.5 + 0.5 * vSeed);
    // engine light bleeding through the cloud, strongest close to the plume
    float prox = exp(-vDist / 60.0);
    vec3 lit = base + uLightColor * uLightPower * prox * (1.0 - vAge * 0.6) * 1.6;
    float alpha = a * fade * mix(0.28, 0.55, uMode) * uIntensity;
    gl_FragColor = vec4(lit, alpha);
  }
`;

interface SmokeProps {
  engine: SimulationEngine;
  count?: number;
  mode?: 0 | 1;
}

export function SmokeField({ engine, count = 3400, mode = 0 }: SmokeProps) {
  const map = puff();
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    const life = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      seed[i * 4] = Math.cos(a);
      seed[i * 4 + 1] = 0.5 + Math.random() * 0.9; // rate
      seed[i * 4 + 2] = Math.sin(a);
      seed[i * 4 + 3] = Math.random();
      life[i] = mode === 0 ? 12 + Math.random() * 16 : 6 + Math.random() * 7;
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    g.setAttribute("aLife", new THREE.BufferAttribute(life, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 40, 0), 900);
    return g;
  }, [count, mode]);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uSize: { value: mode === 0 ? 26 : 16 },
          uBuoyancy: { value: mode === 0 ? 2.6 : 3.4 },
          uSpread: { value: mode === 0 ? 26 : 11 },
          uWind: { value: new THREE.Vector3(1.4, 0, 0.5) },
          uSourceRadius: { value: mode === 0 ? 10 : 14 },
          uMode: { value: mode },
          uMap: { value: map },
          uTint: { value: new THREE.Color(mode === 0 ? "#3b3d42" : "#cdd4dc") },
          uLightColor: { value: new THREE.Color("#ff8a3c") },
          uLightPower: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
      }),
    [map, mode],
  );

  const ref = useRef<THREE.Points>(null);
  useFrame(({ clock }) => {
    const s = engine.snapshot();
    const u = mat.uniforms;
    u["uTime"]!.value = clock.elapsedTime;
    const intensity = mode === 0 ? s.padSmoke : Math.min(1, s.delugeFlow * (0.25 + s.plume));
    u["uIntensity"]!.value = intensity;
    u["uLightPower"]!.value = s.plume * Math.exp(-s.telemetry.altitude / 700);
    // The pad smoke drifts on the reported wind, not a hard-coded vector. The
    // weather panel gives a speed and a bearing and the launch poll gates on
    // them, so a 12 m/s cross-wind should visibly lay the plume over.
    const bearing = (s.weather.windDirection * Math.PI) / 180;
    (u["uWind"]!.value as THREE.Vector3).set(
      Math.cos(bearing) * s.weather.windSpeed * 0.5,
      0,
      Math.sin(bearing) * s.weather.windSpeed * 0.5,
    );
    if (ref.current) ref.current.visible = intensity > 0.005;
  });

  return <points ref={ref} geometry={geo} material={mat} position={[0, mode === 0 ? -6 : -2, 0]} frustumCulled={false} />;
}

/** Vertical water jets from the deluge headers before they flash to steam. */
export function WaterDeluge({ engine }: { engine: SimulationEngine }) {
  const jets = useMemo(() => Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2), []);
  const group = useRef<THREE.Group>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#b9d7ea"),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const s = engine.snapshot();
    mat.opacity = s.delugeFlow * 0.34;
    if (group.current) {
      group.current.visible = s.delugeFlow > 0.02;
      group.current.children.forEach((c, i) => {
        const k = 0.85 + 0.15 * Math.sin(clock.elapsedTime * 9 + i);
        c.scale.set(1, s.delugeFlow * k, 1);
      });
    }
  });
  return (
    <group ref={group}>
      {jets.map((a, i) => (
        <mesh key={i} position={[Math.cos(a) * 10.6, 8, Math.sin(a) * 10.6]} material={mat} rotation={[0, 0, Math.cos(a) * 0.16]}>
          <cylinderGeometry args={[0.5, 0.18, 16, 8, 1, true]} />
        </mesh>
      ))}
    </group>
  );
}
