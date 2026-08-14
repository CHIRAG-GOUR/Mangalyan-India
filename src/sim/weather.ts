/**
 * Launch weather model (spec §13).
 *
 * Replaces the hardcoded "Wind 4.2 / Temp 17.4 / Ceiling UNL" strings that
 * were previously printed in the HUD. These values are generated once per
 * mission from a seeded generator, evolve continuously, and are the same
 * values the weather department check reads — so a WARNING on the panel is
 * the same WARNING that blocks the launch poll.
 *
 * Conditions are modelled on the Sriharikota coastal site in November: warm,
 * humid, with a sea breeze and the tail of the north-east monsoon.
 */

export type ParameterStatus = "PASS" | "WARN" | "FAIL";

export interface WeatherParameter {
  id: string;
  label: string;
  value: number;
  unit: string;
  decimals: number;
  status: ParameterStatus;
  /** Constraint that produced the status, shown in the review panel. */
  limit: string;
}

export interface WeatherState {
  temperature: number;
  pressure: number;
  windSpeed: number;
  windDirection: number;
  windGust: number;
  humidity: number;
  visibility: number;
  cloudCover: number;
  precipitation: number;
  turbulence: number;
  parameters: WeatherParameter[];
  status: ParameterStatus;
}

/**
 * Small deterministic PRNG so a given seed always produces the same weather.
 * Needed for the reproducible acceptance run (spec §71).
 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Launch commit criteria. Values outside these ranges block the launch. */
const LIMITS = {
  windSpeed: { warn: 9, fail: 14 },
  windGust: { warn: 12, fail: 18 },
  visibility: { warn: 6, fail: 3 },
  cloudCover: { warn: 60, fail: 90 },
  precipitation: { warn: 0.2, fail: 1.0 },
  turbulence: { warn: 0.4, fail: 0.7 },
} as const;

const gradeAbove = (v: number, warn: number, fail: number): ParameterStatus =>
  v >= fail ? "FAIL" : v >= warn ? "WARN" : "PASS";

const gradeBelow = (v: number, warn: number, fail: number): ParameterStatus =>
  v <= fail ? "FAIL" : v <= warn ? "WARN" : "PASS";

export class WeatherModel {
  private rand: () => number;
  private t = 0;
  private base: {
    temperature: number;
    pressure: number;
    windSpeed: number;
    windDirection: number;
    humidity: number;
    visibility: number;
    cloudCover: number;
    precipitation: number;
  };
  /** Per-parameter drift phases so the values do not move in lockstep. */
  private phase: number[];

  constructor(seed = 20131105) {
    this.rand = mulberry32(seed);
    this.phase = Array.from({ length: 8 }, () => this.rand() * Math.PI * 2);
    this.base = {
      // Sriharikota in early November: mid-20s °C, humid, light sea breeze.
      temperature: 24 + this.rand() * 5,
      pressure: 1008 + this.rand() * 6,
      windSpeed: 3 + this.rand() * 4,
      windDirection: 40 + this.rand() * 80,
      humidity: 68 + this.rand() * 18,
      visibility: 9 + this.rand() * 6,
      cloudCover: 15 + this.rand() * 35,
      precipitation: this.rand() < 0.75 ? 0 : this.rand() * 0.4,
    };
  }

  update(dt: number) {
    this.t += dt;
  }

  /** Slow sinusoidal drift around the base value. */
  private drift(index: number, amplitude: number, period: number) {
    return Math.sin(this.t / period + this.phase[index]!) * amplitude;
  }

