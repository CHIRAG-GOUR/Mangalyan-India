import { useEffect, useRef, useState } from "react";
import { formatMET, VEHICLE, type SimSnapshot, type LaunchSimulation } from "@/sim/simulation";
import { CAMERAS, useView, viewStore } from "@/sim/viewStore";
import { missionAudio } from "@/lib/audio";

const num = (v: number, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";

function Label({ children }: { children: React.ReactNode }) {
  return <span className="text-[9px] uppercase tracking-[0.18em] text-hud-dim">{children}</span>;
}

function Readout({ label, value, unit, warn }: { label: string; value: string; unit?: string; warn?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-hud-line/40 py-[3px]">
      <Label>{label}</Label>
      <span className={`font-mono text-[12px] tabular-nums ${warn ? "text-status-warn" : "text-hud-bright"}`}>
        {value}
        {unit ? <span className="ml-1 text-[9px] text-hud-dim">{unit}</span> : null}
      </span>
    </div>
  );
}

function Panel({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`border border-hud-line/70 bg-hud-panel/72 backdrop-blur-[3px] ${className}`}
      style={{ clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px))" }}
    >
      <header className="flex items-center gap-2 border-b border-hud-line/70 px-2.5 py-1">
        <span className="h-1 w-1 bg-status-go" />
        <h2 className="text-[9px] uppercase tracking-[0.24em] text-hud-bright/85">{title}</h2>
      </header>
      <div className="px-2.5 py-2">{children}</div>
    </section>
  );
}

/** Live trajectory profile: altitude vs downrange, drawn from real state history. */
function TrajectoryPlot({ history }: { history: [number, number][] }) {
  const maxX = Math.max(60_000, ...history.map((h) => h[0]));
  const maxY = Math.max(60_000, ...history.map((h) => h[1]));
  const pts = history.map(([x, y]) => `${(x / maxX) * 200},${72 - (y / maxY) * 72}`).join(" ");
  return (
    <svg viewBox="0 0 200 76" className="h-[76px] w-full">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={0} x2={200} y1={72 - f * 72} y2={72 - f * 72} stroke="currentColor" className="text-hud-line" strokeWidth={0.4} />
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <line key={`v${f}`} y1={0} y2={72} x1={f * 200} x2={f * 200} stroke="currentColor" className="text-hud-line" strokeWidth={0.4} />
      ))}
      <polyline points={pts} fill="none" stroke="currentColor" className="text-status-go" strokeWidth={1.1} />
      <text x={2} y={7} className="fill-current text-hud-dim" style={{ fontSize: 5 }}>
        APO {num(maxY / 1000, 0)} KM
      </text>
      <text x={150} y={70} className="fill-current text-hud-dim" style={{ fontSize: 5 }}>
        DR {num(maxX / 1000, 0)} KM
      </text>
    </svg>
  );
}

function EngineGrid({ s }: { s: SimSnapshot }) {
  return (
    <div className="grid grid-cols-7 gap-[3px]">
      {s.engines.map((e, i) => {
        const p = Math.min(1, e.chamber / 300);
        return (
          <div key={i} className="relative h-4 border border-hud-line/70 bg-black/40" title={`E${i + 1} ${num(e.chamber, 0)} bar`}>
            <div
              className="absolute inset-x-0 bottom-0"
              style={{
                height: `${p * 100}%`,
                background: p > 0.85 ? "var(--status-go)" : p > 0.05 ? "var(--status-warn)" : "transparent",
                opacity: 0.85,
              }}
            />
            <span className="absolute inset-0 grid place-items-center font-mono text-[7px] text-hud-bright/80">{i + 1}</span>
          </div>
        );
      })}
    </div>
  );
}

