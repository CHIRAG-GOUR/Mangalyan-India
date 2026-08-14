import { useEffect, useRef, useState } from "react";
import type { SimSnapshot } from "@/sim/engine";
import { SPACECRAFT } from "@/sim/vehicle/pslv";
import { missionAudio } from "@/lib/audio";

/**
 * Mission success sequence (spec §45, §55–64).
 *
 * Appears only once Mangalyaan is actually in Mars orbit. Restrained by
 * design: the moment is carried by the flag, the typography and the silence,
 * not by confetti.
 */

/** Peak values captured across the flight, for the engineering report. */
export interface MissionPeaks {
  maxAltitude: number;
  maxVelocity: number;
  maxAcceleration: number;
  separations: number;
  launchMass: number;
}

/**
 * The national flag, drawn to the 3:2 proportion specified in the Flag Code,
 * with a 24-spoke Ashoka Chakra. The wave is a procedural transform rather
 * than a cloth simulation — it reads the same and cannot fail to load.
 */
function IndianFlag() {
  const SAFFRON = "#FF9933";
  const WHITE = "#FFFFFF";
  const GREEN = "#138808";
  const NAVY = "#000080";

  return (
    <div className="flag-wave" style={{ width: 300, height: 200 }}>
      <svg viewBox="0 0 900 600" width="300" height="200" role="img" aria-label="Flag of India">
        <defs>
          {/* soft cloth shading so the flag does not read as a flat rectangle */}
          <linearGradient id="cloth" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#000" stopOpacity="0.22" />
            <stop offset="18%" stopColor="#000" stopOpacity="0" />
            <stop offset="42%" stopColor="#fff" stopOpacity="0.14" />
            <stop offset="66%" stopColor="#000" stopOpacity="0.16" />
            <stop offset="88%" stopColor="#fff" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.2" />
          </linearGradient>
        </defs>

        <rect width="900" height="200" fill={SAFFRON} />
        <rect y="200" width="900" height="200" fill={WHITE} />
        <rect y="400" width="900" height="200" fill={GREEN} />

        {/* Ashoka Chakra: navy blue, 24 evenly spaced spokes */}
        <g transform="translate(450 300)">
          <circle r="90" fill="none" stroke={NAVY} strokeWidth="11" />
          <circle r="17" fill={NAVY} />
          {Array.from({ length: 24 }).map((_, i) => (
            <line
              key={i}
              x1="0"
              y1="0"
              x2="0"
              y2="-88"
              stroke={NAVY}
              strokeWidth="4"
              transform={`rotate(${i * 15})`}
            />
          ))}
        </g>

        <rect width="900" height="600" fill="url(#cloth)" />
      </svg>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-hud-line/30 py-[3px]">
      <span className="text-[9px] uppercase tracking-[0.16em] text-hud-dim">{label}</span>
      <span className="font-mono text-[11px] tabular-nums text-hud-bright">{value}</span>
    </div>
  );
}

