// Hochauflösende Looks der Luxusseifen: schimmernde Partikel, Metallglanz,
// perlmuttartige Bänder – als Funktion colorAt im Entwurfsraster (15×24×10),
// dieselbe Quelle für Würfel, Regal-Atlas und Vorschaubilder. Keine Pixelkacheln.
import { LUXURY_SOAPS } from './luxury.js';

export const LUX_NX = 15, LUX_NY = 24, LUX_NZ = 10;
export const LUX_TILE_W = 256, LUX_TILE_H = 410;

const hx = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => t < 0 ? 0 : t > 1 ? 1 : t;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function set(out, c) { out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; return out; }
function mixc(out, a, b, t) {
  const k = clamp01(t);
  out[0] = lerp(a[0], b[0], k); out[1] = lerp(a[1], b[1], k); out[2] = lerp(a[2], b[2], k);
  return out;
}
function shade(out, k) {
  out[0] = Math.min(1, out[0] * k); out[1] = Math.min(1, out[1] * k); out[2] = Math.min(1, out[2] * k);
  return out;
}

function hash(i, j, k, s = 0) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function noise(x, y, z, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  let v = 0;
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    v += hash(ix + dx, iy + dy, iz + dz, s) * (dx ? ux : 1 - ux) * (dy ? uy : 1 - uy) * (dz ? uz : 1 - uz);
  }
  return v;
}
const fbm = (x, y, z, s) => noise(x, y, z, s) * 0.55 + noise(x * 2.13, y * 2.13, z * 2.13, s + 7) * 0.3
  + noise(x * 4.3, y * 4.3, z * 4.3, s + 13) * 0.15;
const speck = (x, y, z, s) => hash(Math.floor(x), Math.floor(y), Math.floor(z), s);

const C = {
  aloe0: hx(0xb8e89a), aloe1: hx(0xe8f8d4), aloe2: hx(0x5fa85a), aloe3: hx(0xd4f0a0), aloeGel: hx(0x8fd46a), goldVeil: hx(0xe8d878),
  gold0: hx(0xf0d78a), gold1: hx(0xfff6cc), gold2: hx(0xc9a034), gold3: hx(0x8a6818), goldFlake: hx(0xffe27a), goldHi: hx(0xfffbeb),
  pearl0: hx(0xf6f1e8), pearl1: hx(0xffffff), pearl2: hx(0xe8d8c8), pearlPink: hx(0xf6ddd8), pearlAqua: hx(0xd8ece8), pearlCore: hx(0xfff8f0),
  silk0: hx(0xf4dcd0), silk1: hx(0xfff8f2), silk2: hx(0xe0b8a8), silk3: hx(0xc99088), silkShine: hx(0xfff5ea),
  rose0: hx(0xf0c09a), rose1: hx(0xffe0c4), rose2: hx(0xd47858), rose3: hx(0x8a4038), roseFlake: hx(0xffd0a0),
  plat0: hx(0xe4e8f0), plat1: hx(0xf8f9fc), plat2: hx(0xa8b0c0), plat3: hx(0x6a7488), platHi: hx(0xffffff),
  ice0: hx(0xe8f4fc), ice1: hx(0xffffff), ice2: hx(0xb8dcf0), ice3: hx(0x7ec0e0), iceSpark: hx(0xf0fbff),
};

/** Metall-Flocke: in einer Zelle ein gedrehtes Rhomben-Blatt. */
function flake(x, y, z, scale, seed, dens) {
  const fx = x * scale, fy = y * scale;
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(z * 0.8);
  if (hash(ix, iy, iz, seed) >= dens) return 0;
  const ang = hash(ix, iy, iz, seed + 3) * 6.283;
  const px = (fx - ix - 0.5) * Math.cos(ang) + (fy - iy - 0.5) * Math.sin(ang);
  const py = -(fx - ix - 0.5) * Math.sin(ang) + (fy - iy - 0.5) * Math.cos(ang);
  const w = 0.18 + hash(ix, iy, iz, seed + 5) * 0.22;
  const h = 0.07 + hash(ix, iy, iz, seed + 7) * 0.08;
  const d = Math.abs(px) / w + Math.abs(py) / h;
  if (d > 1) return 0;
  const hi = clamp01(1 - (px + 0.4) * 1.4) * (1 - d);
  return 0.55 + hi * 0.45;
}