function VehicleDiagram({ s }: { s: SimSnapshot }) {
  return (
    <div className="flex items-stretch gap-3">
      <svg viewBox="0 0 40 150" className="h-[164px] w-[42px]">
        <polygon points="20,2 27,26 13,26" fill="none" stroke="currentColor" className="text-hud-bright" strokeWidth={0.7} />
        <rect x={13} y={26} width={14} height={40} fill="none" stroke="currentColor" className="text-hud-bright" strokeWidth={0.7} />
        <rect x={13} y={66} width={14} height={6} fill="none" stroke="currentColor" className="text-hud-dim" strokeWidth={0.7} />
        <rect x={13} y={72} width={14} height={64} fill="none" stroke="currentColor" className="text-hud-bright" strokeWidth={0.7} />
        {/* propellant levels */}
        <rect x={13.7} y={72 + 64 * (1 - s.prop1)} width={12.6} height={64 * s.prop1} className="fill-current text-status-go" opacity={0.32} />
        <rect x={13.7} y={26 + 40 * (1 - s.prop2)} width={12.6} height={40 * s.prop2} className="fill-current text-hud-accent" opacity={0.32} />
        <path d="M13 136 L10 146 L30 146 L27 136 Z" fill="none" stroke="currentColor" className="text-hud-bright" strokeWidth={0.7} />
        <line x1={4} y1={2} x2={4} y2={146} stroke="currentColor" className="text-hud-line" strokeWidth={0.5} />
        <text x={31} y={50} className="fill-current text-hud-dim" style={{ fontSize: 4.4 }}>
          S2
        </text>
        <text x={31} y={105} className="fill-current text-hud-dim" style={{ fontSize: 4.4 }}>
          S1
        </text>
        <text x={0} y={150} className="fill-current text-hud-dim" style={{ fontSize: 4 }}>
          {VEHICLE.height}m
        </text>
      </svg>
      <div className="flex-1">
        <Readout label="Stage 1 prop" value={num(s.prop1 * 100, 1)} unit="%" warn={s.prop1 < 0.08} />
        <Readout label="Stage 2 prop" value={num(s.prop2 * 100, 1)} unit="%" />
        <Readout label="Gross mass" value={num(s.mass / 1000, 1)} unit="t" />
        <Readout label="Thrust" value={num(s.thrust / 1e6, 2)} unit="MN" />
        <Readout label="T / W" value={num(s.thrust / (s.mass * 9.80665), 2)} />
        <Readout label="Throttle" value={num(s.throttle * 100, 0)} unit="%" />
      </div>
    </div>
  );
}

const DEPARTMENTS = [
  "FLIGHT",
  "BOOSTER",
  "PROP",
  "GNC",
  "FIDO",
  "EECOM",
  "RANGE",
  "WEATHER",
  "RECOVERY",
  "PAD OPS",
];