  state(): WeatherState {
    const b = this.base;
    const temperature = b.temperature + this.drift(0, 1.2, 40);
    const pressure = b.pressure + this.drift(1, 1.5, 70);
    const windSpeed = Math.max(0, b.windSpeed + this.drift(2, 2.4, 18));
    const windDirection = (b.windDirection + this.drift(3, 25, 55) + 360) % 360;
    const windGust = windSpeed * (1.35 + 0.25 * Math.abs(Math.sin(this.t / 9)));
    const humidity = Math.min(100, Math.max(0, b.humidity + this.drift(4, 6, 50)));
    const visibility = Math.max(0.5, b.visibility + this.drift(5, 2.5, 60));
    const cloudCover = Math.min(100, Math.max(0, b.cloudCover + this.drift(6, 18, 45)));
    const precipitation = Math.max(0, b.precipitation + this.drift(7, 0.15, 35));
    // Turbulence follows the gust spread rather than being an independent roll.
    const turbulence = Math.min(1, (windGust - windSpeed) / 8 + cloudCover / 400);

    const parameters: WeatherParameter[] = [
      {
        id: "temperature",
        label: "Temperature",
        value: temperature,
        unit: "°C",
        decimals: 1,
        status: "PASS",
        limit: "NO CONSTRAINT",
      },
      {
        id: "pressure",
        label: "Surface pressure",
        value: pressure,
        unit: "hPa",
        decimals: 1,
        status: "PASS",
        limit: "NO CONSTRAINT",
      },
      {
        id: "windSpeed",
        label: "Wind speed",
        value: windSpeed,
        unit: "m/s",
        decimals: 1,
        status: gradeAbove(windSpeed, LIMITS.windSpeed.warn, LIMITS.windSpeed.fail),
        limit: `< ${LIMITS.windSpeed.fail} m/s`,
      },
      {
        id: "windDirection",
        label: "Wind direction",
        value: windDirection,
        unit: "°",
        decimals: 0,
        status: "PASS",
        limit: "NO CONSTRAINT",
      },
      {
        id: "windGust",
        label: "Peak gust",
        value: windGust,
        unit: "m/s",
        decimals: 1,
        status: gradeAbove(windGust, LIMITS.windGust.warn, LIMITS.windGust.fail),
        limit: `< ${LIMITS.windGust.fail} m/s`,
      },
      {
        id: "humidity",
        label: "Relative humidity",
        value: humidity,
        unit: "%",
        decimals: 0,
        status: "PASS",
        limit: "NO CONSTRAINT",
      },
      {
        id: "visibility",
        label: "Visibility",
        value: visibility,
        unit: "km",
        decimals: 1,
        status: gradeBelow(visibility, LIMITS.visibility.warn, LIMITS.visibility.fail),
        limit: `> ${LIMITS.visibility.fail} km`,
      },
      {
        id: "cloudCover",
        label: "Cloud coverage",
        value: cloudCover,
        unit: "%",
        decimals: 0,
        status: gradeAbove(cloudCover, LIMITS.cloudCover.warn, LIMITS.cloudCover.fail),
        limit: `< ${LIMITS.cloudCover.fail} %`,
      },
      {
        id: "precipitation",
        label: "Precipitation rate",
        value: precipitation,
        unit: "mm/h",
        decimals: 2,
        status: gradeAbove(precipitation, LIMITS.precipitation.warn, LIMITS.precipitation.fail),
        limit: `< ${LIMITS.precipitation.fail} mm/h`,
      },
      {
        id: "turbulence",
        label: "Low-level turbulence",
        value: turbulence,
        unit: "idx",
        decimals: 2,
        status: gradeAbove(turbulence, LIMITS.turbulence.warn, LIMITS.turbulence.fail),
        limit: `< ${LIMITS.turbulence.fail}`,
      },
    ];

    const status: ParameterStatus = parameters.some((p) => p.status === "FAIL")
      ? "FAIL"
      : parameters.some((p) => p.status === "WARN")
        ? "WARN"
        : "PASS";

    return {
      temperature,
      pressure,
      windSpeed,
      windDirection,
      windGust,
      humidity,
      visibility,
      cloudCover,
      precipitation,
      turbulence,
      parameters,
      status,
    };
  }
}
