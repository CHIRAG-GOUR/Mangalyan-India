import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  LOGDEPTH_FRAG,
  LOGDEPTH_PARS_FRAG,
  LOGDEPTH_PARS_VERT,
  LOGDEPTH_VERT,
} from "./shaderChunks";
import { MOON_DIR, R_EARTH } from "./celestial";
import type { SimulationEngine } from "@/sim/engine";

/**
 * The world the vehicle actually lifts off from.
 *
 * Between the pad and 22 km there was nothing below the vehicle but a 6 km
 * square of concrete and black — so the climb had no ground to read against and
 * no sense of leaving anywhere. The planet only appeared once the ascent was
 * effectively over.
 *
 * This fills that gap with the real thing: Sriharikota is a barrier island on
 * India's east coast, so there is scrub and lagoon to the west, the Bay of
 * Bengal to the east, the coastline running roughly north–south a few kilometres
 * from the pad, and Chennai's light dome away to the south. Two cloud decks sit
 * above it, which is what actually sells the first 10 km of altitude.
 *
 * CURVATURE
 * ---------
 * The ground is a disc 700 km across, and over that distance the planet is not
 * flat — the edge sits 38 km lower than the pad. The vertex shader drops each
 * ring by d²/2R, so the horizon lands at its true distance (113 km at 1 km
 * altitude, 530 km at 22 km) and curves, instead of ending at a disc rim. By
 * 38 km the sphere in SkyAtmosphere has taken over and this fades out.
 */

const OUTER = 700_000;
/** Hole in the middle, covered by the pad apron. */
const INNER = 600;

/** Ring mesh with exponentially spaced radii: dense underfoot, coarse at range. */
function ringGeometry(inner: number, outer: number, rings: number, segs: number) {
  const pos = new Float32Array((rings + 1) * (segs + 1) * 3);
  const idx: number[] = [];
  let p = 0;
  for (let i = 0; i <= rings; i++) {
    const r = inner * Math.pow(outer / inner, i / rings);
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      pos[p++] = Math.cos(a) * r;
      pos[p++] = 0;
      pos[p++] = Math.sin(a) * r;
    }
  }
  // Wound so the faces point +Y. The obvious ordering here produces downward
  // normals, which back-face culls the entire sheet when viewed from above.
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * (segs + 1) + j;
      const b = a + segs + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  // The shader displaces vertices, so let the renderer skip its own culling.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), outer * 2);
  return g;
}

const noiseGlsl = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 x){
    vec2 p = floor(x), f = fract(x);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(p), hash(p+vec2(1,0)), f.x), mix(hash(p+vec2(0,1)), hash(p+vec2(1,1)), f.x), f.y);
  }
  // Four octaves, not five. This shader can cover the entire screen during the
  // climb and is evaluated several times per pixel, so the octave count is the
  // single biggest lever on its cost; the fifth was below a pixel anyway.
  float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=vn(p)*a; p*=2.07; a*=0.5;} return v; }
`;

const groundVert = /* glsl */ `
  ${LOGDEPTH_PARS_VERT}
  uniform float uCurve;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vec3 p = position;
    float d2 = p.x * p.x + p.z * p.z;
    vDist = sqrt(d2);
    // Drop each ring onto the sphere: sagitta of the Earth at this distance.
    p.y -= d2 * uCurve;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
    ${LOGDEPTH_VERT}
  }