export function MissionControl({ sim, onRestart }: { sim: LaunchSimulation; onRestart: () => void }) {
  const [s, setS] = useState<SimSnapshot>(sim.s);
  const view = useView();
  const history = useRef<[number, number][]>([[0, 0]]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 66) return;
      last = t;
      setS({ ...sim.s, engines: sim.s.engines.map((e) => ({ ...e })) });
      const h = history.current;
      const prev = h[h.length - 1];
      if (!prev || Math.abs(prev[1] - sim.s.altitude) > 250 || Math.abs(prev[0] - sim.s.downrange) > 250) {
        h.push([sim.s.downrange, sim.s.altitude]);
        if (h.length > 400) h.shift();
      }
      if (sim.s.t < -21.5) history.current = [[0, 0]];
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sim]);

  const goNoGo = (i: number) => {
    if (s.phase === "MAXQ" && i === 1) return "warn";
    if (!s.engines[0]?.healthy && i === 1) return "bad";
    return "go";
  };

  return (
    <div className="pointer-events-none absolute inset-0 select-none font-mono text-hud-bright">
      {/* frame + corner ticks */}
      <div className="absolute inset-3 border border-hud-line/40" />
      <div className="absolute left-3 top-3 h-4 w-4 border-l-2 border-t-2 border-hud-accent/70" />
      <div className="absolute right-3 top-3 h-4 w-4 border-r-2 border-t-2 border-hud-accent/70" />
      <div className="absolute bottom-3 left-3 h-4 w-4 border-b-2 border-l-2 border-hud-accent/70" />
      <div className="absolute bottom-3 right-3 h-4 w-4 border-b-2 border-r-2 border-hud-accent/70" />

      {/* ---------- top strip: mission clock ---------- */}
      <div className="absolute left-1/2 top-6 -translate-x-1/2 text-center">
        <div className="flex items-center gap-3 border border-hud-line/70 bg-hud-panel/70 px-4 py-1.5 backdrop-blur-[3px]">
          <span className="text-[9px] uppercase tracking-[0.3em] text-hud-dim">MET</span>
          <span className="text-2xl font-light tabular-nums tracking-tight text-hud-bright">{formatMET(s.t)}</span>
          <span
            className="border px-2 py-[2px] text-[9px] uppercase tracking-[0.2em]"
            style={{
              color: s.phase === "STANDBY" ? "var(--hud-dim)" : "var(--status-go)",
              borderColor: "color-mix(in oklab, var(--status-go) 55%, transparent)",
            }}
          >
            {s.phase.replace("_", " ")}
          </span>
        </div>
        <div className="mt-1 text-[9px] uppercase tracking-[0.34em] text-hud-dim">
          {VEHICLE.name} · FLIGHT ARX-114 · PAD 39C · LC NIGHT WINDOW
        </div>
      </div>

      {/* ---------- left column ---------- */}
      <div className="absolute left-6 top-24 flex w-[260px] flex-col gap-2">
        <Panel title="Flight telemetry">
          <Readout label="Altitude" value={num(s.altitude / 1000, 3)} unit="km" />
          <Readout label="Velocity" value={num(s.velocity, 1)} unit="m/s" />
          <Readout label="Vertical speed" value={num(s.verticalSpeed, 1)} unit="m/s" />
          <Readout label="Downrange" value={num(s.downrange / 1000, 2)} unit="km" />
          <Readout label="Mach" value={num(s.machNumber, 2)} warn={s.machNumber > 0.9 && s.machNumber < 1.3} />
          <Readout label="Acceleration" value={num(s.gForce, 2)} unit="g" warn={s.gForce > 3.4} />
          <Readout label="Dyn pressure" value={num(s.dynamicPressure / 1000, 2)} unit="kPa" warn={s.dynamicPressure > 25_000} />
          <Readout label="Amb pressure" value={num(s.ambientPressure / 1000, 2)} unit="kPa" />
          <Readout label="Pitch" value={num((s.pitch * 180) / Math.PI, 1)} unit="°" />
          <Readout label="Apoapsis" value={Number.isFinite(s.apoapsis) ? num(s.apoapsis / 1000, 1) : "ESCAPE"} unit="km" />
        </Panel>

        <Panel title="Vehicle · ARES IX">
          <VehicleDiagram s={s} />
        </Panel>
      </div>

      {/* ---------- right column ---------- */}
      <div className="absolute right-6 top-24 flex max-h-[calc(100vh-15rem)] w-[276px] flex-col gap-2 overflow-hidden">
        <Panel title="Stage 1 · 21 × RAPTOR-CLASS">
          <EngineGrid s={s} />
          <div className="mt-2">
            <Readout label="Chamber avg" value={num(s.engines.reduce((a, e) => a + e.chamber, 0) / s.engines.length, 0)} unit="bar" />
            <Readout label="Turbopump" value={num((s.engines.reduce((a, e) => a + e.spool, 0) / s.engines.length) * 100, 0)} unit="%" />
            <Readout label="Gimbal auth" value={num(((s.engines[0]?.gimbal ?? 0) * 180) / Math.PI, 2)} unit="°" />
          </div>
        </Panel>

        <Panel title="Trajectory profile">
          <TrajectoryPlot history={history.current} />
        </Panel>

        <Panel title="Flight control room">
          <div className="grid grid-cols-2 gap-x-3">
            {DEPARTMENTS.map((d, i) => {
              const st = goNoGo(i);
              return (
                <div key={d} className="flex items-center justify-between border-b border-hud-line/30 py-[2px]">
                  <Label>{d}</Label>
                  <span
                    className="text-[9px] tracking-widest"
                    style={{ color: st === "go" ? "var(--status-go)" : st === "warn" ? "var(--status-warn)" : "var(--status-bad)" }}
                  >
                    {st === "go" ? "GO" : st === "warn" ? "CAUTION" : "NO GO"}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-3">
            <Readout label="Wind" value="4.2" unit="m/s" />
            <Readout label="Ceiling" value="UNL" />
            <Readout label="Temp" value="17.4" unit="°C" />
            <Readout label="Air density" value={num(s.airDensity, 3)} unit="kg/m³" />
          </div>
        </Panel>
      </div>

      {/* ---------- bottom: event log + cameras ---------- */}
      <div className="absolute bottom-6 left-6 w-[420px]">
        <Panel title="Mission event log · AIR-TO-GROUND">
          <ul className="h-[104px] space-y-[3px] overflow-hidden">
            {s.events.slice(0, 6).map((e, i) => (
              <li key={`${e.t}-${i}`} className="flex gap-2 text-[10px] leading-snug">
                <span className="text-hud-dim tabular-nums">{formatMET(e.t).slice(1, 10)}</span>
                <span style={{ color: e.kind === "warn" ? "var(--status-warn)" : e.kind === "go" ? "var(--status-go)" : "var(--hud-bright)" }}>
                  {e.label}
                </span>
              </li>
            ))}
            {s.events.length === 0 && <li className="text-[10px] text-hud-dim">AWAITING TERMINAL COUNT AUTHORISATION…</li>}
          </ul>
        </Panel>
      </div>

      <div className="pointer-events-auto absolute bottom-6 right-6 w-[288px]">
        <Panel title="Camera bus">
          <div className="grid grid-cols-2 gap-[3px]">
            {CAMERAS.map((c) => (
              <button
                key={c.id}
                onClick={() => viewStore.setCamera(c.id)}
                className={`border px-1.5 py-1 text-left text-[9px] uppercase tracking-[0.12em] transition-colors ${
                  view.camera === c.id
                    ? "border-status-go/70 bg-status-go/12 text-hud-bright"
                    : "border-hud-line/60 text-hud-dim hover:border-hud-accent/60 hover:text-hud-bright"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-[3px]">
            <button
              onClick={() => viewStore.setAuto(!view.auto)}
              className={`flex-1 border px-2 py-1 text-[9px] uppercase tracking-[0.16em] ${
                view.auto ? "border-hud-accent/70 bg-hud-accent/12 text-hud-bright" : "border-hud-line/60 text-hud-dim"
              }`}
            >
              {view.auto ? "AUTO DIRECTOR ON" : "AUTO DIRECTOR OFF"}
            </button>
            <button
              onClick={() => {
                const m = !view.muted;
                viewStore.setMuted(m);
                missionAudio.setMuted(m);
              }}
              className="border border-hud-line/60 px-2 py-1 text-[9px] uppercase tracking-[0.16em] text-hud-dim"
            >
              {view.muted ? "AUDIO OFF" : "AUDIO ON"}
            </button>
          </div>
          <button
            onClick={onRestart}
            className="mt-[3px] w-full border border-status-warn/50 px-2 py-1 text-[9px] uppercase tracking-[0.16em] text-status-warn"
          >
            RECYCLE COUNT · T-22
          </button>
        </Panel>
      </div>

      {/* ---------- reticle / camera ident ---------- */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-40">
        <div className="relative h-16 w-16">
          <div className="absolute left-1/2 top-0 h-3 w-px bg-hud-bright" />
          <div className="absolute bottom-0 left-1/2 h-3 w-px bg-hud-bright" />
          <div className="absolute left-0 top-1/2 h-px w-3 bg-hud-bright" />
          <div className="absolute right-0 top-1/2 h-px w-3 bg-hud-bright" />
        </div>
      </div>
      <div className="absolute bottom-[calc(1.5rem+150px)] left-1/2 -translate-x-1/2 text-[9px] uppercase tracking-[0.3em] text-hud-dim">
        CAM {view.camera} · {CAMERAS.find((c) => c.id === view.camera)?.label} · {view.auto ? "AUTO" : "MANUAL"}
      </div>
    </div>
  );
}
