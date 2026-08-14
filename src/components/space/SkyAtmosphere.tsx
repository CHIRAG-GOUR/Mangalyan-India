import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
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
        acc += col * core * twinkle / (1.0 + float(i) * 0.6);
      }
    }
    return acc;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float up = dir.y;

    // 0 at sea level, 1 above the atmosphere
    float space = clamp((uAltitude - 9000.0) / 78000.0, 0.0, 1.0);
    float dens = 1.0 - space;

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
          uSunDir: { value: new THREE.Vector3(-0.4, -0.25, 0.85).normalize() },
          uMoonDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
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
    mat.uniforms["uTime"]!.value = clock.elapsedTime;
    mat.uniforms["uAltitude"]!.value = engine.snapshot().telemetry.altitude;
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
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const earthFrag = /* glsl */ `
  precision highp float;
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec2 vUv;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform vec3 uCam;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 x){
    vec2 p = floor(x), f = fract(x);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(p), hash(p+vec2(1,0)), f.x), mix(hash(p+vec2(0,1)), hash(p+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<6;i++){ v+=vn(p)*a; p*=2.05; a*=0.5;} return v; }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCam - vWorld);
    float sun = dot(N, uSunDir);
    float day = smoothstep(-0.12, 0.22, sun);

    vec2 uv = vUv * vec2(6.0, 3.0);
    float cont = fbm(uv * 1.4);
    float land = smoothstep(0.52, 0.58, cont);
    float ice = smoothstep(0.82, 0.95, abs(vUv.y - 0.5) * 2.0);

    vec3 ocean = mix(vec3(0.012, 0.055, 0.14), vec3(0.03, 0.12, 0.26), fbm(uv * 3.0));
    vec3 green = mix(vec3(0.09, 0.14, 0.06), vec3(0.20, 0.19, 0.11), fbm(uv * 6.0));
    vec3 desert = vec3(0.34, 0.27, 0.15);
    vec3 ground = mix(green, desert, smoothstep(0.55, 0.75, fbm(uv * 2.2 + 5.0)));
    vec3 surface = mix(ocean, ground, land);
    surface = mix(surface, vec3(0.86, 0.90, 0.94), ice * 0.9);

    // ocean specular sun glint
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(0.0, dot(N, H)), 220.0) * (1.0 - land) * 1.6;

    // animated cloud deck
    vec2 cuv = uv * 2.1 + vec2(uTime * 0.004, 0.0);
    float cl = smoothstep(0.48, 0.72, fbm(cuv)) * smoothstep(0.3, 0.6, fbm(cuv * 0.6 + 9.0));
    vec3 lit = surface * (0.06 + 1.15 * max(0.0, sun));
    lit += vec3(spec) * day;
    lit = mix(lit, vec3(0.85, 0.88, 0.93) * (0.1 + 1.25 * max(0.0, sun)), cl * 0.85);

    // night side: city lights along coasts/land
    float cityMask = land * smoothstep(0.55, 0.78, fbm(uv * 9.0 + 3.7));
    float night = 1.0 - day;
    vec3 city = vec3(1.0, 0.72, 0.36) * cityMask * night * 0.55 * (1.0 - cl * 0.8);

    // atmospheric limb scattering
    float fres = pow(1.0 - max(0.0, dot(N, V)), 3.0);
    vec3 airglow = vec3(0.22, 0.45, 0.95) * fres * (0.25 + 1.5 * max(0.0, sun));

    vec3 col = lit * day + surface * 0.012 + city + airglow;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const R_EARTH = 6_371_000;

export function Earth({ engine }: { engine: SimulationEngine }) {
  const group = useRef<THREE.Group>(null);
  const sunDir = useMemo(() => new THREE.Vector3(-0.4, 0.32, 0.86).normalize(), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: earthFrag,
        uniforms: {
          uSunDir: { value: sunDir },
          uTime: { value: 0 },
          uCam: { value: new THREE.Vector3() },
        },
      }),
    [sunDir],
  );
  const haloMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uSunDir: { value: sunDir }, uCam: { value: new THREE.Vector3() } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vW;
          void main(){ vN = normalize(normalMatrix * normal); vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vN; varying vec3 vW;
          uniform vec3 uSunDir; uniform vec3 uCam;
          void main(){
            vec3 N = normalize(vN);
            vec3 V = normalize(uCam - vW);
            float f = pow(max(0.0, 1.0 - abs(dot(N, V))), 2.6);
            float s = max(0.0, dot(-N, uSunDir));
            vec3 c = mix(vec3(0.14,0.34,0.85), vec3(0.55,0.72,1.0), s);
            gl_FragColor = vec4(c * f * (0.25 + 1.4 * s), f * (0.2 + 0.8 * s));
          }
        `,
      }),
    [sunDir],
  );

  useFrame(({ clock, camera }) => {
    const t = engine.snapshot().telemetry;
    const alt = t.altitude;
    const visible = alt > 22_000;
    if (group.current) {
      group.current.visible = visible;
      // planet centre stays below the vehicle; downrange motion rotates the globe
      group.current.position.set(0, -R_EARTH, 0);
      group.current.rotation.y = t.downrange / R_EARTH;
    }
    mat.uniforms["uTime"]!.value = clock.elapsedTime;
    (mat.uniforms["uCam"]!.value as THREE.Vector3).copy(camera.position);
    (haloMat.uniforms["uCam"]!.value as THREE.Vector3).copy(camera.position);
  });

  return (
    <group ref={group} visible={false}>
      <mesh material={mat}>
        <sphereGeometry args={[R_EARTH, 160, 96]} />
      </mesh>
      <mesh material={haloMat}>
        <sphereGeometry args={[R_EARTH * 1.022, 96, 64]} />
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
  const sunDir = useMemo(() => new THREE.Vector3(0.55, 0.28, 0.79).normalize(), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: marsFrag,
        uniforms: {
          uSunDir: { value: sunDir },
          uCam: { value: new THREE.Vector3() },
        },
      }),
    [sunDir],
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
    group.current.position.set(-distance * 0.35, distance * 0.22, -distance);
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
