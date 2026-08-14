import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { SimulationEngine } from "@/sim/engine";
import { MissionControl } from "@/components/hud/MissionControl";
import { missionAudio } from "@/lib/audio";
import { viewStore } from "@/sim/viewStore";
import { SceneBoundary } from "@/components/hud/SceneBoundary";

const LaunchScene = lazy(() =>
  import("@/components/space/LaunchScene").then((m) => ({ default: m.LaunchScene })),
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Mangalyaan · Mars Orbiter Mission Simulator" },
      {
        name: "description",
        content:
          "Command India's Mars Orbiter Mission. Assemble a PSLV-XL, run the engineering checks, poll the flight control room, authorize the launch and fly Mangalyaan to Mars orbit in a real-time 3D mission simulator.",
      },
      { property: "og:title", content: "Mangalyaan · Mars Orbiter Mission Simulator" },
      {
        property: "og:description",
        content:
          "A real-time 3D simulation of ISRO's Mars Orbiter Mission — vehicle assembly, mission control, launch and Mars orbit insertion.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MissionPage,
});

function BootScreen({ onStart, ready }: { onStart: () => void; ready: boolean }) {
  const lines = useMemo(
    () => [
      ["MISSION SYSTEMS", "ONLINE"],
      ["FLIGHT SYSTEMS", "SYNCED"],
      ["3D ENVIRONMENT", "LOADED"],
      ["FIRST LAUNCH PAD · SDSC SHAR", "ARMED"],
      ["WATER DELUGE RESERVOIR", "CHARGED"],
      ["TELEMETRY / TRACKING NETWORK", "ACQUIRED"],
      ["DEEP SPACE NETWORK · BYALALU", "STANDBY"],
    ],
    [],
  );
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setShown((s) => Math.min(lines.length, s + 1)), 190);
    return () => clearInterval(id);
  }, [lines.length]);

  // The entry button unlocks only once the scene is up and the checklist has
  // run, so nobody reaches mission control before the 3D world exists.
  const armed = ready && shown >= lines.length;

  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-background/95 font-mono">
      <div className="w-[min(640px,88vw)]">
        <div className="mb-1 flex items-center gap-2">
          {/* Restrained use of the national colours, per spec §58. */}
          <span className="h-[3px] w-6 bg-india-saffron" />
          <span className="h-[3px] w-6 bg-india-white" />
          <span className="h-[3px] w-6 bg-india-green" />
          <span className="ml-2 text-[10px] uppercase tracking-[0.4em] text-hud-dim">
            Indian Space Research Organisation
          </span>
        </div>
        <h1 className="text-4xl font-light tracking-[0.14em] text-hud-bright">MANGALYAAN</h1>
        <div className="text-[11px] uppercase tracking-[0.34em] text-india-saffron">
          Mars Orbiter Mission · PSLV-C25
        </div>
        <p className="mt-3 max-w-[58ch] text-[11px] leading-relaxed text-hud-dim">
          You are the mission commander. Assemble the launch vehicle, run the engineering checks, poll
          every department, authorize the launch and fly the mission to Mars orbit. Nothing happens
          until you command it.
        </p>
        <ul className="mt-5 space-y-[3px] text-[10px] text-hud-dim">
          {lines.slice(0, shown).map(([k, v]) => (
            <li key={k} className="flex justify-between border-b border-hud-line/30 pb-[2px]">
              <span>{k}</span>
              <span className="text-status-go">{v}</span>
            </li>
          ))}
        </ul>
        <button
          onClick={onStart}
          disabled={!armed}
          className="mt-6 w-full border border-status-go/60 bg-status-go/10 py-3 text-[11px] uppercase tracking-[0.42em] text-hud-bright transition-colors hover:bg-status-go/20 disabled:opacity-40"
        >
          {armed ? "Enter mission control" : "Initializing simulation…"}
        </button>
        <div className="mt-2 h-[2px] w-full bg-hud-line/30">
          <div
            className="h-full bg-india-saffron transition-all duration-200"
            style={{ width: `${(shown / lines.length) * 100}%` }}
          />
        </div>
        <p className="mt-2 text-center text-[9px] uppercase tracking-[0.28em] text-hud-dim">
          Headphones recommended · procedural spatial audio
        </p>
        <p className="mt-3 text-center text-[8px] leading-relaxed text-hud-dim/70">
          Educational simulation. The mission is time-compressed into two minutes; the historical
          mission ran from 5 November 2013 to 24 September 2014. Simulated telemetry is not historical
          flight data.
        </p>
      </div>
    </div>
  );
}

function MissionPage() {
  const engine = useMemo(() => new SimulationEngine(), []);
  const [started, setStarted] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);

  // The 3D scene is client-only: WebGL does not exist during SSR.
  useEffect(() => setMounted(true), []);

  // Safety net: react-three-fiber defers its onCreated callback until the
  // canvas has a non-zero layout size, so a hidden or briefly zero-size
  // container would otherwise leave the commander stuck on the loading
  // screen forever. Arm the entry button regardless after a short wait.
  useEffect(() => {
    const id = setTimeout(() => setSceneReady(true), 4000);
    return () => clearTimeout(id);
  }, []);

  const start = async () => {
    if (started) return;
    // The audio context can only be created from a user gesture.
    await missionAudio.init();
    missionAudio.setMuted(viewStore.get().muted);
    viewStore.setPanel("ASSEMBLY");
    setStarted(true);
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-background">
      <div className="absolute inset-0">
        {mounted && (
          <SceneBoundary>
            <Suspense fallback={null}>
              <LaunchScene engine={engine} onReady={() => setSceneReady(true)} />
            </Suspense>
          </SceneBoundary>
        )}
      </div>

      {/* subtle scan pass so the composite reads as a control-room feed */}
      <div className="pointer-events-none absolute inset-0 z-10 mix-blend-overlay">
        <div className="animate-hud-scan h-1/3 w-full bg-gradient-to-b from-transparent via-hud-accent/6 to-transparent" />
      </div>

      {started && (
        <div className="absolute inset-0 z-10">
          <MissionControl engine={engine} />
        </div>
      )}

      {!started && <BootScreen ready={mounted && sceneReady} onStart={start} />}
    </main>
  );
}
