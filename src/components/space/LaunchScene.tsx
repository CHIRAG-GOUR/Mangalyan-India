import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette, ToneMapping, ChromaticAberration, Noise, SMAA } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import { Rocket } from "./Rocket";
import { LaunchComplex } from "./LaunchComplex";
import { Plume } from "./Plume";
import { SmokeField, WaterDeluge } from "./SmokeField";
import { Sky, Earth, HighAltitudeHaze } from "./SkyAtmosphere";
import { CameraDirector } from "./CameraDirector";
import { LaunchSimulation } from "@/sim/simulation";
import { missionAudio } from "@/lib/audio";
import { viewStore } from "@/sim/viewStore";

/** The vehicle group is translated by the simulation — nothing is keyframed. */
function Vehicle({ sim }: { sim: LaunchSimulation }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const s = sim.s;
    if (!g.current) return;
    g.current.position.set(s.downrange, s.altitude, 0);
    // pitch program + structural sway from vibration
    const sway = s.shake * 0.0022 * Math.sin(clock.elapsedTime * 8.3);
    g.current.rotation.z = -(Math.PI / 2 - s.pitch) + sway;
  });
  return (
    <group ref={g}>
      <Rocket sim={sim} />
      <Plume sim={sim} />
    </group>
  );
}

/** Facility geometry is heavy — retire it once the vehicle is far above it. */
function Facility({ sim }: { sim: LaunchSimulation }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (g.current) g.current.visible = sim.s.altitude < 30_000;
  });
  return (
    <group ref={g}>
      <LaunchComplex sim={sim} />
      <SmokeField sim={sim} mode={0} count={3600} />
      <SmokeField sim={sim} mode={1} count={2200} />
      <WaterDeluge sim={sim} />
    </group>
  );
}

function Driver({ sim }: { sim: LaunchSimulation }) {
  const dist = useRef(400);
  const { camera } = useThree();
  const lastEventCount = useRef(0);
  const lastBeepSec = useRef(999);

  useFrame((_, dt) => {
    sim.update(dt);
    const s = sim.s;
    const interior = viewStore.get().camera === "ONBOARD" && s.altitude > 70_000;
    missionAudio.update(s, dist.current, interior);

    // countdown ticks
    const sec = Math.ceil(-s.t);
    if (s.t < 0 && s.t > -11 && sec !== lastBeepSec.current) {
      lastBeepSec.current = sec;
      missionAudio.beep(sec <= 3 ? 1500 : 1150, 0.07, 0.05);
    }
    if (s.events.length !== lastEventCount.current) {
      lastEventCount.current = s.events.length;
      missionAudio.radioCall();
    }

    // fog thickens near the ground, disappears with altitude
    void camera;
  });
  return <CameraDirector sim={sim} onDistance={(d) => (dist.current = d)} />;
}

function Lighting({ sim }: { sim: LaunchSimulation }) {
  const moon = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  useFrame(() => {
    const s = sim.s;
    // above the atmosphere the fill light disappears and the sun takes over
    const space = THREE.MathUtils.clamp((s.altitude - 40_000) / 60_000, 0, 1);
    if (hemi.current) hemi.current.intensity = 0.16 * (1 - space) + 0.02;
    if (moon.current) moon.current.intensity = 1.5 + space * 4.5;
  });
  return (
    <>
      {/* moonlight — the only natural light on a night pad */}
      <directionalLight
        ref={moon}
        position={[900, 700, -1200]}
        intensity={1.5}
        color="#93b4e8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={2200}
        shadow-camera-left={-260}
        shadow-camera-right={260}
        shadow-camera-top={320}
        shadow-camera-bottom={-120}
        shadow-bias={-0.0004}
      />
      <hemisphereLight ref={hemi} args={["#1b2740", "#0a0b0d", 0.16]} />
      {/* cold facility fill from the flood masts' bounce */}
      <pointLight position={[60, 20, 60]} intensity={9000} distance={400} decay={2} color="#8fb2e0" />
    </>
  );
}

function SceneContents({ sim }: { sim: LaunchSimulation }) {
  const { gl } = useThree();
  useMemo(() => {
    gl.toneMappingExposure = 1.0;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
  }, [gl]);

  return (
    <>
      <Sky sim={sim} />
      <Earth sim={sim} />
      <HighAltitudeHaze sim={sim} />
      <Lighting sim={sim} />
      <Facility sim={sim} />
      <Vehicle sim={sim} />
      <Driver sim={sim} />
      <fog attach="fog" args={["#0b1018", 900, 5200]} />
    </>
  );
}

export function LaunchScene({ sim }: { sim: LaunchSimulation }) {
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
      camera={{ position: [260, 90, 300], fov: 38, near: 0.35, far: 40_000_000 }}
      onCreated={({ scene }) => {
        scene.background = null;
      }}
    >
      <Suspense fallback={null}>
        <SceneContents sim={sim} />
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={1.15} luminanceThreshold={0.62} luminanceSmoothing={0.28} radius={0.82} />
          <ChromaticAberration offset={new THREE.Vector2(0.00035, 0.00045)} radialModulation={false} modulationOffset={0} />
          <Noise premultiply blendFunction={BlendFunction.SCREEN} opacity={0.045} />
          <Vignette eskil={false} offset={0.24} darkness={0.82} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <SMAA />
        </EffectComposer>
      </Suspense>
    </Canvas>
  );
}
