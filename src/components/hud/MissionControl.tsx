import { useEffect, useMemo, useRef, useState } from "react";
import type { SimSnapshot, SimulationEngine } from "@/sim/engine";
import { formatMissionClock, phaseSpec } from "@/sim/missionState";
import { CAMERAS, useView, viewStore } from "@/sim/viewStore";
import { missionAudio } from "@/lib/audio";
import {
  allDepartmentsGo,
  initialDepartments,
  runDepartmentCheck,
  statusFromCheck,
  type Department,
  type DepartmentId,
} from "@/sim/checks";
import { WeatherModel, type WeatherState } from "@/sim/weather";
import { COMPONENTS, componentById } from "@/sim/vehicle/stack";
import { fig, PSLV_XL, SPACECRAFT } from "@/sim/vehicle/pslv";
import { MISSION_FACTS, PAYLOAD_INSTRUMENTS, HISTORICAL_TIMELINE } from "@/data/mangalyaan";
import { Panel, Readout, Label, StatusChip } from "./primitives";
import { AssemblyPanel } from "./panels/AssemblyPanel";
import { DepartmentsPanel } from "./panels/DepartmentsPanel";
import { WeatherPanel } from "./panels/WeatherPanel";
import { InspectorPanel } from "./panels/InspectorPanel";
import { CommandBar } from "./CommandBar";
import { MissionSuccess, type MissionPeaks } from "./MissionSuccess";

