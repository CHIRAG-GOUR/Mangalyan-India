/**
 * Fully procedural WebAudio mission soundscape — no audio files.
 *
 * Layers are synthesised and continuously modulated by the simulation state:
 *  - facility ambience (HVAC, electrical hum, pump loop)
 *  - cryogenic venting / valve hiss
 *  - turbopump spool (harmonic whine)
 *  - combustion roar (broadband, low-shelved)
 *  - low-frequency launch rumble (sub bass, ground-coupled)
 *  - atmospheric aero-roar (dies out with air density -> silence in space)
 *  - spacecraft interior tone once in vacuum
 */

import type { SimSnapshot } from "@/sim/engine";

function noiseBuffer(ctx: AudioContext, seconds = 4, brown = false) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else {
      d[i] = w;
    }
  }
  return buf;
}

interface Layer {
  gain: GainNode;
  filter?: BiquadFilterNode;
  src?: AudioBufferSourceNode | OscillatorNode;
}

export class MissionAudio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  /** True while the mix is faded down for the mission-success music. */
  private ducked = false;
  private comp!: DynamicsCompressorNode;
  private layers: Record<string, Layer> = {};
  private pumpOscs: OscillatorNode[] = [];
  private pumpGain!: GainNode;
  private started = false;
  private lastBeep = 0;
  muted = false;

  async init() {
    if (this.started) return;
    const Ctor: typeof AudioContext =
      (window as unknown as { AudioContext: typeof AudioContext }).AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    await ctx.resume();

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.comp.connect(this.master).connect(ctx.destination);

    const white = noiseBuffer(ctx, 4, false);
    const brown = noiseBuffer(ctx, 6, true);

    const mkNoise = (buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number, g: number) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = g;
      src.connect(filter).connect(gain).connect(this.comp);
      src.start();
      return { src, filter, gain } as Layer;
    };

    // ambience: HVAC air movement
    this.layers["hvac"] = mkNoise(white, "lowpass", 420, 0.7, 0.05);
    // electrical hum 50/100 Hz
    const hum = ctx.createGain();
    hum.gain.value = 0.03;
    hum.connect(this.comp);
    [50, 100, 150].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.5 / (i + 1) ** 2;
      o.connect(g).connect(hum);
      o.start();
    });
    this.layers["hum"] = { gain: hum };
    // pumps / machinery loop
    this.layers["machinery"] = mkNoise(brown, "bandpass", 120, 1.4, 0.05);
    // cryo vent hiss
    this.layers["vent"] = mkNoise(white, "highpass", 2600, 0.6, 0.0);
    // combustion roar
    this.layers["roar"] = mkNoise(white, "lowpass", 1400, 0.9, 0.0);
    // sub rumble
    this.layers["rumble"] = mkNoise(brown, "lowpass", 90, 1.1, 0.0);
    // aero roar
    this.layers["aero"] = mkNoise(white, "bandpass", 700, 0.5, 0.0);
    // interior vacuum tone
    this.layers["interior"] = mkNoise(white, "lowpass", 260, 0.5, 0.0);

    // turbopump harmonic stack
    this.pumpGain = ctx.createGain();
    this.pumpGain.gain.value = 0;
    const pumpFilter = ctx.createBiquadFilter();
    pumpFilter.type = "bandpass";
    pumpFilter.Q.value = 3;
    pumpFilter.frequency.value = 900;
    this.pumpGain.connect(pumpFilter).connect(this.comp);
    [1, 2, 3.02, 4.5].forEach((mult, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? "sawtooth" : "triangle";
      o.frequency.value = 120 * mult;
      const g = ctx.createGain();
      g.gain.value = 0.4 / (i + 1);
      o.connect(g).connect(this.pumpGain);
      o.start();
      this.pumpOscs.push(o);
    });

    this.started = true;
  }

  /**
   * Fades the whole mission mix down so a piece of music can take over, and
   * back up afterwards. Separate from setMuted so the user's own mute toggle
   * is not overwritten by the ducking (spec §62).
   */
  duck(active: boolean, seconds = 1.6) {
    if (!this.master || !this.ctx) return;
    this.ducked = active;
    const target = active ? 0 : this.muted ? 0 : 0.85;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, seconds / 3);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      // While ducked for music, stay silent regardless of the mute toggle.
      const target = m || this.ducked ? 0 : 0.85;
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
    }
  }

  /** short countdown / caution tone */
  beep(freq = 1180, dur = 0.07, vol = 0.07) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    if (ctx.currentTime - this.lastBeep < 0.05) return;
    this.lastBeep = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(this.comp);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  /** vocoder-ish loop radio squelch used when a mission call is posted */
  radioCall() {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.9, false);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1500;
    bp.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.value = 0;
    const now = ctx.currentTime;
    g.gain.linearRampToValueAtTime(0.035, now + 0.05);
    // syllabic amplitude modulation so it reads as speech-like chatter
    for (let i = 0; i < 9; i++) {
      g.gain.linearRampToValueAtTime(0.008 + Math.random() * 0.05, now + 0.08 + i * 0.085);
    }
    g.gain.linearRampToValueAtTime(0.0, now + 0.95);
    src.connect(bp).connect(g).connect(this.comp);
    src.start();
    src.stop(now + 1.0);
  }

  /**
   * @param s simulation snapshot
   * @param camDist distance from camera to vehicle, metres
   * @param interior true when the listener is on-board / in vacuum
   */
  update(s: SimSnapshot, camDist: number, interior: boolean) {
    // Flight quantities now live under `telemetry`; alias them so the mix
    // below reads the same as before.
    const altitude = s.telemetry.altitude;
    const machNumber = s.telemetry.mach;
    // Seconds relative to ignition, for the pre-launch facility ambience.
    const t = s.telemetry.missionTime - 10;
    const airDensity = s.telemetry.airDensity;
    const dynamicPressure = s.telemetry.dynamicPressure;
    // Aggregate turbopump spin-up across every motor still attached.
    const spool =
      s.motors.filter((m) => !m.separated).reduce((a, m) => a + m.ignition, 0) /
      Math.max(1, s.motors.filter((m) => !m.separated).length);
    const ctx = this.ctx;
    if (!ctx || !this.started) return;
    const now = ctx.currentTime;
    const set = (name: string, v: number, tc = 0.12) =>
      this.layers[name]?.gain.gain.setTargetAtTime(Math.max(0, v), now, tc);
    const filt = (name: string, f: number, tc = 0.2) =>
      this.layers[name]?.filter?.frequency.setTargetAtTime(f, now, tc);

    // acoustic distance attenuation + air absorption
    const dist = Math.max(30, camDist);
    const atten = Math.min(1, 260 / dist);
    const airborne = airDensity / 1.225;
    const vacuum = interior || airborne < 0.002;

    const facility = vacuum ? 0 : Math.min(1, 900 / dist) * (1 - s.plume * 0.6);
    set("hvac", 0.06 * facility);
    set("hum", 0.035 * facility);
    set("machinery", 0.055 * facility * (0.4 + 0.6 * (t > -12 ? 1 : 0.3)));

    const venting = t > -14 && t < 0.5 ? 1 : 0;
    set("vent", vacuum ? 0 : 0.05 * venting * atten);

    const avgSpool = spool;
    this.pumpGain.gain.setTargetAtTime(vacuum ? 0.008 * avgSpool : 0.05 * avgSpool * atten, now, 0.1);
    const pumpHz = 90 + avgSpool * 520;
    this.pumpOscs.forEach((o, i) => {
      const mult = [1, 2, 3.02, 4.5][i] ?? 1;
      o.frequency.setTargetAtTime(pumpHz * mult, now, 0.15);
    });

    // combustion + rumble scale with thrust; heavily low-passed with distance
    const power = s.plume;
    set("roar", (vacuum ? 0.03 : 0.34) * power * atten, 0.08);
    filt("roar", vacuum ? 300 : 380 + 2200 * atten);
    set("rumble", (vacuum ? 0.05 : 0.5) * power * (0.5 + 0.5 * Math.exp(-altitude / 3000)) * (0.35 + 0.65 * atten), 0.1);

    // aerodynamic roar: q-driven, disappears in vacuum
    const aero = Math.min(1, dynamicPressure / 30_000) * airborne;
    set("aero", vacuum ? 0 : 0.16 * aero);
    filt("aero", 400 + machNumber * 900);

    set("interior", vacuum ? 0.035 : 0);
  }
}

export const missionAudio = new MissionAudio();
