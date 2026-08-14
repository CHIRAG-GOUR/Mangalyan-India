/**
 * Headless acceptance run for the PSLV-XL ascent.
 *
 * Verifies the things that are easy to break and impossible to see by reading
 * the code: that the commander gates actually block, that the vehicle reaches
 * orbit under its own physics, that hardware physically separates, and that
 * the demonstration clock lands where spec §71 requires.
 *
 * Run with:  node --experimental-strip-types src/sim/__tests__/ascent.test.ts
 */

import assert from "node:assert/strict";

import { SimulationEngine } from "../engine.ts";
import { MISSION_DURATION } from "../missionState.ts";
import { initialDepartments, allDepartmentsGo, runDepartmentCheck } from "../checks.ts";
import { WeatherModel } from "../weather.ts";
import { computeLiftoffMass, liftoffTWR } from "../vehicle/pslv.ts";

let failures = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failures++;
    console.log(`  FAIL  ${name}`);
    console.log(`        ${(err as Error).message.split("\n")[0]}`);
  }
}

/** Steps the engine at a fixed frame rate until `done` or the budget runs out. */
function run(engine: SimulationEngine, seconds: number, done?: () => boolean) {
  const dt = 1 / 60;
  const frames = Math.ceil(seconds / dt);
  for (let i = 0; i < frames; i++) {
    engine.update(dt);
    engine.updateDeluge(dt);
    if (done?.()) return true;
  }
  return false;
}

console.log("\nPSLV-XL ascent acceptance\n");

/* ------------------------------------------------------ vehicle definition */

test("phase budgets sum to exactly 120 s", () => {
  assert.equal(MISSION_DURATION, 120);
});

test("lift-off mass is within 10% of the published ~320 t", () => {
  const m = computeLiftoffMass();
  assert.ok(m > 288_000 && m < 352_000, `lift-off mass ${Math.round(m)} kg outside expected band`);
});

test("lift-off TWR exceeds 1.0 with 4 ground-lit strap-ons", () => {
  const twr = liftoffTWR();
  assert.ok(twr > 1.0, `TWR ${twr.toFixed(3)} would not leave the pad`);
  assert.ok(twr < 2.5, `TWR ${twr.toFixed(3)} implausibly high`);
});

/* ---------------------------------------------------------- commander gates */

test("simulation does not advance while parked in ASSEMBLY", () => {
  const e = new SimulationEngine();
  run(e, 5);
  assert.equal(e.state, "ASSEMBLY");
  assert.equal(e.clock.elapsed, 0, "mission clock advanced at a commander gate");
});

test("an empty stack cannot pass the structural check", () => {
  const e = new SimulationEngine();
  const weather = new WeatherModel().state();
  const depts = initialDepartments();
  const r = runDepartmentCheck("STRUCTURES", e.stack, e, weather, depts);
  assert.equal(r.status, "FAIL");
});

test("a fully assembled stack passes structures, propulsion and payload", () => {
  const e = new SimulationEngine();
  e.stack.attachAll();
  const weather = new WeatherModel().state();
  const depts = initialDepartments();
  for (const id of ["STRUCTURES", "PROPULSION", "PAYLOAD", "AVIONICS", "GUIDANCE"] as const) {
    const r = runDepartmentCheck(id, e.stack, e, weather, depts);
    assert.equal(r.status, "PASS", `${id} reported ${r.status}`);
  }
});

test("detaching the equipment bay drops avionics back to NO-GO", () => {
  const e = new SimulationEngine();
  e.stack.attachAll();
  e.stack.detach("BAY");
  const weather = new WeatherModel().state();
  const r = runDepartmentCheck("AVIONICS", e.stack, e, weather, initialDepartments());
  assert.equal(r.status, "FAIL");
});

test("launch is blocked until every department is explicitly approved", () => {
  const depts = initialDepartments();
  assert.equal(allDepartmentsGo(depts), false);
  depts.forEach((d) => {
    d.status = "GO";
    d.approved = true;
  });
  assert.equal(allDepartmentsGo(depts), true);
});

test("illegal commands are rejected without changing state", () => {
  const e = new SimulationEngine();
  assert.equal(e.command("AUTHORIZE_LAUNCH"), false);
  assert.equal(e.state, "ASSEMBLY");
  assert.equal(e.command("EXECUTE_TMI"), false);
  assert.equal(e.state, "ASSEMBLY");
});

/* -------------------------------------------------------------- countdown */

function armed() {
  const e = new SimulationEngine();
  e.stack.attachAll();
  e.command("BEGIN_INSPECTION");
  e.command("BEGIN_APPROVALS");
  e.command("APPROVALS_COMPLETE");
  e.command("AUTHORIZE_LAUNCH");
  return e;
}

/** Drives a full successful run, clearing both interplanetary gates. */
function flyToMars(e: SimulationEngine, extraSeconds = 240) {
  e.command("START_COUNTDOWN");
  const dt = 1 / 60;
  for (let i = 0; i < extraSeconds / dt; i++) {
    e.update(dt);
    e.updateDeluge(dt);
    if (e.state === "TRANS_MARS_READY") e.command("EXECUTE_TMI");
    if (e.state === "MARS_ORBIT_INSERTION_READY") e.command("EXECUTE_MOI");
    if (e.state === "MARS_ORBIT") return true;
  }
  return false;
}

test("terminal count runs exactly 10 seconds to ignition", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  assert.equal(e.state, "COUNTDOWN");
  const before = e.clock.elapsed;
  run(e, 30, () => e.state !== "COUNTDOWN");
  const spent = e.clock.elapsed - before;
  assert.ok(Math.abs(spent - 10) < 0.15, `count consumed ${spent.toFixed(3)} s, expected 10`);
});

