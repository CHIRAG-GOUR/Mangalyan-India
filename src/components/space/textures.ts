/**
 * Procedural texture factory (canvas based, generated once, cached).
 * Gives PBR-grade albedo / roughness / normal maps without shipping bitmaps.
 */
import * as THREE from "three";

const cache = new Map<string, THREE.Texture>();

function make(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, alpha = 0.05) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, (d[i] ?? 0) + n));
    d[i + 1] = Math.max(0, Math.min(255, (d[i + 1] ?? 0) + n));
    d[i + 2] = Math.max(0, Math.min(255, (d[i + 2] ?? 0) + n));
  }
  ctx.putImageData(img, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.globalAlpha = 1;
}

/** White orbital-launcher hull: panel seams, weld lines, stencils, streaking. */
export function hullAlbedo() {
  return make("hullAlbedo", 2048, 2048, (ctx) => {
    const W = 2048;
    const H = 2048;
    ctx.fillStyle = "#d8dade";
    ctx.fillRect(0, 0, W, H);

    // large panel plates with slight tonal variation
    const rows = 26;
    const cols = 18;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const v = 208 + Math.random() * 26;
        ctx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
        ctx.fillRect((x * W) / cols, (y * H) / rows, W / cols - 1, H / rows - 1);
      }
    }
    // seams
    ctx.strokeStyle = "rgba(105,112,122,0.85)";
    ctx.lineWidth = 2.2;
    for (let y = 0; y <= rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, (y * H) / rows);
      ctx.lineTo(W, (y * H) / rows);
      ctx.stroke();
    }
    for (let x = 0; x <= cols; x++) {
      ctx.beginPath();
      ctx.moveTo((x * W) / cols, 0);
      ctx.lineTo((x * W) / cols, H);
      ctx.stroke();
    }
    // rivet rows
    ctx.fillStyle = "rgba(120,127,136,0.7)";
    for (let y = 0; y <= rows; y++) {
      for (let x = 0; x < W; x += 16) {
        ctx.beginPath();
        ctx.arc(x, (y * H) / rows + 6, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // access hatches
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const w = 40 + Math.random() * 90;
      const hh = 30 + Math.random() * 60;
      ctx.strokeStyle = "rgba(96,104,114,0.9)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, hh);
      ctx.fillStyle = "rgba(196,200,206,0.5)";
      ctx.fillRect(x, y, w, hh);
    }
    // stencils / warnings / serials
    const stencils = [
      "DANGER — PRESSURIZED VESSEL",
      "NO STEP",
      "LOX",
      "CH4",
      "ARES IX  S/N B-014",
      "RCS THRUSTER — KEEP CLEAR",
      "GROUND HERE BEFORE SERVICE",
      "MAX PRESS 6.8 BAR",
      "REMOVE BEFORE FLIGHT",
    ];
    ctx.textBaseline = "middle";
    for (let i = 0; i < 70; i++) {
      const s = stencils[Math.floor(Math.random() * stencils.length)] ?? "NO STEP";
      const size = 11 + Math.random() * 15;
      ctx.font = `700 ${size}px "Courier New", monospace`;
      ctx.fillStyle = Math.random() < 0.22 ? "rgba(178,64,42,0.85)" : "rgba(74,82,92,0.85)";
      ctx.fillText(s, Math.random() * (W - 300), Math.random() * H);
    }
    // vertical soot / weather streaks
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const len = 40 + Math.random() * 260;
      const g = ctx.createLinearGradient(x, y, x, y + len);
      g.addColorStop(0, "rgba(90,95,102,0.16)");
      g.addColorStop(1, "rgba(90,95,102,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, y, 1 + Math.random() * 3, len);
    }
    grain(ctx, W, H, 16);
  });
}

