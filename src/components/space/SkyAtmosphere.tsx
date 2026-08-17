import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  LOGDEPTH_FRAG,
  LOGDEPTH_PARS_FRAG,
  LOGDEPTH_PARS_VERT,
  LOGDEPTH_VERT,
} from "./shaderChunks";
import { MOON_DIR, R_EARTH, SUN_DIR, earthLimbAngle } from "./celestial";
import type { SimulationEngine } from "@/sim/engine";

/**
 * Sky + deep space background.
 *
 * A single inverted sphere whose fragment shader does:
 *  - altitude-dependent Rayleigh/Mie style scattering (blue -> pale -> black)
 *  - procedural star field with colour temperature + magnitude distribution
 *  - Milky Way band and faint nebulosity via fbm
 *  - moon disc with limb darkening, ground/city airglow near the horizon
 */

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const skyFrag = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform float uAltitude;   // metres
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uSpace;      // 0 at sea level, 1 above the atmosphere
  uniform float uLimb;       // angular radius of the Earth from nadir, radians

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vnoise(vec3 x) {
    vec3 p = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(p), hash(p + vec3(1,0,0)), f.x),
                   mix(hash(p + vec3(0,1,0)), hash(p + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(p + vec3(0,0,1)), hash(p + vec3(1,0,1)), f.x),
                   mix(hash(p + vec3(0,1,1)), hash(p + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += vnoise(p) * a; p *= 2.02; a *= 0.5; }
    return v;
  }

  // layered star field: three magnitude tiers so density has depth
  vec3 stars(vec3 dir) {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float scale = 190.0 * pow(2.6, float(i));
      vec3 g = dir * scale;
      vec3 cell = floor(g);
      vec3 f = fract(g) - 0.5;
      float h = hash(cell + float(i) * 7.3);
      float thresh = 0.982 - float(i) * 0.006;
      if (h > thresh) {
        vec2 off = vec2(hash(cell + 1.7), hash(cell + 3.1)) - 0.5;
        float d = length(f.xy - off * 0.6) + abs(f.z) * 0.5;
        float mag = pow(hash(cell + 5.5), 3.0);
        float twinkle = 0.78 + 0.22 * sin(uTime * (1.5 + h * 6.0) + h * 40.0);
        float core = exp(-d * (60.0 + 90.0 * mag)) * (0.35 + mag * 2.4);
        // colour temperature: cool blue-white to warm orange
        float ct = hash(cell + 9.9);
        vec3 col = mix(vec3(0.68, 0.78, 1.0), vec3(1.0, 0.80, 0.62), ct);
        col = mix(col, vec3(1.0), 0.35);
        // Scintillation is the atmosphere, not the star. Above it they go hard
        // and steady, which is one of the clearest cues that you have left.
        twinkle = mix(twinkle, 1.0, uSpace);
        acc += col * core * twinkle / (1.0 + float(i) * 0.6);
      }
    }
    return acc;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float up = dir.y;

    float space = uSpace;
    float dens = 1.0 - space;

    // The planet fills every direction within uLimb of nadir. The sky sphere is
    // drawn with depth testing off, so the globe's geometry cannot occlude it —
    // the horizon has to be worked out analytically here.
    float nadirAng = acos(clamp(-dir.y, -1.0, 1.0));
    float belowLimb = smoothstep(uLimb + 0.006, uLimb - 0.006, nadirAng);

    // --- night sky scattering -------------------------------------------
    // optical depth grows toward the horizon
    float horizon = pow(1.0 - clamp(abs(up), 0.0, 1.0), 3.4);
    vec3 zenith = vec3(0.008, 0.014, 0.033);
    vec3 mid    = vec3(0.010, 0.022, 0.048);
    vec3 low    = vec3(0.020, 0.034, 0.058);
    vec3 sky = mix(zenith, mid, smoothstep(0.75, 0.05, up));
    sky = mix(sky, low, horizon * 0.6);

    // city / facility airglow hugging the horizon
    float glow = pow(max(0.0, 1.0 - abs(up) * 16.0), 3.2);
    sky += vec3(0.075, 0.048, 0.022) * glow * dens * 0.7;

    // moon scattering halo
    float mdot = max(0.0, dot(dir, uMoonDir));
    sky += vec3(0.10, 0.13, 0.20) * pow(mdot, 26.0) * dens * 1.5;
    sky += vec3(0.04, 0.06, 0.11) * pow(mdot, 4.0) * dens * 0.5;

    // sun below horizon: faint residual twilight opposite the moon
    float sdot = max(0.0, dot(dir, uSunDir));
    sky += vec3(0.05, 0.035, 0.02) * pow(sdot, 8.0) * dens;

    sky *= dens;

    // --- deep space ------------------------------------------------------
    // milky way band along a tilted great circle
    vec3 axis = normalize(vec3(0.35, 0.55, -0.76));
    float band = 1.0 - abs(dot(dir, axis));
    float mw = pow(clamp(band, 0.0, 1.0), 8.0);
    float clumps = fbm(dir * 6.0 + 11.0);
    vec3 mwCol = mix(vec3(0.10, 0.12, 0.20), vec3(0.24, 0.21, 0.19), clumps) * mw * (0.45 + clumps * 0.9);
    // dust lanes
    mwCol *= 0.35 + 0.65 * smoothstep(0.25, 0.75, fbm(dir * 14.0 + 3.0));

    // faint large-scale nebulosity
    float neb = pow(fbm(dir * 2.2 + 27.0), 2.2);
    vec3 nebCol = mix(vec3(0.04, 0.06, 0.12), vec3(0.11, 0.05, 0.10), fbm(dir * 3.3)) * neb * 0.55;

    vec3 st = stars(dir);
    // stars are dimmed by the atmosphere near the horizon at low altitude
    float extinction = mix(1.0 - horizon * 0.85, 1.0, space);
    vec3 deep = (st * extinction) + (mwCol + nebCol) * (0.35 + 0.65 * space);

    vec3 col = sky + deep;

    // --- moon disc -------------------------------------------------------
    float md = dot(dir, uMoonDir);
    float ang = acos(clamp(md, -1.0, 1.0));
    float radius = 0.0092;
    if (ang < radius) {
      float t = ang / radius;
      vec3 n = normalize(dir - uMoonDir * 0.0);
      float limb = sqrt(max(0.0, 1.0 - t * t));
      float maria = smoothstep(0.42, 0.62, fbm(dir * 620.0));
      vec3 moon = mix(vec3(0.60, 0.60, 0.63), vec3(0.90, 0.89, 0.86), maria);
      float craters = smoothstep(0.55, 0.9, fbm(dir * 1500.0));
      moon *= 0.82 + 0.30 * craters;
      col = mix(col, moon * (0.55 + 0.55 * limb) * mix(1.0, 1.25, space), smoothstep(radius, radius * 0.86, ang));
    }

    // --- the sun ---------------------------------------------------------
    // Below the atmosphere it is simply not up; above it, it emerges from
    // behind the Earth as the horizon drops away with altitude. That crossing
    // is the orbital sunrise, and it lands at roughly parking-orbit altitude.
    float sunVis = space * (1.0 - belowLimb);
    if (sunVis > 0.001) {
      float sunAng = acos(clamp(sdot, -1.0, 1.0));
      float radius = 0.0082;
      // Limb darkening across the disc, then two corona falloffs: a tight one
      // for the glare core and a wide one for the scattered halo.
      float t = clamp(sunAng / radius, 0.0, 1.0);
      float disc = smoothstep(radius, radius * 0.93, sunAng) * (1.0 - 0.35 * t * t);
      float corona = pow(max(0.0, sdot), 2200.0) * 2.2 + pow(max(0.0, sdot), 140.0) * 0.30;
      vec3 sunCol = vec3(1.0, 0.965, 0.92);
      col += sunCol * (disc * 7.5 + corona) * sunVis;
    }

    // horizon terrain shelf so the ground reads dark against the sky
    if (up < 0.0 && space < 0.35) {
      float k = smoothstep(0.0, -0.03, up);
      col = mix(col, vec3(0.012, 0.014, 0.017), k * (1.0 - space * 2.4));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function Sky({ engine }: { engine: SimulationEngine }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        uniforms: {
          uAltitude: { value: 0 },
          uTime: { value: 0 },
          uSunDir: { value: SUN_DIR },
          uMoonDir: { value: MOON_DIR },
          uSpace: { value: 0 },
          uLimb: { value: Math.PI / 2 },
        },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    [],
  );
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock, camera }) => {
    const alt = engine.snapshot().telemetry.altitude;
    mat.uniforms["uTime"]!.value = clock.elapsedTime;
    mat.uniforms["uAltitude"]!.value = alt;
    mat.uniforms["uSpace"]!.value = THREE.MathUtils.clamp((alt - 9_000) / 78_000, 0, 1);
    mat.uniforms["uLimb"]!.value = earthLimbAngle(alt);
    if (ref.current) ref.current.position.copy(camera.position);
  });
  return (
    <mesh ref={ref} material={mat} renderOrder={-1000} frustumCulled={false}>
      <sphereGeometry args={[9000, 48, 32]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ Earth */

const earthVert = /* glsl */ `
  ${LOGDEPTH_PARS_VERT}
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
    ${LOGDEPTH_VERT}
  }
`;

const earthFrag = /* glsl */ `
  precision highp float;
  ${LOGDEPTH_PARS_FRAG}
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec2 vUv;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uTime;
  uniform vec3 uCam;
  uniform float uFade;
  /** 0 far away, 1 when the surface fills the frame — drives detail octaves. */
  uniform float uNear;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 x){
    vec2 p = floor(x), f = fract(x);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(p), hash(p+vec2(1,0)), f.x), mix(hash(p+vec2(0,1)), hash(p+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<6;i++){ v+=vn(p)*a; p*=2.05; a*=0.5;} return v; }

  void main() {
    ${LOGDEPTH_FRAG}
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCam - vWorld);
    float sun = dot(N, uSunDir);
    float day = smoothstep(-0.12, 0.22, sun);
    float lambert = max(0.0, sun);
    // The moon is up over the launch site, so the night side is not black — it
    // is dim, cold and blue, which is what gives the dark hemisphere shape.
    float moon = max(0.0, dot(N, uMoonDir));

    vec2 uv = vUv * vec2(6.0, 3.0);
    float cont = fbm(uv * 1.4);
    // Coastlines sharpen as the surface fills the frame; from far away the
    // extra octaves would just alias into noise.
    float land = smoothstep(0.52, 0.58 - uNear * 0.02, cont + (fbm(uv * 7.0) - 0.5) * 0.06 * uNear);
    float ice = smoothstep(0.82, 0.95, abs(vUv.y - 0.5) * 2.0);

    vec3 ocean = mix(vec3(0.012, 0.055, 0.14), vec3(0.03, 0.12, 0.26), fbm(uv * 3.0));
    vec3 green = mix(vec3(0.09, 0.14, 0.06), vec3(0.20, 0.19, 0.11), fbm(uv * 6.0));
    vec3 desert = vec3(0.34, 0.27, 0.15);
    vec3 ground = mix(green, desert, smoothstep(0.55, 0.75, fbm(uv * 2.2 + 5.0)));
    vec3 surface = mix(ocean, ground, land);
    surface = mix(surface, vec3(0.86, 0.90, 0.94), ice * 0.9);
    // Close-range relief: terrain mottling that only resolves near the surface.
    surface *= 1.0 + (fbm(uv * 26.0) - 0.5) * 0.45 * uNear * land;

    // ocean specular — sun glint, plus a broader, softer moon glitter path
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(0.0, dot(N, H)), 220.0) * (1.0 - land) * 1.6;
    vec3 Hm = normalize(uMoonDir + V);
    float moonGlint = pow(max(0.0, dot(N, Hm)), 90.0) * (1.0 - land) * 0.5;

    // animated cloud deck, with a second finer layer up close
    vec2 cuv = uv * 2.1 + vec2(uTime * 0.004, 0.0);
    float cl = smoothstep(0.48, 0.72, fbm(cuv)) * smoothstep(0.3, 0.6, fbm(cuv * 0.6 + 9.0));
    cl = mix(cl, cl * (0.55 + 0.9 * fbm(cuv * 5.0 + 31.0)), uNear * 0.8);

    vec3 lit = surface * (0.05 + 0.95 * lambert);
    lit += vec3(spec) * day * 0.6;
    lit = mix(lit, vec3(0.76, 0.80, 0.87) * (0.06 + 0.92 * lambert), cl * 0.8);

    // moonlight: cold, weak, and it lights the cloud tops more than the ground
    float night = 1.0 - day;
    vec3 moonlit = vec3(0.16, 0.21, 0.34) * moon * night * (0.35 + 1.5 * cl) + vec3(moonGlint) * night * 0.6;

    // city lights along coasts/land, dimmed under cloud
    float cityMask = land * smoothstep(0.55, 0.78, fbm(uv * 9.0 + 3.7));
    // Up close the lights break into distinct conurbations rather than a wash.
    cityMask *= mix(1.0, smoothstep(0.35, 0.72, fbm(uv * 34.0 + 12.0)), uNear);
    vec3 city = vec3(1.0, 0.72, 0.36) * cityMask * night * 0.75 * (1.0 - cl * 0.8);

    // Limb scattering. The fresnel is narrow and tied to the sunlit side so it
    // draws a thin blue arc on the horizon; the previous broad, sun-independent
    // term covered the whole visible disc, which is what washed the frame out
    // when the camera sat close to the surface.
    float fres = pow(1.0 - max(0.0, dot(N, V)), 4.5);
    vec3 airglow = vec3(0.20, 0.42, 0.92) * fres * (0.08 + 0.85 * lambert);
    // Nightglow: the thin green-teal band that sits over the dark limb. It is
    // what stops the night side from ending in a hard black edge.
    airglow += vec3(0.06, 0.20, 0.16) * pow(1.0 - max(0.0, dot(N, V)), 7.0) * night * 0.9;

    vec3 col = lit * day + moonlit + surface * 0.008 + city + airglow;

    // The planet is a backdrop, not a light source. Bloom's threshold is 0.95,
    // and anything brighter than that here smears across the vehicle. A soft
    // knee rolls the sunlit limb off instead of letting it clip to white.
    col -= max(vec3(0.0), col - 0.60) * 0.62;
    col = min(col, vec3(0.90));

    gl_FragColor = vec4(col, uFade);
  }
`;

/**
 * Altitude band over which the planet fades in. It is timed against the two
 * things it replaces — the pad's ground plane, retired at 30 km, and the sky
 * shader's dark terrain shelf, which fades out by 36 km — so the ground under
 * the vehicle cross-dissolves instead of one layer popping in over another.
 */
const EARTH_FADE_LO = 22_000;
const EARTH_FADE_HI = 42_000;

/**
 * Thickness of the atmosphere shell used for the limb halo. The halo is only
 * meaningful seen from outside: with the camera inside the shell every fragment
 * is at grazing incidence and the additive blend covers the entire frame.
 */
const ATMOSPHERE_H = 90_000;

/**
 * Distance at which the planet stops receding and starts shrinking instead.
 * The camera's far plane is 40,000 km but the cruise runs out to 240,000 km, so
 * past this the globe is drawn nearer and scaled down by the same factor —
 * identical angular size, always inside the frustum.
 */
const MAX_EARTH_DIST = 12_000_000;

export function Earth({ engine }: { engine: SimulationEngine }) {
  const group = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: earthFrag,
        transparent: true,
        uniforms: {
          uSunDir: { value: SUN_DIR },
          uMoonDir: { value: MOON_DIR },
          uTime: { value: 0 },
          uCam: { value: new THREE.Vector3() },
          uFade: { value: 0 },
          uNear: { value: 0 },
        },
      }),
    [],
  );
  const haloMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uSunDir: { value: SUN_DIR },
          uCam: { value: new THREE.Vector3() },
          uFade: { value: 0 },
        },
        vertexShader: /* glsl */ `
          ${LOGDEPTH_PARS_VERT}
          varying vec3 vN; varying vec3 vW;
          void main(){
            vN = normalize(normalMatrix * normal);
            vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xyz;
            gl_Position = projectionMatrix*viewMatrix*wp;
            ${LOGDEPTH_VERT}
          }
        `,
        fragmentShader: /* glsl */ `
          ${LOGDEPTH_PARS_FRAG}
          varying vec3 vN; varying vec3 vW;
          uniform vec3 uSunDir; uniform vec3 uCam; uniform float uFade;
          void main(){
            ${LOGDEPTH_FRAG}
            vec3 N = normalize(vN);
            vec3 V = normalize(uCam - vW);
            float f = pow(max(0.0, 1.0 - abs(dot(N, V))), 3.4);
            float s = max(0.0, dot(-N, uSunDir));
            vec3 c = mix(vec3(0.12,0.30,0.80), vec3(0.48,0.68,1.0), s);
            gl_FragColor = vec4(c * f * (0.10 + 0.95 * s) * uFade, f * (0.15 + 0.85 * s) * uFade);
          }
        `,
      }),
    [],
  );

  useFrame(({ clock, camera }) => {
    const t = engine.snapshot().telemetry;
    const alt = t.altitude;

    const fade = THREE.MathUtils.smoothstep(alt, EARTH_FADE_LO, EARTH_FADE_HI);
    mat.uniforms["uFade"]!.value = fade;

    if (group.current) {
      group.current.visible = fade > 0.001;
      if (group.current.visible) {
        // The vehicle is drawn at the origin and the world moves beneath it, so
        // the planet centre has to sit one altitude further down than the pad —
        // otherwise the surface stays pinned at the vehicle's feet and reads as
        // a flat slab under the rocket instead of a receding globe.
        const centre = R_EARTH + alt;
        const k = Math.min(1, MAX_EARTH_DIST / centre);
        // A little below the pad's ground plane, so the two do not z-fight
        // during the few kilometres where both are drawn.
        group.current.position.set(0, -(centre + 300) * k, 0);
        group.current.scale.setScalar(k);
        // Downrange motion rotates the globe beneath the flight path. About Z,
        // not Y: the vehicle flies along +X, so the ground has to slide back
        // along -X underneath it. Rotating about Y slid it sideways instead.
        group.current.rotation.z = t.downrange / R_EARTH;
      }
    }

    // The halo is an outside-in effect. Below the top of the shell the camera is
    // enclosed by it and the additive blend covers the whole frame, which is
    // what buried the vehicle on the way up.
    const haloFade = THREE.MathUtils.smoothstep(alt, ATMOSPHERE_H * 1.15, ATMOSPHERE_H * 2.2);
    haloMat.uniforms["uFade"]!.value = haloFade;
    if (halo.current) halo.current.visible = haloFade > 0.002;

    // Detail octaves only pay for themselves while the surface is close enough
    // to resolve them; at cruise distance they would alias into noise.
    mat.uniforms["uNear"]!.value = 1 - THREE.MathUtils.smoothstep(alt, 150_000, 900_000);

    mat.uniforms["uTime"]!.value = clock.elapsedTime;
    (mat.uniforms["uCam"]!.value as THREE.Vector3).copy(camera.position);
    (haloMat.uniforms["uCam"]!.value as THREE.Vector3).copy(camera.position);
  });

  return (
    <group ref={group} visible={false}>
      <mesh material={mat} renderOrder={-20}>
        <sphereGeometry args={[R_EARTH, 192, 112]} />
      </mesh>
      <mesh ref={halo} material={haloMat} renderOrder={-19} visible={false}>
        <sphereGeometry args={[R_EARTH + ATMOSPHERE_H, 96, 64]} />
      </mesh>
    </group>
  );
}

