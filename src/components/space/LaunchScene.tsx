import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  EffectComposer,
  Bloom,
  Vignette,
  ToneMapping,
  ChromaticAberration,
  Noise,
  SMAA,
} from "@react-three/postprocessing";
import {
  BlendFunction,
  ToneMappingMode,
  type NoiseEffect,
  type VignetteEffect,
} from "postprocessing";
import { PSLV } from "./PSLV";
import { LaunchComplex } from "./LaunchComplex";
import { Plume } from "./Plume";
import { SmokeField, WaterDeluge } from "./SmokeField";
import { Sky, Earth, Mars, HighAltitudeHaze } from "./SkyAtmosphere";
import { SUN_DIR, MOON_DIR, sunElevation } from "./celestial";
import { Terrain, CloudDecks } from "./Terrain";
import { CameraRig } from "./CameraRig";
import { DetachedHardware } from "./DetachedHardware";
import { Selection } from "./Selection";
import type { SimulationEngine } from "@/sim/engine";
import { missionAudio } from "@/lib/audio";
import { viewStore } from "@/sim/viewStore";

/**
 * The launch complex geometry was authored for a 118 m vehicle. PSLV-XL is
 * 44.4 m, so the whole facility is scaled to match — which keeps every piece
 * of its detail while putting the tower at roughly the height of the Mobile
 * Service Tower at Sriharikota.
 */
const FACILITY_SCALE = 0.52;

/**
 * The vehicle sits at the origin and the world moves beneath it. At orbital
 * altitudes the numbers get large enough to lose float precision, so the
 * vehicle stays put and the ground drops away instead.
 */
function Vehicle({ engine }: { engine: SimulationEngine }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const s = engine.snapshot();
    if (!g.current) return;
    // Structural sway from acoustic and aerodynamic loading.
    const sway = s.shake * 0.0016 * Math.sin(clock.elapsedTime * 8.3);
    g.current.rotation.z = -(Math.PI / 2 - s.telemetry.pitch) + sway;
  });
  return (
    <group ref={g}>
      <PSLV engine={engine} />
      <Plume engine={engine} />
    </group>
  );
}

/** The pad drops away beneath the vehicle and is retired once far below. */
function Facility({ engine }: { engine: SimulationEngine }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current) return;
    const alt = engine.snapshot().telemetry.altitude;
    g.current.position.y = -alt;
    g.current.visible = alt < 30_000;
  });
  return (
    <group ref={g}>
      <group scale={FACILITY_SCALE}>
        <LaunchComplex engine={engine} />
      </group>
      <SmokeField engine={engine} mode={0} count={3600} />
      <SmokeField engine={engine} mode={1} count={2200} />
      <WaterDeluge engine={engine} />
    </group>
  );
}

function Driver({ engine }: { engine: SimulationEngine }) {
  const dist = useRef(200);
  const lastEventCount = useRef(0);
  const lastBeep = useRef(999);

  useFrame((_, dt) => {
    engine.update(dt);
    engine.updateDeluge(dt);
    const s = engine.snapshot();

    const interior = viewStore.get().camera === "ONBOARD" && s.telemetry.altitude > 70_000;
    missionAudio.update(s, dist.current, interior);

    // Countdown ticks, one per second of the terminal count.
    if (s.state === "COUNTDOWN") {
      const sec = Math.ceil(s.countdown);
      if (sec !== lastBeep.current && sec >= 0 && sec <= 10) {
        lastBeep.current = sec;
        missionAudio.beep(sec <= 3 ? 1500 : 1150, 0.07, 0.05);
      }
    } else {
      lastBeep.current = 999;
    }

    if (s.events.length !== lastEventCount.current) {
      lastEventCount.current = s.events.length;
      missionAudio.radioCall();
    }
  });

  return <CameraRig engine={engine} onDistance={(d) => (dist.current = d)} />;
}

/**
 * Sea-level haze that thins out with altitude.
 *
 * Fog is an atmospheric effect, but the camera standoff grows to ~800 m in
 * space — well inside the pad's 400–2400 m fog band — so leaving it at its
 * ground values veiled the vehicle toward the fog colour in exactly the shots
 * that should show it most clearly.
 */