/** Roughness map matching the hull: seams and wear are rougher than plate. */
export function hullRoughness() {
  const t = make("hullRough", 1024, 1024, (ctx) => {
    const W = 1024;
    const H = 1024;
    ctx.fillStyle = "#5a5a5a";
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 3000; i++) {
      const v = 60 + Math.random() * 120;
      ctx.fillStyle = `rgba(${v},${v},${v},0.25)`;
      ctx.fillRect(Math.random() * W, Math.random() * H, 4 + Math.random() * 40, 4 + Math.random() * 40);
    }
    ctx.strokeStyle = "rgba(215,215,215,0.8)";
    ctx.lineWidth = 2;
    for (let y = 0; y <= 26; y++) {
      ctx.beginPath();
      ctx.moveTo(0, (y * H) / 26);
      ctx.lineTo(W, (y * H) / 26);
      ctx.stroke();
    }
    grain(ctx, W, H, 40);
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Dark scorched metal for engine bay / thrust structure. */
export function engineMetal() {
  return make("engineMetal", 1024, 1024, (ctx) => {
    const W = 1024;
    ctx.fillStyle = "#2b2c30";
    ctx.fillRect(0, 0, W, W);
    for (let i = 0; i < 1400; i++) {
      const v = 30 + Math.random() * 70;
      ctx.fillStyle = `rgba(${v},${v - 4},${v - 8},0.5)`;
      ctx.fillRect(Math.random() * W, Math.random() * W, 2 + Math.random() * 26, 2 + Math.random() * 26);
    }
    // heat tint bands
    for (let i = 0; i < 26; i++) {
      const y = Math.random() * W;
      const g = ctx.createLinearGradient(0, y, 0, y + 70);
      g.addColorStop(0, "rgba(120,72,36,0.14)");
      g.addColorStop(1, "rgba(60,70,90,0.10)");
      ctx.fillStyle = g;
      ctx.fillRect(0, y, W, 70);
    }
    grain(ctx, W, W, 26);
  });
}

/** Weathered pad concrete. */
export function concrete() {
  return make("concrete", 1024, 1024, (ctx) => {
    const W = 1024;
    ctx.fillStyle = "#4a4b4d";
    ctx.fillRect(0, 0, W, W);
    for (let i = 0; i < 5200; i++) {
      const v = 52 + Math.random() * 46;
      ctx.fillStyle = `rgba(${v},${v},${v - 2},0.45)`;
      ctx.beginPath();
      ctx.arc(Math.random() * W, Math.random() * W, Math.random() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    // expansion joints
    ctx.strokeStyle = "rgba(26,26,28,0.9)";
    ctx.lineWidth = 5;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo((i * W) / 8, 0);
      ctx.lineTo((i * W) / 8, W);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (i * W) / 8);
      ctx.lineTo(W, (i * W) / 8);
      ctx.stroke();
    }
    // scorch
    for (let i = 0; i < 16; i++) {
      const x = Math.random() * W;
      const y = Math.random() * W;
      const r = 60 + Math.random() * 220;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(14,14,16,0.5)");
      g.addColorStop(1, "rgba(14,14,16,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    grain(ctx, W, W, 24);
  });
}

/** Soft radial puff sprite used for smoke, steam and dust. */
export function puff() {
  return make("puff", 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.62)");
    g.addColorStop(0.7, "rgba(255,255,255,0.16)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // break up the perfect circle so clouds look turbulent
    for (let i = 0; i < 300; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 120;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      const rad = 6 + Math.random() * 34;
      const gg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const al = 0.05 * (1 - r / 130);
      gg.addColorStop(0, `rgba(255,255,255,${Math.max(0, al)})`);
      gg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gg;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // clip to circle-ish alpha falloff
    ctx.globalCompositeOperation = "destination-in";
    const mask = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    mask.addColorStop(0, "rgba(255,255,255,1)");
    mask.addColorStop(0.75, "rgba(255,255,255,0.8)");
    mask.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalCompositeOperation = "source-over";
  });
}

/** 3D-ish curl noise lookup (tiling value noise) as a data texture. */
export function noiseTexture(size = 128) {
  const key = `noise${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const data = new Uint8Array(size * size * 4);
  const rand = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const vnoise = (x: number, y: number, per: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const w = (a: number, b: number) => rand(((a % per) + per) % per, ((b % per) + per) % per);
    return lerp(lerp(w(xi, yi), w(xi + 1, yi), xf), lerp(w(xi, yi + 1), w(xi + 1, yi + 1), xf), yf);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      for (let c = 0; c < 4; c++) {
        const per = [4, 8, 16, 32][c] ?? 8;
        let v = 0;
        let amp = 0.5;
        let f = per;
        for (let o = 0; o < 4; o++) {
          v += vnoise((x / size) * f, (y / size) * f, f) * amp;
          amp *= 0.5;
          f *= 2;
        }
        data[i + c] = Math.floor(Math.max(0, Math.min(1, v)) * 255);
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}
