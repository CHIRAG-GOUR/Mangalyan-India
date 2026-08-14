import { Suspense, useMemo, useRef } from "react";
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
import { BlendFunction, ToneMappingMode } from "postprocessing";
import { PSLV } from "./PSLV";
import { LaunchComplex } from "./LaunchComplex";
import { Plume } from "./Plume";
import { SmokeField, WaterDeluge } from "./SmokeField";
import { Sky, Earth, Mars, HighAltitudeHaze } from "./SkyAtmosphere";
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

function Lighting({ engine }: { engine: SimulationEngine }) {
  const moon = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  useFrame(() => {
    const alt = engine.snapshot().telemetry.altitude;
    // Above the atmosphere the fill light disappears and the sun takes over.
    const space = THREE.MathUtils.clamp((alt - 40_000) / 60_000, 0, 1);
    if (hemi.current) hemi.current.intensity = 0.16 * (1 - space) + 0.02;
    if (moon.current) moon.current.intensity = 1.5 + space * 4.5;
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
      <hemisphereLight ref={hemi} args={["#1b2740", "#0a0b0d", 0.16]} />
      <pointLight position={[28, 10, 28]} intensity={2200} distance={180} decay={2} color="#8fb2e0" />
      {/* Rim light: keeps the vehicle readable in space without lighting the
          whole scene like daylight. */}
      <directionalLight position={[-180, 40, -140]} intensity={0.9} color="#9fc4ff" />
    </>
  );
}

function SceneContents({ engine }: { engine: SimulationEngine }) {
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
      <Lighting engine={engine} />
      <Facility engine={engine} />
      <Vehicle engine={engine} />
      <DetachedHardware engine={engine} />
      <Selection engine={engine} />
      <Driver engine={engine} />
      <fog attach="fog" args={["#070a10", 400, 2400]} />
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
        <SceneContents engine={engine} />
        <EffectComposer multisampling={0}>
          {/*
            Bloom threshold sits above the plume's core brightness. The previous
            0.62 let the exhaust blow the entire frame to white for several
            seconds at ignition.
          */}
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.95} luminanceSmoothing={0.22} radius={0.75} />
          <ChromaticAberration offset={new THREE.Vector2(0.00035, 0.00045)} />
          <Noise premultiply blendFunction={BlendFunction.SCREEN} opacity={0.045} />
          <Vignette eskil={false} offset={0.24} darkness={0.82} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <SMAA />
        </EffectComposer>
      </Suspense>
    </Canvas>
  );
}