function pearlOrb(x, y, z, scale, seed, dens) {
  const fx = x * scale, fy = y * scale * 0.85, fz = z * 0.6;
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  if (hash(ix, iy, iz, seed) >= dens) return 0;
  const cx = ix + 0.35 + hash(ix, iy, iz, seed + 1) * 0.3;
  const cy = iy + 0.35 + hash(ix, iy, iz, seed + 2) * 0.3;
  const r = 0.22 + hash(ix, iy, iz, seed + 3) * 0.12;
  const d = Math.hypot(fx - cx, fy - cy);
  if (d > r) return 0;
  const t = 1 - d / r;
  const hi = Math.hypot(fx - cx + r * 0.35, fy - cy + r * 0.4);
  return t * t * (hi < r * 0.45 ? 1.15 : 0.75);
}

const LOOK = {
  aloevera(x, y, z, out) {
    const n = fbm(x * 0.18, y * 0.16, z * 0.3, 60);
    const vein = Math.abs(Math.sin((x * 0.55 + fbm(x * 0.3, y * 0.4, z, 61) * 2.2) * 1.2) + (y - 12) * 0.04);
    mixc(out, C.aloe0, C.aloe1, 0.35 + n * 0.65);
    if (vein < 0.18) mixc(out, out, C.aloe2, (1 - vein / 0.18) * 0.55);
    const gel = fbm(x * 0.5, y * 0.45, z * 0.5, 62);
    if (gel > 0.62) mixc(out, out, C.aloeGel, (gel - 0.62) * 1.6);
    // feine goldgrüne Gleißpunkte im Gel
    if (speck(x * 2.4, y * 2.4, z, 63) < 0.06) mixc(out, out, C.goldVeil, 0.55);
    if (speck(x * 3.1, y * 3.1, z, 64) < 0.03) mixc(out, out, C.aloe1, 0.8);
    return shade(out, 0.96 + n * 0.1);
  },
  gold(x, y, z, out) {
    const n = fbm(x * 0.16, y * 0.14, z * 0.28, 70);
    mixc(out, C.gold0, C.gold1, 0.25 + n * 0.7);
    const vein = fbm(x * 0.22 + y * 0.05, y * 0.18, z, 71);
    if (vein > 0.62) mixc(out, out, C.gold2, (vein - 0.62) * 1.4);
    const fl = flake(x, y, z, 1.55, 72, 0.34);
    if (fl) mixc(out, out, fl > 0.85 ? C.goldHi : C.goldFlake, 0.55 + fl * 0.45);
    const fl2 = flake(x + 4, y + 2, z, 2.3, 73, 0.2);
    if (fl2) mixc(out, out, C.gold2, 0.4 + fl2 * 0.5);
    if (speck(x * 3.4, y * 3.4, z, 74) < 0.035) set(out, C.goldHi);
    return shade(out, 0.97 + n * 0.08);
  },
  perle(x, y, z, out) {
    const band = 0.5 + 0.5 * Math.sin((y * 0.42 + x * 0.12 + fbm(x * 0.2, y * 0.2, z, 80) * 2.4));
    mixc(out, C.pearl0, C.pearlPink, smooth(0.15, 0.55, band));
    mixc(out, out, C.pearlAqua, smooth(0.5, 0.9, band) * 0.55);
    mixc(out, out, C.pearl1, fbm(x * 0.3, y * 0.25, z, 81) * 0.35);
    const orb = pearlOrb(x, y, z, 1.15, 82, 0.28);
    if (orb) mixc(out, out, orb > 1 ? C.pearl1 : C.pearlCore, Math.min(1, orb));
    if (speck(x * 2.8, y * 2.8, z, 83) < 0.04) mixc(out, out, C.pearl1, 0.7);
    return shade(out, 0.98 + band * 0.05);
  },
  seide(x, y, z, out) {
    const wave = Math.sin((x * 0.9 + y * 1.7) * 0.85 + fbm(x * 0.15, y * 0.15, z, 90) * 1.8);
    const moire = Math.sin((x * 2.4 - y * 0.6) * 1.1) * 0.5 + 0.5;
    mixc(out, C.silk0, C.silk1, 0.35 + wave * 0.25);
    mixc(out, out, C.silk2, moire * 0.28);
    const shine = clamp01(0.55 + wave * 0.55);
    if (shine > 0.72) mixc(out, out, C.silkShine, (shine - 0.72) * 2.2);
    if (speck(x * 4, y * 1.2, z, 91) < 0.05) mixc(out, out, C.silk3, 0.25);
    return shade(out, 0.97 + shine * 0.06);
  },
  rosengold(x, y, z, out) {
    const n = fbm(x * 0.17, y * 0.15, z * 0.3, 100);
    const vein = Math.abs(Math.sin((x * 0.35 + y * 0.22) + n * 3.2));
    mixc(out, C.rose0, C.rose1, 0.3 + n * 0.6);
    if (vein < 0.22) mixc(out, out, C.rose2, (1 - vein / 0.22) * 0.7);
    if (vein < 0.08) mixc(out, out, C.rose3, (1 - vein / 0.08) * 0.45);
    const fl = flake(x, y, z, 1.7, 101, 0.3);
    if (fl) mixc(out, out, fl > 0.85 ? C.rose1 : C.roseFlake, 0.5 + fl * 0.5);
    if (speck(x * 3.2, y * 3.2, z, 102) < 0.04) mixc(out, out, C.rose1, 0.85);
    return shade(out, 0.96 + n * 0.1);
  },
  platin(x, y, z, out) {
    const n = fbm(x * 0.18, y * 0.16, z * 0.28, 110);
    mixc(out, C.plat0, C.plat1, 0.4 + n * 0.55);
    const vein = fbm(x * 0.4, y * 0.22, z, 111);
    if (vein > 0.64) mixc(out, out, C.plat2, (vein - 0.64) * 1.5);
    const fl = flake(x, y, z, 1.9, 112, 0.26);
    if (fl) mixc(out, out, fl > 0.88 ? C.platHi : C.plat2, 0.45 + fl * 0.55);
    if (speck(x * 3.6, y * 3.6, z, 113) < 0.05) set(out, C.platHi);
    return shade(out, 0.98 + n * 0.06);
  },
  diamant(x, y, z, out) {
    const n = fbm(x * 0.2, y * 0.18, z * 0.3, 120);
    mixc(out, C.ice0, C.ice1, 0.45 + n * 0.5);
    const facet = Math.abs(Math.sin(x * 0.95 + y * 0.4) * Math.cos(y * 0.7 - x * 0.2 + n * 2));
    if (facet > 0.55) mixc(out, out, C.ice2, (facet - 0.55) * 1.1);
    // scharfe Glitzer: einzelne helle Facetten
    const gx = x * 2.8, gy = y * 2.8;
    const ix = Math.floor(gx), iy = Math.floor(gy);
    if (hash(ix, iy, Math.floor(z), 121) < 0.12) {
      const dx = gx - ix - 0.5, dy = gy - iy - 0.5;
      const d = Math.abs(dx) + Math.abs(dy);
      if (d < 0.22) mixc(out, out, d < 0.08 ? C.iceSpark : C.ice3, 1 - d / 0.22);
    }
    if (speck(x * 4.2, y * 4.2, z, 122) < 0.045) set(out, C.ice1);
    return shade(out, 0.98 + facet * 0.06);
  },
};