const num = (v: number, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";

const distance = (m: number) => (m < 1_000_000 ? `${num(m / 1000, 1)} km` : `${num(m / 1000, 0)} km`);

export function MissionSuccess({
  s,
  peaks,
  onReset,
}: {
  s: SimSnapshot;
  peaks: MissionPeaks;
  onReset: () => void;
}) {
  const [showReport, setShowReport] = useState(false);
  const [vandeMataramState, setVandeMataramState] = useState<"idle" | "playing" | "unavailable">("idle");
  /**
   * The finale runs in two beats: the mission film plays through once, and
   * only then do the flag and the mission-success text appear over it. The
   * film keeps looping underneath from that point on.
   */
  const [showFlag, setShowFlag] = useState(false);
  const [videoAvailable, setVideoAvailable] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  /**
   * Vande Mataram plays exactly once per completed mission.
   *
   * The `played` ref guards it, so a re-render, a camera change or opening a
   * panel cannot restart it. Only a genuine mission reset clears it.
   */
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const played = useRef(false);

  useEffect(() => {
    if (played.current) return;
    played.current = true;

    const audio = new Audio("/audio/india/vande-mataram.mp3");
    audio.preload = "auto";
    audio.loop = false;
    audio.volume = 0.85;
    audioRef.current = audio;

    // A missing or unauthorised asset must never break the mission ending.
    const onError = () => setVandeMataramState("unavailable");
    audio.addEventListener("error", onError);
    audio.addEventListener("ended", () => {
      setVandeMataramState("idle");
      missionAudio.duck(false);
    });

    audio
      .play()
      .then(() => {
        setVandeMataramState("playing");
        // Fade the launch, engine and control-room audio out so the music is
        // the sole focus. Restored when the piece ends or the user stops it.
        missionAudio.duck(true);
      })
      .catch((err) => {
        // Autoplay refusal or a missing file: degrade quietly.
        console.warn("Vande Mataram playback unavailable:", err?.message ?? err);
        setVandeMataramState("unavailable");
      });

    return () => {
      audio.removeEventListener("error", onError);
      audio.pause();
      missionAudio.duck(false);
    };
  }, []);

  /**
   * First playthrough ends → reveal the flag, then loop the film underneath.
   * `loop` is deliberately off for the first pass, because the `ended` event
   * never fires on a looping element.
   */
  const onVideoEnded = () => {
    setShowFlag(true);
    const v = videoRef.current;
    if (v) {
      v.loop = true;
      void v.play().catch(() => {});
    }
  };

  // If the film cannot load, go straight to the flag rather than stalling.
  const onVideoError = () => {
    console.warn("Mission film unavailable — showing the success card directly.");
    setVideoAvailable(false);
    setShowFlag(true);
  };

  const stopVandeMataram = () => {
    audioRef.current?.pause();
    setVandeMataramState("idle");
    missionAudio.duck(false);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center">
      {/* Mission film: plays through once, then loops beneath the success card. */}
      {videoAvailable && (
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          src="/video/mangalyaan-success.mp4"
          autoPlay
          muted
          playsInline
          preload="auto"
          onEnded={onVideoEnded}
          onError={onVideoError}
        />
      )}

      {/* Darkening ramps up once the card appears so the text stays readable. */}
      <div
        className={`absolute inset-0 transition-opacity duration-1000 ${
          showFlag
            ? "bg-gradient-to-b from-black/80 via-black/55 to-black/85 opacity-100"
            : "bg-black/10 opacity-100"
        }`}
      />

      {!showFlag && (
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 text-center font-mono">
          <div className="text-[10px] uppercase tracking-[0.5em] text-india-saffron">
            Mars orbit achieved
          </div>
        </div>
      )}

      <div
        className={`relative flex flex-col items-center gap-5 px-6 text-center font-mono transition-opacity duration-1000 ${
          showFlag ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <IndianFlag />

        <div>
          <div className="text-2xl leading-none">🇮🇳</div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.5em] text-india-saffron">
            Indian Space Research Organisation
          </div>
          <h1 className="mt-1 text-5xl font-extralight tracking-[0.18em] text-hud-bright">MANGALYAAN</h1>
          <div className="mt-2 text-[13px] uppercase tracking-[0.42em] text-india-green">
            Mars orbit achieved
          </div>
          <div className="text-[20px] font-light uppercase tracking-[0.34em] text-hud-bright">
            Mission success
          </div>
          <div className="mt-3 flex items-center justify-center gap-3 text-[10px] uppercase tracking-[0.3em] text-hud-dim">
            <span className="h-px w-8 bg-india-saffron" />
            <span>India · 24 September 2014</span>
            <span className="h-px w-8 bg-india-green" />
          </div>
        </div>

        <p className="max-w-[62ch] text-[10px] leading-relaxed text-hud-dim">
          India became the first nation to reach Mars orbit on its first attempt. The historical mission
          launched on 5 November 2013 and completed Mars Orbit Insertion on 24 September 2014 — a journey
          this simulation compresses into two minutes.
        </p>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => setShowReport((v) => !v)}
            className="border border-hud-accent/60 bg-hud-accent/10 px-4 py-2 text-[10px] uppercase tracking-[0.24em] text-hud-bright hover:bg-hud-accent/20"
          >
            {showReport ? "Hide" : "Mission report"}
          </button>
          {vandeMataramState === "playing" && (
            <button
              onClick={stopVandeMataram}
              className="border border-hud-line/60 px-4 py-2 text-[10px] uppercase tracking-[0.24em] text-hud-dim hover:text-hud-bright"
            >
              Stop music
            </button>
          )}
          <button
            onClick={() => {
              stopVandeMataram();
              onReset();
            }}
            className="border border-status-warn/50 px-4 py-2 text-[10px] uppercase tracking-[0.24em] text-status-warn"
          >
            New mission
          </button>
        </div>

        {vandeMataramState === "unavailable" && (
          <p className="max-w-[54ch] text-[8px] leading-snug text-hud-dim/70">
            Vande Mataram audio is not bundled with this build. Place an authorised recording at
            <code className="mx-1 text-hud-dim">public/audio/india/vande-mataram.mp3</code>
            to enable it.
          </p>
        )}

        {showReport && (
          <div className="pointer-events-auto mt-1 w-[min(560px,86vw)] border border-hud-line/70 bg-hud-panel/90 p-4 text-left backdrop-blur">
            <div className="mb-2 flex items-center justify-between border-b border-hud-line/60 pb-1">
              <h2 className="text-[10px] uppercase tracking-[0.22em] text-hud-bright">
                Engineering mission report
              </h2>
              <span className="text-[8px] uppercase tracking-[0.18em] text-india-saffron">Simulated values</span>
            </div>
            <div className="grid grid-cols-2 gap-x-6">
              <div>
                <Stat label="Launch mass" value={`${num(peaks.launchMass / 1000, 1)} t`} />
                <Stat label="Spacecraft mass" value={`${SPACECRAFT.launchMass.value} kg`} />
                <Stat label="Max altitude" value={distance(peaks.maxAltitude)} />
                <Stat label="Max velocity" value={`${num(peaks.maxVelocity, 0)} m/s`} />
                <Stat label="Max acceleration" value={`${num(peaks.maxAcceleration, 1)} m/s²`} />
              </div>
              <div>
                <Stat label="Separation events" value={`${peaks.separations}`} />
                <Stat label="Simulation duration" value={`${num(s.telemetry.missionTime, 3)} s`} />
                <Stat label="Final state" value="MARS ORBIT" />
                <Stat label="Mission status" value="SUCCESS" />
                <Stat label="Warnings" value={s.events.filter((e) => e.kind === "warn").length.toString()} />
              </div>
            </div>
            <p className="mt-3 border-t border-hud-line/40 pt-2 text-[8px] leading-relaxed text-hud-dim">
              Values are produced by the simulation and are not historical flight telemetry. Mangalyaan
              was an orbiter and did not land on Mars.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