function AtmosphericFog({ engine }: { engine: SimulationEngine }) {
  const { scene } = useThree();
  const fog = useMemo(() => new THREE.Fog("#070a10", 400, 2400), []);
  useEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, fog]);
  useFrame(() => {
    const alt = engine.snapshot().telemetry.altitude;
    const space = THREE.MathUtils.clamp(alt / 26_000, 0, 1);
    fog.near = 400 + space * 60_000;
    fog.far = 2_400 + space * 600_000;
  });
  return null;
}

/**
 * Image-based lighting.
 *
 * Almost every surface on the vehicle and the pad runs at metalness 0.6–0.95,
 * and a metal with nothing to reflect shades to black — analytic lights alone
 * give it a couple of specular dots and no body. There was no environment on
 * the scene at all, which is the single biggest reason the hull read as a flat
 * grey silhouette once the pad floodlights fell away beneath it.
 *
 * This builds one small probe — dark sky above, planet bounce below, the moon
 * where the sky shader puts it — and rides its strength with altitude. It is
 * generated once and costs nothing per frame. The sun is deliberately absent:
 * it is below the horizon for most of the flight, and it arrives as a real
 * directional light at the point where it actually clears the limb.
 */
function EnvironmentProbe({ engine }: { engine: SimulationEngine }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const probe = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: { uMoonDir: { value: MOON_DIR } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform vec3 uMoonDir;
        void main() {
          vec3 d = normalize(vDir);
          float down = clamp(-d.y, 0.0, 1.0);
          // Ground/planet bounce below, deep space above.
          vec3 col = mix(vec3(0.010, 0.014, 0.026), vec3(0.048, 0.072, 0.115), pow(down, 0.7));
          // The moon: a broad cool key that gives curved metal a readable falloff.
          float m = max(0.0, dot(d, uMoonDir));
          col += vec3(0.42, 0.50, 0.66) * pow(m, 5.0) * 0.55;
          col += vec3(0.9, 0.93, 1.0) * pow(m, 340.0) * 3.0;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const geo = new THREE.SphereGeometry(50, 32, 24);
    probe.add(new THREE.Mesh(geo, mat));

    const target = pmrem.fromScene(probe, 0.03);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.35;

    return () => {
      scene.environment = null;
      target.dispose();
      pmrem.dispose();
      geo.dispose();
      mat.dispose();
    };
  }, [gl, scene]);

  useFrame(() => {
    const alt = engine.snapshot().telemetry.altitude;
    // On the pad the floodlights and the plume do the work and a strong ambient
    // would flatten them; in vacuum the probe is most of what shapes the hull.
    const space = THREE.MathUtils.clamp((alt - 20_000) / 80_000, 0, 1);
    scene.environmentIntensity = 0.35 + space * 0.75;
  });

  return null;
}

function Lighting({ engine }: { engine: SimulationEngine }) {
  const moon = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const alt = engine.snapshot().telemetry.altitude;
    // Above the atmosphere the fill light disappears and the sun takes over.
    const space = THREE.MathUtils.clamp((alt - 40_000) / 60_000, 0, 1);
    if (hemi.current) hemi.current.intensity = 0.16 * (1 - space) + 0.02;
    // Against an unlit black sky the silhouette is all that separates the
    // vehicle from the background, so the rim comes up as the fill drops.
    if (rim.current) rim.current.intensity = 0.9 + space * 0.9;

    // Orbital sunrise: the sun is 14.5° below the pad's horizon, and the
    // horizon drops away as the vehicle climbs. It clears the Earth's limb at
    // roughly parking-orbit altitude — hard, warm-white, and unmistakable.
    const up = sunElevation(alt);
    if (sun.current) sun.current.intensity = up * 5.5;
    // The moon key backs off as the sun takes over so the two never stack.
    if (moon.current) moon.current.intensity = (1.5 + space * 3.2) * (1 - up * 0.72);
  });
  return (
    <>
      <directionalLight
        ref={moon}
        position={[400, 320, -520]}
        intensity={1.5}
        color="#93b4e8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={1200}
        shadow-camera-left={-110}
        shadow-camera-right={110}
        shadow-camera-top={140}
        shadow-camera-bottom={-50}
        shadow-bias={-0.0004}
      />
      {/* The sun, placed along the shared scene sun direction. Off until the
          vehicle is high enough for it to clear the Earth's limb. */}
      <directionalLight
        ref={sun}
        position={[SUN_DIR.x * 800, SUN_DIR.y * 800, SUN_DIR.z * 800]}
        intensity={0}
        color="#fff4e6"
      />
      <hemisphereLight ref={hemi} args={["#1b2740", "#0a0b0d", 0.16]} />
      <pointLight position={[28, 10, 28]} intensity={2200} distance={180} decay={2} color="#8fb2e0" />
      {/* Rim light: keeps the vehicle readable in space without lighting the
          whole scene like daylight. */}
      <directionalLight ref={rim} position={[-180, 40, -140]} intensity={0.9} color="#9fc4ff" />
    </>
  );
}