`;

const groundFrag = /* glsl */ `
  precision highp float;
  ${LOGDEPTH_PARS_FRAG}
  uniform vec3 uMoonDir;
  uniform vec3 uCam;
  uniform float uDownrange;
  uniform float uAlt;
  uniform float uFade;
  uniform float uPlume;
  varying vec3 vWorld;
  varying float vDist;

  ${noiseGlsl}

  void main() {
    ${LOGDEPTH_FRAG}
    // Ground coordinates. Downrange motion slides the whole landscape past.
    vec2 q = vec2(vWorld.x + uDownrange, vWorld.z);

    // --- coastline -------------------------------------------------------
    // Bay of Bengal to the east; the coast runs roughly north-south a few
    // kilometres from the pad, wandering the way a real shoreline does.
    float coast = 7000.0
      + (fbm(q * 0.000018) - 0.5) * 26000.0
      + (fbm(q * 0.00011) - 0.5) * 4200.0;
    float sea = smoothstep(coast - 260.0, coast + 260.0, q.x);

    // Pulicat lake: the brackish lagoon separating the island from the mainland.
    float lagoon = exp(-pow((q.x + 9800.0) / 2900.0, 2.0))
                 * (1.0 - smoothstep(30000.0, 62000.0, abs(q.y + 12000.0)));
    float water = clamp(max(sea, lagoon * 0.9), 0.0, 1.0);

    // --- albedo ----------------------------------------------------------
    vec3 deep    = vec3(0.0040, 0.0090, 0.0180);
    vec3 shallow = vec3(0.0070, 0.0160, 0.0260);
    vec3 seaCol  = mix(shallow, deep, smoothstep(0.0, 26000.0, q.x - coast));
    vec3 scrub   = mix(vec3(0.0130, 0.0170, 0.0105), vec3(0.0240, 0.0225, 0.0150), fbm(q * 0.00085));
    vec3 sand    = vec3(0.036, 0.033, 0.026);
    // Beach strip along the waterline.
    float beach = (1.0 - smoothstep(0.0, 620.0, abs(q.x - coast))) * (1.0 - sea);
    vec3 landCol = mix(scrub, sand, beach * 0.8);
    vec3 col = mix(landCol, seaCol, water);

    // --- moonlight -------------------------------------------------------
    vec3 V = normalize(uCam - vWorld);
    // Wave normal on water, flat on land. Most of the near field is land, so
    // the two extra noise lookups are worth branching around.
    vec3 N = vec3(0.0, 1.0, 0.0);
    float glint = 0.0;
    if (water > 0.01) {
      vec2 w = q * 0.055;
      N = normalize(vec3(
        (fbm(w) - 0.5) * 0.55 * water,
        1.0,
        (fbm(w + 21.0) - 0.5) * 0.55 * water));
      // The glitter path: a broad streak of moon on the sea, not a mirror dot.
      glint = pow(max(0.0, dot(reflect(-uMoonDir, N), V)), 42.0) * water;
    }
    col *= 0.35 + 1.5 * max(0.0, dot(N, uMoonDir));
    col += vec3(0.42, 0.50, 0.66) * glint * 0.55;
    // Surf line where the water meets the beach.
    col += vec3(0.09, 0.11, 0.14) * (1.0 - smoothstep(0.0, 320.0, abs(q.x - coast))) * 0.7;

    // --- human light -----------------------------------------------------
    float land = 1.0 - water;
    // Scattered settlements on a coarse grid, thinning away from the coast.
    vec2 cell = floor(q / 1150.0);
    vec2 cf = fract(q / 1150.0) - 0.5;
    float h = hash(cell);
    float density = smoothstep(0.986, 0.972, h) * land
                  * (0.25 + 0.75 * smoothstep(90000.0, 8000.0, abs(q.x - coast)));
    col += vec3(1.0, 0.66, 0.30) * exp(-dot(cf, cf) * 34.0) * density * 0.9;
    // Chennai's light dome, well to the south.
    col += vec3(1.0, 0.70, 0.36) * exp(-length(q - vec2(-14000.0, 82000.0)) / 30000.0) * land * 0.30;
    // Facility floodlighting spilling onto the scrub around the pad.
    col += vec3(0.55, 0.68, 0.95) * exp(-vDist / 2600.0) * 0.16;
    // Ignition throws warm light across the whole near field.
    col += vec3(1.0, 0.52, 0.20) * exp(-vDist / 5200.0) * uPlume * 0.55;

    // --- aerial perspective ----------------------------------------------
    // Haze scale grows with altitude: from the pad you see a few kilometres,
    // from 20 km the coastline reads for hundreds.
    float scale = mix(14000.0, 260000.0, clamp(uAlt / 22000.0, 0.0, 1.0));
    float haze = 1.0 - exp(-vDist / scale);
    col = mix(col, vec3(0.0075, 0.0120, 0.0230), haze * 0.95);

    // Never bright enough to bloom — this is a night landscape.
    col = min(col, vec3(0.42));

    float alpha = uFade
      * smoothstep(float(${INNER}), 1400.0, vDist)          // pad apron covers the middle
      * (1.0 - smoothstep(0.90, 1.0, vDist / float(${OUTER})));
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const cloudVert = groundVert;

const cloudFrag = /* glsl */ `
  precision highp float;
  ${LOGDEPTH_PARS_FRAG}
  uniform vec3 uMoonDir;
  uniform vec3 uCam;
  uniform float uDownrange;
  uniform float uFade;
  uniform float uTime;
  uniform float uScale;
  uniform float uCover;
  uniform vec2 uWind;
  uniform vec3 uTint;
  uniform float uFromAbove;
  varying vec3 vWorld;
  varying float vDist;

  ${noiseGlsl}

  void main() {
    ${LOGDEPTH_FRAG}
    vec2 q = (vec2(vWorld.x + uDownrange, vWorld.z) + uWind * uTime) * uScale;

    float base = fbm(q);
    float detail = fbm(q * 3.7 + 17.0);
    float d = base * 0.72 + detail * 0.28;
    float cover = smoothstep(uCover, uCover + 0.20, d);
    if (cover < 0.004) discard;

    // Tops catch the moon; undersides are in their own shadow. Which one you
    // are looking at is simply whether you are above the deck yet.
    vec3 top = uTint * (0.55 + 1.5 * max(0.0, uMoonDir.y));
    vec3 under = uTint * 0.16;
    vec3 col = mix(under, top, uFromAbove);
    // Relief so the deck is not a flat sheet.
    col *= 0.72 + 0.62 * smoothstep(0.35, 0.85, detail);

    float haze = 1.0 - exp(-vDist / 220000.0);
    col = mix(col, vec3(0.0075, 0.0120, 0.0230), haze * 0.9);

    float alpha = cover * uFade * (1.0 - smoothstep(0.86, 1.0, vDist / float(${OUTER})));
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Ground, coastline and sea beneath the pad. */
export function Terrain({ engine }: { engine: SimulationEngine }) {
  const group = useRef<THREE.Group>(null);
  const geo = useMemo(() => ringGeometry(INNER, OUTER, 150, 128), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: groundVert,
        fragmentShader: groundFrag,
        transparent: true,
        depthWrite: true,
        uniforms: {
          uCurve: { value: 1 / (2 * R_EARTH) },
          uMoonDir: { value: MOON_DIR },
          uCam: { value: new THREE.Vector3() },
          uDownrange: { value: 0 },
          uAlt: { value: 0 },
          uFade: { value: 1 },
          uPlume: { value: 0 },
        },
      }),
    [],
  );

  useFrame(({ camera }) => {
    const s = engine.snapshot();
    const alt = s.telemetry.altitude;
    // Hands over to the Earth sphere, which is fully faded in by 42 km.
    const fade = 1 - THREE.MathUtils.smoothstep(alt, 20_000, 40_000);
    mat.uniforms["uFade"]!.value = fade;
    mat.uniforms["uAlt"]!.value = alt;
    mat.uniforms["uDownrange"]!.value = s.telemetry.downrange;
    mat.uniforms["uPlume"]!.value = s.plume;
    (mat.uniforms["uCam"]!.value as THREE.Vector3).copy(camera.position);
    if (group.current) {
      group.current.visible = fade > 0.002;
      // A few metres under the pad apron so the two never fight for depth.
      group.current.position.y = -alt - 4;
    }
  });

  return (
    <group ref={group}>
      <mesh geometry={geo} material={mat} renderOrder={-15} frustumCulled={false} />
    </group>
  );
}

/**
 * One cloud deck at a fixed altitude. Fades out as the vehicle passes through
 * it — an infinitely thin sheet seen edge-on is the one angle that gives the
 * trick away.
 */
function CloudDeck({
  engine,
  altitude,
  scale,
  cover,
  tint,
  order,
}: {
  engine: SimulationEngine;
  altitude: number;
  scale: number;
  cover: number;
  tint: string;
  order: number;
}) {
  const group = useRef<THREE.Group>(null);
  const geo = useMemo(() => ringGeometry(400, OUTER, 110, 96), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: cloudVert,
        fragmentShader: cloudFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uCurve: { value: 1 / (2 * R_EARTH) },
          uMoonDir: { value: MOON_DIR },
          uCam: { value: new THREE.Vector3() },
          uDownrange: { value: 0 },
          uFade: { value: 0 },
          uTime: { value: 0 },
          uScale: { value: scale },
          uCover: { value: cover },
          uWind: { value: new THREE.Vector2(1, 0) },
          uTint: { value: new THREE.Color(tint) },
          uFromAbove: { value: 0 },
        },
      }),
    [scale, cover, tint],
  );

  useFrame(({ camera, clock }) => {
    const s = engine.snapshot();
    const alt = s.telemetry.altitude;
    const rel = altitude - alt; // deck height relative to the vehicle
    // Thin out on approach, and retire once the planet takes over.
    const pass = THREE.MathUtils.smoothstep(Math.abs(rel), 120, 900);
    const fade = pass * (1 - THREE.MathUtils.smoothstep(alt, 26_000, 46_000));
    mat.uniforms["uFade"]!.value = fade;
    mat.uniforms["uDownrange"]!.value = s.telemetry.downrange;
    // Density follows the reported cloud cover, which is the same number the
    // weather panel prints and the launch poll gates on. A lower threshold
    // means more of the noise field clears it, so more cloud.
    mat.uniforms["uCover"]!.value = THREE.MathUtils.lerp(
      cover + 0.22,
      cover - 0.2,
      THREE.MathUtils.clamp(s.weather.cloudCover / 100, 0, 1),
    );
    // Decks drift downwind rather than always along +X.
    const wind = (s.weather.windDirection * Math.PI) / 180;
    mat.uniforms["uWind"]!.value.set(Math.cos(wind), Math.sin(wind)).multiplyScalar(
      s.weather.windSpeed,
    );
    mat.uniforms["uTime"]!.value = clock.elapsedTime;
    mat.uniforms["uFromAbove"]!.value = THREE.MathUtils.smoothstep(alt, altitude - 400, altitude + 900);
    (mat.uniforms["uCam"]!.value as THREE.Vector3).copy(camera.position);
    if (group.current) {
      group.current.visible = fade > 0.003;
      group.current.position.y = rel;
    }
  });

  return (
    <group ref={group}>
      <mesh geometry={geo} material={mat} renderOrder={order} frustumCulled={false} />
    </group>
  );
}

/** Cumulus at 1.6 km and cirrus at 9 km — the two decks the vehicle climbs through. */
export function CloudDecks({ engine }: { engine: SimulationEngine }) {
  return (
    <>
      <CloudDeck engine={engine} altitude={1_600} scale={0.00016} cover={0.46} tint="#8e9cb4" order={-12} />
      <CloudDeck engine={engine} altitude={9_000} scale={0.000045} cover={0.56} tint="#7d8ba6" order={-13} />
    </>
  );
}