/** Thin atmospheric shell seen from outside once the vehicle is high up. */
export function HighAltitudeHaze({ engine }: { engine: SimulationEngine }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#5d9bd8"),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );
  useFrame(({ camera }) => {
    const alt = engine.snapshot().telemetry.altitude;
    // in-atmosphere veiling glare that thins with altitude
    mat.opacity = 0.16 * Math.exp(-alt / 14_000);
    if (ref.current) {
      ref.current.position.copy(camera.position);
      ref.current.visible = mat.opacity > 0.004;
    }
  });
  return (
    <mesh ref={ref} material={mat} frustumCulled={false}>
      <sphereGeometry args={[4200, 24, 16]} />
    </mesh>
  );
}


/* -------------------------------------------------------------------- Mars */

const marsFrag = /* glsl */ `
  precision highp float;
  ${LOGDEPTH_PARS_FRAG}
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec2 vUv;
  uniform vec3 uSunDir;
  uniform vec3 uCam;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 x){
    vec2 p = floor(x), f = fract(x);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(p), hash(p+vec2(1,0)), f.x), mix(hash(p+vec2(0,1)), hash(p+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<6;i++){ v+=vn(p)*a; p*=2.07; a*=0.5;} return v; }

  void main() {
    ${LOGDEPTH_FRAG}
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCam - vWorld);
    float sun = dot(N, uSunDir);
    float day = smoothstep(-0.15, 0.25, sun);

    vec2 uv = vUv * vec2(5.0, 2.5);

    // Basalt plains through oxidised dust, with darker albedo features.
    float terrain = fbm(uv * 2.2);
    float dust = fbm(uv * 5.5 + 7.0);
    vec3 dark  = vec3(0.34, 0.16, 0.10);
    vec3 rust  = vec3(0.62, 0.30, 0.16);
    vec3 pale  = vec3(0.78, 0.51, 0.32);
    vec3 surface = mix(dark, rust, smoothstep(0.35, 0.62, terrain));
    surface = mix(surface, pale, smoothstep(0.55, 0.85, dust) * 0.55);

    // Craters: sparse ring highlights.
    float crater = smoothstep(0.72, 0.78, fbm(uv * 11.0 + 21.0));
    surface = mix(surface, surface * 0.72, crater);

    // Polar caps.
    float pole = smoothstep(0.80, 0.95, abs(vUv.y - 0.5) * 2.0);
    surface = mix(surface, vec3(0.90, 0.90, 0.92), pole * 0.85);

    vec3 lit = surface * (0.05 + 1.15 * max(0.0, sun));

    // Thin dusty atmosphere on the limb.
    float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
    vec3 haze = vec3(0.72, 0.45, 0.30) * fres * (0.20 + 1.1 * max(0.0, sun));

    gl_FragColor = vec4(lit * day + surface * 0.02 + haze, 1.0);
  }
`;