/**
 * Altitude-dependent grade.
 *
 * The film-grain pass is SCREEN-blended, which lifts blacks — fine as a
 * control-room video artefact near the ground, but in vacuum it turns the sky
 * a milky grey and flattens the stars against it. The vignette is likewise
 * sized for the pad and eats the Earth's limb once it is in frame. Both are
 * mutated on the effect instances rather than through props, so the composer is
 * never rebuilt mid-flight.
 */
function PostGrade({
  engine,
  noise,
  vignette,
}: {
  engine: SimulationEngine;
  noise: React.RefObject<NoiseEffect | null>;
  vignette: React.RefObject<VignetteEffect | null>;
}) {
  useFrame(() => {
    const alt = engine.snapshot().telemetry.altitude;
    const space = THREE.MathUtils.clamp((alt - 20_000) / 70_000, 0, 1);
    if (noise.current) noise.current.blendMode.opacity.value = 0.045 * (1 - space * 0.82);
    if (vignette.current) vignette.current.darkness = 0.82 - space * 0.24;
  });
  return null;
}

function SceneContents({
  engine,
  noise,
  vignette,
}: {
  engine: SimulationEngine;
  noise: React.RefObject<NoiseEffect | null>;
  vignette: React.RefObject<VignetteEffect | null>;
}) {
  const { gl } = useThree();
  useMemo(() => {
    gl.toneMappingExposure = 1.0;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
  }, [gl]);

  return (
    <>
      <Sky engine={engine} />
      <Earth engine={engine} />
      <Mars engine={engine} />
      <HighAltitudeHaze engine={engine} />
      <Terrain engine={engine} />
      <CloudDecks engine={engine} />
      <EnvironmentProbe engine={engine} />
      <Lighting engine={engine} />
      <Facility engine={engine} />
      <Vehicle engine={engine} />
      <DetachedHardware engine={engine} />
      <Selection engine={engine} />
      <Driver engine={engine} />
      <AtmosphericFog engine={engine} />
      <PostGrade engine={engine} noise={noise} vignette={vignette} />
    </>
  );
}

export function LaunchScene({
  engine,
  onReady,
}: {
  engine: SimulationEngine;
  onReady?: () => void;
}) {
  const noise = useRef<NoiseEffect>(null);
  const vignette = useRef<VignetteEffect>(null);

  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      gl={{
        antialias: false,
        powerPreference: "high-performance",
        logarithmicDepthBuffer: true,
        toneMapping: THREE.ACESFilmicToneMapping,
      }}
      camera={{ position: [90, 34, 105], fov: 38, near: 0.2, far: 40_000_000 }}
      onCreated={({ scene }) => {
        scene.background = null;
        onReady?.();
      }}
    >
      <Suspense fallback={null}>
        <SceneContents engine={engine} noise={noise} vignette={vignette} />
        <EffectComposer multisampling={0}>
          {/*
            Bloom threshold sits above the plume's core brightness. The previous
            0.62 let the exhaust blow the entire frame to white for several
            seconds at ignition.
          */}
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.95} luminanceSmoothing={0.22} radius={0.75} />
          <ChromaticAberration offset={new THREE.Vector2(0.00035, 0.00045)} />
          <Noise ref={noise} premultiply blendFunction={BlendFunction.SCREEN} opacity={0.045} />
          <Vignette ref={vignette} eskil={false} offset={0.24} darkness={0.82} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <SMAA />
        </EffectComposer>
      </Suspense>
    </Canvas>
  );
}