export const LUX_ROUGH = {
  aloevera: 0.28, gold: 0.16, perle: 0.22, seide: 0.24,
  rosengold: 0.16, platin: 0.14, diamant: 0.10,
};
export const LUX_METAL = {
  aloevera: 0.18, gold: 0.72, perle: 0.35, seide: 0.22,
  rosengold: 0.68, platin: 0.8, diamant: 0.55,
};

export function luxColorAt(soap, x, y, z, out) {
  const key = soap && soap.key;
  const fn = LOOK[key];
  if (fn) return fn(x, y, z, out);
  return set(out, (soap && soap.base) || [1, 1, 1]);
}

export function luxLookColor(soap, i, j, k, out) {
  const SX = LUX_NX / 12, SY = LUX_NY / 20, SZ = LUX_NZ / 10;
  return luxColorAt(soap, (i + 0.5) * SX, (j + 0.5) * SY, (k + 0.5) * SZ, out);
}

export function luxRough(soap) { return LUX_ROUGH[soap && soap.key] ?? 0.2; }
export function luxMetal(soap) { return LUX_METAL[soap && soap.key] ?? 0.4; }

/** Eine Vorderseite in voller Kachelgröße (kein Downscale der Quelle). */
export function paintLuxFace(ctx, soap, ox, oy, w, h) {
  const img = ctx.createImageData(w, h), d = img.data, out = [0, 0, 0];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const x = (px + 0.5) / w * LUX_NX;
    const y = LUX_NY - (py + 0.5) / h * LUX_NY;
    luxColorAt(soap, x, y, LUX_NZ - 0.5, out);
    const o = (py * w + px) * 4;
    d[o] = out[0] * 255; d[o + 1] = out[1] * 255; d[o + 2] = out[2] * 255; d[o + 3] = 255;
  }
  ctx.putImageData(img, ox, oy);
}