/**
 * Mars. Grows smoothly from a distant point to a hero object as the cruise
 * progresses, so the journey reads as a journey rather than a jump cut.
 */
export function Mars({ engine }: { engine: SimulationEngine }) {
  const group = useRef<THREE.Group>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: marsFrag,
        uniforms: {
          // The scene's one sun, so the terminator on Mars agrees with the light
          // on the vehicle instead of coming from its own private direction.
          uSunDir: { value: SUN_DIR },
          uCam: { value: new THREE.Vector3() },
        },
      }),
    [],
  );

  useFrame(({ camera, clock }) => {
    const s = engine.snapshot();
    const p = s.telemetry.marsProgress;
    if (!group.current) return;

    group.current.visible = p > 0.001;
    if (p <= 0.001) return;

    // Approach curve: distance closes as the journey completes, so the disc
    // grows continuously instead of appearing at full size.
    const distance = THREE.MathUtils.lerp(90_000, 900, Math.pow(p, 1.7));
    // Mars has to sit AHEAD of the vehicle. The stack flies nose-first along
    // +X once it has pitched over, so the old position — dominated by -X and
    // -Z — put the destination behind the tail: the spacecraft was flying away
    // from Mars with its engine firing straight at it. Ahead and ~28° off the
    // nose keeps it in frame on the follow shot without sitting on the axis.
    group.current.position.set(distance * 0.88, distance * 0.2, -distance * 0.42);
    group.current.rotation.y = clock.elapsedTime * 0.008;
    (mat.uniforms["uCam"]!.value as THREE.Vector3).copy(camera.position);
  });

  return (
    <group ref={group} visible={false}>
      <mesh material={mat}>
        <sphereGeometry args={[340, 96, 64]} />
      </mesh>
    </group>
  );
}
