import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { LaunchSimulation } from "@/sim/simulation";
import { MissionControl } from "@/components/hud/MissionControl";
import { missionAudio } from "@/lib/audio";
import { viewStore } from "@/sim/viewStore";

const LaunchScene = lazy(() =>
  import("@/components/space/LaunchScene").then((m) => ({ default: m.LaunchScene })),
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ARES IX · Night Launch — Real-Time Aerospace Simulation" },
      {
        name: "description",
        content:
          "A real-time, physics-driven night launch of the ARES IX super-heavy vehicle: 21-engine ignition, water deluge, volumetric exhaust and full mission-control telemetry in the browser.",
      },
      { property: "og:title", content: "ARES IX · Night Launch Simulation" },
      {
        property: "og:description",
        content:
          "Cinematic real-time launch simulation — PBR vehicle, GPU exhaust plume, atmospheric scattering and live flight telemetry.",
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
      "RANGE SAFETY LINK ................. NOMINAL",
      "PAD 39C GROUND SYSTEMS ............ ARMED",
      "LOX / CH4 LOAD .................... 100.0 %",
      "FLIGHT COMPUTER TRIPLEX ........... SYNCED",
      "WATER DELUGE RESERVOIR ............ 1 420 m³",
      "ACOUSTIC SUPPRESSION .............. STANDBY",
      "WEATHER — NIGHT WINDOW ............ GO",
    ],
    [],
  );
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setShown((s) => Math.min(lines.length, s + 1)), 220);
    return () => clearInterval(id);
  }, [lines.length]);

  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-background/94 font-mono">
      <div className="w-[min(620px,88vw)]">
        <div className="mb-1 text-[10px] uppercase tracking-[0.5em] text-hud-accent">Orbital Systems Division</div>
        <h1 className="text-4xl font-light tracking-[0.16em] text-hud-bright">ARES IX · NIGHT LAUNCH</h1>
        <p className="mt-2 max-w-[52ch] text-[11px] leading-relaxed text-hud-dim">
          Real-time integrated flight simulation. Vehicle state, propellant, thrust, aerodynamics, telemetry,
          effects and camera work are all driven by the same physics integrator — nothing is pre-rendered.
        </p>
        <ul className="mt-5 space-y-[3px] text-[10px] text-hud-dim">
          {lines.slice(0, shown).map((l) => (
            <li key={l} className="flex justify-between border-b border-hud-line/30 pb-[2px]">
              <span>{l.split("....")[0]}</span>
              <span className="text-status-go">{l.split(" ").slice(-1)}</span>
            </li>
          ))}
        </ul>
        <button
          onClick={onStart}
          disabled={!ready}
          className="mt-6 w-full border border-status-go/60 bg-status-go/10 py-3 text-[11px] uppercase tracking-[0.42em] text-hud-bright transition-colors hover:bg-status-go/20 disabled:opacity-40"
        >
          {ready ? "Begin terminal count" : "Loading facility…"}
        </button>
        <p className="mt-2 text-center text-[9px] uppercase tracking-[0.3em] text-hud-dim">
          Headphones recommended · procedural spatial audio
        </p>
      </div>
    </div>
  );
}

function MissionPage() {
  const sim = useMemo(() => new LaunchSimulation(), []);
  const [started, setStarted] = useState(false);
  const [mounted, setMounted] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => setMounted(true), []);

  const start = async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    await missionAudio.init();
    missionAudio.setMuted(viewStore.get().muted);
    sim.start();
    setStarted(true);
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-background">
      <div className="absolute inset-0">
        {mounted && (
          <Suspense fallback={null}>
            <LaunchScene sim={sim} />
          </Suspense>
        )}
      </div>

      {/* subtle CRT scan on the whole composite so the HUD feels like a feed */}
      <div className="pointer-events-none absolute inset-0 z-10 mix-blend-overlay">
        <div className="animate-hud-scan h-1/3 w-full bg-gradient-to-b from-transparent via-hud-accent/6 to-transparent" />
      </div>

      {started && (
        <div className="absolute inset-0 z-10 animate-hud-flicker">
          <MissionControl
            sim={sim}
            onRestart={() => {
              sim.reset();
              sim.start();
            }}
          />
        </div>
      )}

      {!started && <BootScreen ready={mounted} onStart={start} />}
    </main>
  );
}