test("abort during the count stops it and leaves the engines off", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  run(e, 4);
  e.command("ABORT");
  assert.equal(e.state, "ABORTED");
  const snap = e.snapshot();
  assert.ok(snap.motors.every((m) => !m.burning), "a motor was still burning after abort");
  assert.equal(snap.plume, 0);
  assert.equal(snap.holdDown, true, "vehicle released the mount after an abort");
});

test("an aborted vehicle cannot launch without re-authorization", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  run(e, 3);
  e.command("ABORT");
  assert.equal(e.command("START_COUNTDOWN"), false);
  assert.equal(e.state, "ABORTED");
});

/* ------------------------------------------------------------------ ascent */

test("vehicle lifts off and climbs", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  const lifted = run(e, 40, () => !e.snapshot().holdDown);
  assert.ok(lifted, "vehicle never released the launch mount");
  run(e, 5);
  const s = e.snapshot();
  assert.ok(s.telemetry.altitude > 0, "no altitude gained after lift-off");
  assert.ok(s.telemetry.velocity > 0, "no velocity after lift-off");
});

test("telemetry stays smooth and self-consistent through the ascent", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  const dt = 1 / 60;
  let lastAlt = 0;
  let lastVel = 0;
  let maxAltJump = 0;
  let maxVelJump = 0;
  for (let i = 0; i < 60 * 60; i++) {
    e.update(dt);
    const t = e.snapshot().telemetry;
    if (i > 0) {
      maxAltJump = Math.max(maxAltJump, Math.abs(t.altitude - lastAlt));
      maxVelJump = Math.max(maxVelJump, Math.abs(t.velocity - lastVel));
    }
    lastAlt = t.altitude;
    lastVel = t.velocity;
    if (e.state === "TRANS_MARS_READY") break;
  }
  // No discontinuities: nothing should teleport between consecutive frames.
  assert.ok(maxAltJump < 20_000, `altitude jumped ${maxAltJump.toFixed(0)} m in one frame`);
  assert.ok(maxVelJump < 400, `velocity jumped ${maxVelJump.toFixed(0)} m/s in one frame`);
});

test("hardware physically separates and is retained in the scene", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  run(e, 60, () => e.snapshot().bodies.length >= 9);
  const s = e.snapshot();
  const kinds = new Set(s.bodies.map((b) => b.kind));
  assert.ok(kinds.has("STRAP_ON"), "strap-ons never separated");
  assert.ok(kinds.has("STAGE"), "no stage ever separated");
  assert.ok(kinds.has("FAIRING"), "heat shield never separated");
  assert.equal(s.bodies.length, 9, `expected 9 separated bodies, got ${s.bodies.length}`);
  assert.ok(
    s.bodies.some((b) => b.range > 1),
    "separated hardware never moved away from the vehicle",
  );
});

test("mission parks at the TMI gate and does not self-advance", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  run(e, 120, () => e.state === "TRANS_MARS_READY");
  assert.equal(e.state, "TRANS_MARS_READY");
  const parked = e.clock.elapsed;
  run(e, 5); // keep updating; the clock must not move
  assert.equal(e.clock.elapsed, parked, "clock advanced while parked at a commander gate");
  assert.equal(e.state, "TRANS_MARS_READY", "mission advanced past a gate on its own");
});

test("mission parks at the MOI gate and does not self-advance", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  run(e, 200, () => e.state === "TRANS_MARS_READY");
  e.command("EXECUTE_TMI");
  run(e, 200, () => e.state === "MARS_ORBIT_INSERTION_READY");
  assert.equal(e.state, "MARS_ORBIT_INSERTION_READY");
  const parked = e.clock.elapsed;
  run(e, 5);
  assert.equal(e.clock.elapsed, parked, "clock advanced while parked at the MOI gate");
});

test("ACCEPTANCE: successful run reaches Mars orbit at exactly 120.000 s", () => {
  const e = new SimulationEngine();
  e.stack.attachAll();
  e.command("BEGIN_INSPECTION");
  e.command("BEGIN_APPROVALS");
  e.command("APPROVALS_COMPLETE");
  e.command("AUTHORIZE_LAUNCH");
  const arrived = flyToMars(e);
  const s = e.snapshot();
  console.log(
    `        final: state=${s.state} clock=${s.telemetry.missionTime.toFixed(3)}s ` +
      `marsProgress=${s.telemetry.marsProgress.toFixed(2)} bodies=${s.bodies.length}`,
  );
  assert.ok(arrived, "mission never reached Mars orbit");
  assert.equal(s.state, "MARS_ORBIT");
  assert.equal(s.missionSuccess, true);
  assert.equal(s.telemetry.marsProgress, 1);
  // Spec §71: the default successful demonstration must finish at 120.000 s.
  assert.ok(
    Math.abs(s.telemetry.missionTime - 120) < 0.02,
    `finished at ${s.telemetry.missionTime.toFixed(3)} s, not 120.000`,
  );
});

test("deliberating at a gate does not change the finish time", () => {
  const e = armed();
  e.command("START_COUNTDOWN");
  run(e, 200, () => e.state === "TRANS_MARS_READY");
  run(e, 30); // commander thinks it over for 30 seconds
  e.command("EXECUTE_TMI");
  run(e, 200, () => e.state === "MARS_ORBIT_INSERTION_READY");
  run(e, 20); // and again
  e.command("EXECUTE_MOI");
  run(e, 200, () => e.state === "MARS_ORBIT");
  const t = e.snapshot().telemetry.missionTime;
  assert.ok(Math.abs(t - 120) < 0.02, `finished at ${t.toFixed(3)} s after deliberating`);
});

console.log(failures === 0 ? "\nAll checks passed.\n" : `\n${failures} check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