const num = (v: number, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";

/** Formats a distance that spans metres to hundreds of millions of kilometres. */
function distance(m: number) {
  if (m < 1_000) return `${num(m, 0)} m`;
  if (m < 1_000_000) return `${num(m / 1000, 2)} km`;
  return `${num(m / 1000, 0)} km`;
}

/* -------------------------------------------------------------- telemetry */

function TelemetryPanel({ s }: { s: SimSnapshot }) {
  const t = s.telemetry;
  return (
    <Panel title="Flight telemetry">
      <Readout label="Altitude" value={distance(t.altitude)} />
      <Readout label="Velocity" value={num(t.velocity, 1)} unit="m/s" />
      <Readout label="Vertical speed" value={num(t.verticalSpeed, 1)} unit="m/s" />
      <Readout label="Downrange" value={distance(t.downrange)} />
      <Readout label="Acceleration" value={num(t.acceleration, 2)} unit="m/s²" />
      <Readout label="Mach" value={t.mach > 0.01 ? num(t.mach, 2) : "—"} warn={t.mach > 0.9 && t.mach < 1.3} />
      <Readout
        label="Dyn pressure"
        value={num(t.dynamicPressure / 1000, 2)}
        unit="kPa"
        warn={t.dynamicPressure > 25_000}
      />
      <Readout label="Gross mass" value={num(t.mass / 1000, 2)} unit="t" />
      <Readout label="Thrust" value={num(t.thrust / 1000, 0)} unit="kN" />
      <Readout label="T / W" value={num(t.twr, 2)} />
      <Readout label="Pitch" value={num((t.pitch * 180) / Math.PI, 1)} unit="°" />
      <Readout
        label="Apoapsis"
        value={Number.isFinite(t.orbit.apoapsis) ? num(t.orbit.apoapsis / 1000, 0) : "—"}
        unit="km"
      />
      <Readout
        label="Periapsis"
        value={Number.isFinite(t.orbit.periapsis) ? num(t.orbit.periapsis / 1000, 0) : "—"}
        unit="km"
      />
      <Readout label="Distance to Mars" value={t.marsProgress > 0 ? distance(t.distanceToMars) : "—"} />
    </Panel>
  );
}

/** Live stage stack with propellant levels, drawn from the real motor state. */
function StageStack({ s }: { s: SimSnapshot }) {
  const stages = [
    { id: "PS4", label: "PS4", prop: s.telemetry.propellant.ps4, y: 8, h: 12 },
    { id: "PS3", label: "PS3", prop: s.telemetry.propellant.ps3, y: 20, h: 14 },
    { id: "PS2", label: "PS2", prop: s.telemetry.propellant.ps2, y: 34, h: 44 },
    { id: "PS1", label: "PS1", prop: s.telemetry.propellant.ps1, y: 78, h: 62 },
  ];
  return (
    <div className="flex items-stretch gap-3">
      <svg viewBox="0 0 46 150" className="h-[168px] w-[48px]">
        {/* heat shield */}
        <polygon
          points="23,2 30,16 16,16"
          fill="none"
          stroke="currentColor"
          className={s.motors.length ? "text-hud-bright" : "text-hud-dim"}
          strokeWidth={0.7}
        />
        <rect x={16} y={16} width={14} height={8} fill="none" stroke="currentColor" className="text-hud-bright" strokeWidth={0.7} />
        {stages.map((st) => {
          const motor = s.motors.find((m) => m.id === st.id);
          const gone = motor?.separated;
          return (
            <g key={st.id} opacity={gone ? 0.22 : 1}>
              <rect
                x={16}
                y={st.y + 16}
                width={14}
                height={st.h}
                fill="none"
                stroke="currentColor"
                className="text-hud-bright"
                strokeWidth={0.7}
              />
              <rect
                x={16.7}
                y={st.y + 16 + st.h * (1 - st.prop)}
                width={12.6}
                height={st.h * st.prop}
                className={motor?.burning ? "fill-current text-status-warn" : "fill-current text-status-go"}
                opacity={0.34}
              />
              <text x={32} y={st.y + 16 + st.h / 2} className="fill-current text-hud-dim" style={{ fontSize: 4.2 }}>
                {st.label}
              </text>
            </g>
          );
        })}
        {/* strap-on motors */}
        {[-1, 1].map((side) => {
          const anyLeft = s.motors.some((m) => m.id.startsWith("SOM") && !m.separated);
          return (
            <rect
              key={side}
              x={23 + side * 9 - 2}
              y={96}
              width={4}
              height={40}
              fill="none"
              stroke="currentColor"
              className="text-hud-bright"
              strokeWidth={0.6}
              opacity={anyLeft ? 1 : 0.22}
            />
          );
        })}
        <text x={1} y={148} className="fill-current text-hud-dim" style={{ fontSize: 4 }}>
          {PSLV_XL.height} m
        </text>
      </svg>
      <div className="flex-1">
        <Readout label="Active stage" value={`PS${s.activeStage}`} />
        <Readout label="Strap-ons" value={`${s.motors.filter((m) => m.id.startsWith("SOM") && !m.separated).length} / 6`} />
        <Readout label="PS1 propellant" value={num(s.telemetry.propellant.ps1 * 100, 0)} unit="%" />
        <Readout label="PS2 propellant" value={num(s.telemetry.propellant.ps2 * 100, 0)} unit="%" />
        <Readout label="PS4 propellant" value={num(s.telemetry.propellant.ps4 * 100, 0)} unit="%" />
        <Readout label="Separated" value={`${s.bodies.length}`} unit="objects" />
      </div>
    </div>
  );
}

/** Every separated object stays tracked, per spec §22. */
function TrackingPanel({ s }: { s: SimSnapshot }) {
  return (
    <Panel title="Detached hardware tracking">
      {s.bodies.length === 0 ? (
        <p className="py-1 text-[10px] text-hud-dim">NO SEPARATION EVENTS</p>
      ) : (
        <ul className="max-h-[128px] space-y-[2px] overflow-y-auto pr-1">
          {s.bodies.map((b) => (
            <li key={b.id} className="flex items-baseline justify-between gap-2 border-b border-hud-line/30 py-[2px]">
              <Label>{b.label}</Label>
              <span className="flex items-baseline gap-2 font-mono text-[10px] tabular-nums">
                <span className="text-hud-dim">{distance(b.range)}</span>
                <span
                  style={{
                    color:
                      b.status === "IMPACT"
                        ? "var(--hud-dim)"
                        : b.status === "REENTRY"
                          ? "var(--status-warn)"
                          : "var(--status-go)",
                  }}
                >
                  {b.status}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Historical reference. Kept visually distinct from simulated telemetry. */
function MissionPanel() {
  const [tab, setTab] = useState<"MISSION" | "PAYLOAD" | "TIMELINE">("MISSION");
  return (
    <Panel title="Mars Orbiter Mission · historical record">
      <div className="mb-2 flex gap-[3px]">
        {(["MISSION", "PAYLOAD", "TIMELINE"] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`flex-1 border px-1 py-[3px] text-[8px] uppercase tracking-[0.14em] transition-colors ${
              tab === k
                ? "border-india-saffron/70 bg-india-saffron/12 text-hud-bright"
                : "border-hud-line/60 text-hud-dim hover:text-hud-bright"
            }`}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="max-h-[188px] overflow-y-auto pr-1">
        {tab === "MISSION" &&
          MISSION_FACTS.map((f) => (
            <div key={f.k} className="flex items-baseline justify-between gap-2 border-b border-hud-line/30 py-[2px]">
              <Label>{f.k}</Label>
              <span className="text-right font-mono text-[9px] text-hud-bright">{f.v}</span>
            </div>
          ))}
        {tab === "PAYLOAD" &&
          PAYLOAD_INSTRUMENTS.map((p) => (
            <div key={p.name} className="border-b border-hud-line/30 py-1">
              <div className="text-[9px] tracking-wide text-india-saffron">{p.name}</div>
              <div className="text-[9px] text-hud-dim">{p.purpose}</div>
              <p className="mt-[2px] text-[9px] leading-snug text-hud-bright/70">{p.studied}</p>
            </div>
          ))}
        {tab === "TIMELINE" &&
          HISTORICAL_TIMELINE.map((e) => (
            <div key={e.date} className="border-b border-hud-line/30 py-1">
              <div className="flex justify-between">
                <span className="text-[9px] text-india-saffron">{e.date}</span>
                <span className="text-[9px] text-hud-bright">{e.title}</span>
              </div>
              <p className="mt-[2px] text-[9px] leading-snug text-hud-dim">{e.body}</p>
            </div>
          ))}
      </div>
      <p className="mt-2 border-t border-hud-line/40 pt-1 text-[8px] leading-snug text-hud-dim">
        Historical record. Distinct from the simulated telemetry shown elsewhere.
      </p>
    </Panel>
  );
}

/* ------------------------------------------------------------------- root */

export function MissionControl({ engine }: { engine: SimulationEngine }) {
  const [s, setS] = useState<SimSnapshot>(() => engine.snapshot());
  const view = useView();

  const weatherModel = useMemo(() => new WeatherModel(), []);
  const [weather, setWeather] = useState<WeatherState>(() => weatherModel.state());
  const [departments, setDepartments] = useState<Department[]>(initialDepartments);
  const lastEventCount = useRef(0);
  const peaks = useRef<MissionPeaks>({
    maxAltitude: 0,
    maxVelocity: 0,
    maxAcceleration: 0,
    separations: 0,
    launchMass: 0,
  });

  // Poll the engine at ~15 Hz. The 3D scene runs at full frame rate; the HUD
  // does not need to, and re-rendering this tree every frame is wasteful.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 66) return;
      last = now;
      const snap = engine.snapshot();
      setS(snap);
      // Peaks for the end-of-mission report.
      const p = peaks.current;
      p.maxAltitude = Math.max(p.maxAltitude, snap.telemetry.altitude);
      p.maxVelocity = Math.max(p.maxVelocity, snap.telemetry.velocity);
      p.maxAcceleration = Math.max(p.maxAcceleration, Math.abs(snap.telemetry.acceleration));
      p.separations = Math.max(p.separations, snap.bodies.length);
      if (snap.state === "ASSEMBLY") p.launchMass = snap.telemetry.mass;
      weatherModel.update(0.066);
      setWeather(weatherModel.state());
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine, weatherModel]);

  // A configuration change invalidates approvals already granted — otherwise
  // a commander could approve a good vehicle and then remove a stage.
  const invalidateApprovals = () => {
    setDepartments((ds) => ds.map((d) => ({ ...d, status: "PENDING", result: null, approved: false })));
  };

  const reviewDepartment = (id: DepartmentId) => {
    setDepartments((ds) => {
      const result = runDepartmentCheck(id, engine.stack, engine, weather, ds);
      return ds.map((d) => (d.id === id ? { ...d, result, status: statusFromCheck(result) } : d));
    });
    missionAudio.radioCall();
  };

  const approveDepartment = (id: DepartmentId) => {
    setDepartments((ds) =>
      ds.map((d) => (d.id === id && d.result && d.status !== "NO_GO" ? { ...d, approved: true } : d)),
    );
  };

  const phase = phaseSpec(s.state);
  const allGo = allDepartmentsGo(departments);

  useEffect(() => {
    if (s.events.length !== lastEventCount.current) lastEventCount.current = s.events.length;
  }, [s.events.length]);

  return (
    <div className="pointer-events-none absolute inset-0 select-none font-mono text-hud-bright">
      {/* frame */}
      <div className="absolute inset-3 border border-hud-line/40" />
      <div className="absolute left-3 top-3 h-4 w-4 border-l-2 border-t-2 border-hud-accent/70" />
      <div className="absolute right-3 top-3 h-4 w-4 border-r-2 border-t-2 border-hud-accent/70" />
      <div className="absolute bottom-3 left-3 h-4 w-4 border-b-2 border-l-2 border-hud-accent/70" />
      <div className="absolute bottom-3 right-3 h-4 w-4 border-b-2 border-r-2 border-hud-accent/70" />

      {/* ---------- top: the two clocks, never conflated ---------- */}
      <div className="absolute left-1/2 top-5 -translate-x-1/2 text-center">
        <div className="flex items-center gap-4 border border-hud-line/70 bg-hud-panel/70 px-4 py-1.5 backdrop-blur-[3px]">
          <div className="text-left">
            <div className="text-[8px] uppercase tracking-[0.3em] text-hud-dim">Simulation time</div>
            <div className="text-2xl font-light tabular-nums tracking-tight">
              {formatMissionClock(s.telemetry.missionTime)}
            </div>
          </div>
          <StatusChip state={s.state} label={phase?.label ?? s.state.replace(/_/g, " ")} />
          <div className="text-right">
            <div className="text-[8px] uppercase tracking-[0.3em] text-hud-dim">Historical date</div>
            <div className="text-sm tabular-nums text-india-saffron">{s.telemetry.historicalDate}</div>
          </div>
        </div>
        <div className="mt-1 text-[9px] uppercase tracking-[0.3em] text-hud-dim">
          MARS ORBITER MISSION · MANGALYAAN · PSLV-C25 · SATISH DHAWAN SPACE CENTRE
        </div>
        <div className="text-[8px] uppercase tracking-[0.24em] text-hud-dim/70">
          Mission duration compressed for educational simulation · historical mission ran 5 Nov 2013 – 24 Sep 2014
        </div>
      </div>

      {/* ---------- countdown ---------- */}
      {s.state === "COUNTDOWN" && (
        <div className="pointer-events-none absolute left-1/2 top-[38%] -translate-x-1/2 text-center">
          <div className="text-[10px] uppercase tracking-[0.5em] text-hud-dim">Terminal count</div>
          <div
            className="text-[86px] font-extralight leading-none tabular-nums"
            style={{ color: s.countdown <= 3 ? "var(--status-warn)" : "var(--hud-bright)" }}
          >
            T–{Math.ceil(s.countdown)}
          </div>
        </div>
      )}

      {/* ---------- left column ---------- */}
      <div className="pointer-events-auto absolute left-6 top-28 flex max-h-[calc(100vh-13rem)] w-[268px] flex-col gap-2 overflow-y-auto pr-1">
        <TelemetryPanel s={s} />
        <Panel title="Vehicle · PSLV-XL">
          <StageStack s={s} />
          <p className="mt-2 border-t border-hud-line/40 pt-1 text-[8px] leading-snug text-hud-dim">
            SIMULATION VEHICLE — Mangalyaan mission configuration. Historical launch vehicle: PSLV-XL
            (PSLV-C25), {fig(PSLV_XL.liftoffMass)} kg at lift-off.
          </p>
        </Panel>
        <TrackingPanel s={s} />
      </div>

      {/* ---------- right column ---------- */}
      <div className="pointer-events-auto absolute right-6 top-28 flex max-h-[calc(100vh-13rem)] w-[292px] flex-col gap-2 overflow-y-auto pr-1">
        {view.panel === "ASSEMBLY" && (
          <AssemblyPanel engine={engine} onChange={invalidateApprovals} />
        )}
        {view.panel === "DEPARTMENTS" && (
          <DepartmentsPanel
            departments={departments}
            onReview={reviewDepartment}
            onApprove={approveDepartment}
          />
        )}
        {view.panel === "WEATHER" && <WeatherPanel weather={weather} />}
        {view.panel === "MISSION" && <MissionPanel />}
        {view.panel === "TELEMETRY" && (
          <>
            {view.selected ? (
              <InspectorPanel engine={engine} componentId={view.selected} s={s} />
            ) : (
              <Panel title="Component inspector">
                <p className="py-2 text-[10px] leading-relaxed text-hud-dim">
                  Click any part of the vehicle to inspect it. Double-click to focus the camera on it.
                </p>
                <div className="mt-1 space-y-[2px] border-t border-hud-line/40 pt-2">
                  <Readout label="Spacecraft" value={`${SPACECRAFT.launchMass.value} kg`} />
                  <Readout label="Components" value={`${engine.stack.attachedIds.length} / ${COMPONENTS.length}`} />
                </div>
              </Panel>
            )}
            <Panel title="Mission event log · air-to-ground">
              <ul className="h-[150px] space-y-[3px] overflow-y-auto pr-1">
                {s.events.length === 0 && (
                  <li className="text-[10px] text-hud-dim">AWAITING COMMANDER ACTION…</li>
                )}
                {s.events.map((e, i) => (
                  <li key={`${e.t}-${i}`} className="flex gap-2 text-[10px] leading-snug">
                    <span className="tabular-nums text-hud-dim">{formatMissionClock(e.t).slice(0, 5)}</span>
                    <span
                      style={{
                        color:
                          e.kind === "warn"
                            ? "var(--status-warn)"
                            : e.kind === "bad"
                              ? "var(--status-bad)"
                              : e.kind === "go"
                                ? "var(--status-go)"
                                : "var(--hud-bright)",
                      }}
                    >
                      {e.label}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </>
        )}

        <Panel title="Camera">
          <div className="grid grid-cols-2 gap-[3px]">
            {CAMERAS.map((c) => (
              <button
                key={c.id}
                onClick={() => viewStore.setCamera(c.id)}
                className={`border px-1.5 py-1 text-left text-[9px] uppercase tracking-[0.1em] transition-colors ${
                  view.camera === c.id
                    ? "border-status-go/70 bg-status-go/12 text-hud-bright"
                    : "border-hud-line/60 text-hud-dim hover:border-hud-accent/60 hover:text-hud-bright"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="mt-[3px] flex gap-[3px]">
            <button
              onClick={() => viewStore.setAuto(!view.auto)}
              className={`flex-1 border px-2 py-1 text-[9px] uppercase tracking-[0.14em] ${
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
              className="border border-hud-line/60 px-2 py-1 text-[9px] uppercase tracking-[0.14em] text-hud-dim"
            >
              {view.muted ? "AUDIO OFF" : "AUDIO ON"}
            </button>
          </div>
          {view.camera === "FREE" && (
            <p className="mt-2 border-t border-hud-line/40 pt-1 text-[8px] leading-snug text-hud-dim">
              LEFT DRAG orbit · RIGHT DRAG pan · WHEEL zoom · DOUBLE-CLICK focus
            </p>
          )}
        </Panel>
      </div>

      {/* ---------- bottom: the commander's console ---------- */}
      {s.missionSuccess && (
        <MissionSuccess
          s={s}
          peaks={peaks.current}
          onReset={() => {
            engine.command("RESET");
            invalidateApprovals();
            peaks.current = {
              maxAltitude: 0,
              maxVelocity: 0,
              maxAcceleration: 0,
              separations: 0,
              launchMass: 0,
            };
            viewStore.setPanel("ASSEMBLY");
          }}
        />
      )}

      <CommandBar
        engine={engine}
        s={s}
        departments={departments}
        allGo={allGo}
        weather={weather}
        onResetApprovals={invalidateApprovals}
      />
    </div>
  );
}

export { componentById };