let atlasCanvas = null;
export function makeLuxuryAtlas() {
  if (atlasCanvas) return atlasCanvas;
  const n = LUXURY_SOAPS.length;
  const c = document.createElement('canvas');
  c.width = n * LUX_TILE_W;
  c.height = LUX_TILE_H;
  const g = c.getContext('2d', { willReadFrequently: true });
  LUXURY_SOAPS.forEach((s, i) => paintLuxFace(g, s, i * LUX_TILE_W, 0, LUX_TILE_W, LUX_TILE_H));
  atlasCanvas = c;
  return c;
}

export function luxAtlasIndex(soap) {
  return Math.max(0, LUXURY_SOAPS.findIndex((s) => s.id === soap.id || s.key === soap.key));
}

const thumbs = {};
export function luxuryThumb(soap, w = 160, h = 256) {
  const key = (soap.key || soap.id) + ':' + w + 'x' + h;
  if (thumbs[key]) return thumbs[key];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  paintLuxFace(g, soap, 0, 0, w, h);
  // weiche Kissenkante, damit das Bildchen wie ein Seifenstück wirkt
  g.globalCompositeOperation = 'destination-in';
  const r = Math.min(w, h) * 0.14;
  g.beginPath();
  g.roundRect(1, 1, w - 2, h - 2, r);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  // leichter Glanz oben links
  const lg = g.createLinearGradient(0, 0, w, h * 0.5);
  lg.addColorStop(0, 'rgba(255,255,255,0.35)');
  lg.addColorStop(0.4, 'rgba(255,255,255,0)');
  g.fillStyle = lg;
  g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, r); g.fill();
  return (thumbs[key] = c.toDataURL());
}

/** Farbwert als css (Swatch/Chips). */
export function luxCss(soap) {
  if (soap && soap.swatch) return soap.swatch;
  const b = soap && soap.base;
  if (Array.isArray(b)) return `rgb(${b.map((c) => Math.round(c * 255)).join(',')})`;
  return '#e8d78a';
}
