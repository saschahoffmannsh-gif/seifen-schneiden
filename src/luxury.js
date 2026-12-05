// SS-33: Luxus-Probenseifen als Paketbeilage.
// Einmal mit Münzen freischalten (ab einer Stufe kaufbar). Danach stehen sie für
// Aufträge mit Luxus-Anteil bereit, und man kann optional beim Packen eine Probe
// (ein paar Würfel) beilegen. Eine Probe erhöht die Chance, dass genau dieser
// Stammkunde später einen Auftrag mit diesem teuren Anteil aufgibt.
import { save } from './save.js';
import { friendRec, heartsFromXp } from './customers.js';
import { progressInfo } from './progress.js';

const hx = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

function L(id, key, name, badge, minLevel, cost, sampleCost, makeCost, pay, colors) {
  const base = hx(colors[0]), light = hx(colors[1]), accent = hx(colors[2]);
  const swatch = `linear-gradient(145deg, #${colors[1].toString(16).padStart(6, '0')}, #${colors[0].toString(16).padStart(6, '0')} 55%, #${colors[2].toString(16).padStart(6, '0')})`;
  return {
    id, key, name, badge, minLevel, cost, sampleCost, makeCost, pay,
    base, light, accent, swatch,
    lux: true, unlocked: false,
  };
}

/**
 * SS-36: Spalten minLevel, cost (einmal freischalten), sampleCost (alter Probenpreis, nur noch
 * Bezugsgröße), makeCost (eine Herstellung im Labor, ca. 2,5–3 × Probenpreis, runde Werte),
 * pay (Aufpreis Anteil). Eine Herstellung ergibt LAB_BATCH Proben.
 * Sieben Luxusseifen, von zugänglicher Aloe Vera bis spätem Diamantstaub. */
export const LUXURY_SOAPS = [
  L(60, 'aloevera',  'Aloe Vera',    'mit Aloe-Vera-Anteil',  5,  80, 12,  30, 28, [0x8fce7a, 0xd8f5c8, 0x3e8a4a]),
  L(61, 'gold',      'Gold',         'mit Goldanteil',        6, 120, 18,  50, 40, [0xe8c65a, 0xfff0b4, 0xb8862a]),
  L(62, 'perle',     'Perle',        'mit Perlenanteil',      7, 140, 20,  55, 44, [0xf4efe6, 0xffffff, 0xd4c4b0]),
  L(63, 'seide',     'Seide',        'mit Seidenanteil',      8, 160, 22,  60, 48, [0xf0d4c4, 0xfff6ee, 0xc9928a]),
  L(64, 'rosengold', 'Rosengold',    'mit Rosengoldanteil',   9, 200, 26,  70, 56, [0xe8a878, 0xffd4b8, 0xb85a4a]),
  L(65, 'platin',    'Platin',       'mit Platinanteil',     11, 260, 30,  80, 64, [0xd8dee8, 0xf6f8fc, 0x8a96a8]),
  L(66, 'diamant',   'Diamantstaub', 'mit Diamantstaub',     13, 340, 36, 100, 80, [0xe8f4fc, 0xffffff, 0x7ec8e8]),
];

export const LUX_BY_KEY = Object.fromEntries(LUXURY_SOAPS.map((s) => [s.key, s]));
export const LUX_BY_ID = Object.fromEntries(LUXURY_SOAPS.map((s) => [s.id, s]));
export const LUX_MIN_LEVEL = Math.min(...LUXURY_SOAPS.map((s) => s.minLevel));
export const LUX_SAVE_PREFIX = 'lux:';

/** SS-36: Labor. Eine Herstellung = 4 Proben; mehr als LAB_MAX je Sorte passt nicht ins Regal. */
export const LAB_BATCH = 4;
export const LAB_MAX = 12;
export const LAB_MIN_LEVEL = LUX_MIN_LEVEL;
export function labStock(keyOrSoap) {
  const key = typeof keyOrSoap === 'string' ? keyOrSoap : keyOrSoap && keyOrSoap.key;
  return LUX_BY_KEY[key] ? save.labStock(key) : 0;
}
/** Eine Probe aus dem Vorrat nehmen (beim Verschicken). false, wenn keine da ist. */
export function takeLabSample(key) {
  const n = labStock(key);
  if (n <= 0) return false;
  save.setLabStock(key, n - 1);
  return true;
}
export function addLabSamples(key, n = LAB_BATCH) {
  if (!LUX_BY_KEY[key]) return 0;
  const v = Math.min(LAB_MAX, labStock(key) + Math.max(0, n | 0));
  save.setLabStock(key, v);
  return v;
}
/** Kann eine weitere Charge hergestellt werden, ohne über LAB_MAX zu kommen? */
export function labRoom(key) {
  return labStock(key) + LAB_BATCH <= LAB_MAX;
}
/** Labor im Menü sichtbar (gleiche Schwelle wie die Luxus-Leiste). */
export function labVisible(level = progressInfo().level) {
  return luxVisible(level);
}

/** Ein Seifenobjekt nach id oder key, inklusive Luxus. */
export function soapById(id) {
  return LUX_BY_ID[id] || null;
}
export function soapByKey(key) {
  return LUX_BY_KEY[key] || null;
}
export function isLuxury(soap) {
  return !!(soap && (soap.lux || LUX_BY_ID[soap.id] || LUX_BY_KEY[soap.key]));
}

export function applyLuxuryUnlocks() {
  for (const s of LUXURY_SOAPS) s.unlocked = save.isUnlocked(LUX_SAVE_PREFIX + s.key);
}

export function isLuxUnlocked(keyOrSoap) {
  const key = typeof keyOrSoap === 'string' ? keyOrSoap : keyOrSoap && keyOrSoap.key;
  const s = LUX_BY_KEY[key];
  return !!(s && s.unlocked);
}

export function luxBuyable(s, level = progressInfo().level) {
  return !!s && (s.minLevel || 1) <= level;
}

export function unlockedLuxury() {
  return LUXURY_SOAPS.filter((s) => s.unlocked);
}

/** Luxusseifen, die zwischen zwei Stufen neu kaufbar werden (nicht automatisch frei). */
export function luxuryUnlockedBetween(fromLevel, toLevel) {
  return LUXURY_SOAPS.filter((s) => s.minLevel > fromLevel && s.minLevel <= toLevel);
}

export function luxVisible(level = progressInfo().level) {
  return level >= LUX_MIN_LEVEL || LUXURY_SOAPS.some((s) => s.unlocked);
}

/** Aufpreis für einen 10- oder 20-Prozent-Anteil. */
export function luxPay(lux, pct = 10) {
  const base = (lux && lux.pay) || 0;
  return pct >= 20 ? Math.round(base * 1.6) : base;
}

/**
 * Chance, dass dieser Kunde genau diesen Anteil bestellt, nach Anzahl der Proben
 * (an ihn) und aktueller Freundschaft. Halbiert, wenn der letzte Auftrag schon
 * denselben Anteil hatte.
 */
export function sampleChance(count, hearts = 0, repeat = false, rich = false) {
  const n = Math.max(0, count | 0);
  if (n <= 0) return 0;
  let p = n >= 3 ? 0.52 : n === 2 ? 0.42 : 0.28;
  p += Math.max(0, hearts | 0) * 0.03;
  if (rich) p += 0.04; // zwei Scheiben in einer Probe: etwas großzügiger
  if (repeat) p *= 0.5;
  return Math.min(0.72, p);
}

export function samplesOf(name) {
  const r = friendRec(name);
  return r.samples && typeof r.samples === 'object' ? r.samples : {};
}

export function sampleCount(name, key) {
  return samplesOf(name)[key] | 0;
}

export function recordSample(name, key, { rich = false } = {}) {
  if (!name || !LUX_BY_KEY[key]) return 0;
  const r = friendRec(name);
  if (!r.samples || typeof r.samples !== 'object') r.samples = {};
  r.samples[key] = (r.samples[key] || 0) + 1;
  if (rich) {
    if (!r.sampleRich || typeof r.sampleRich !== 'object') r.sampleRich = {};
    r.sampleRich[key] = true;
  }
  save.flush();
  return r.samples[key];
}

export function rememberLastLux(name, key) {
  const r = friendRec(name);
  r.lastLux = key || null;
  save.flush();
}

/**
 * Würfelt, ob der Auftrag dieses Kunden einen Luxus-Anteil bekommt.
 * Nur freigeschaltete Sorten, und nur wenn der Kunde mindestens eine Probe
 * dieser Sorte bekommen hat. Höchstens ein Anteil je Auftrag.
 */
export function rollLuxuryAnteil(customer, { unlocked, rnd = Math.random } = {}) {
  if (!customer) return null;
  const pool = (unlocked && unlocked.length) ? unlocked : unlockedLuxury();
  if (!pool.length) return null;
  const rec = friendRec(customer);
  const hearts = heartsFromXp(rec.xp || 0);
  const counts = rec.samples && typeof rec.samples === 'object' ? rec.samples : {};
  const hits = [];
  for (const lux of pool) {
    const n = counts[lux.key] | 0;
    const rich = !!(rec.sampleRich && rec.sampleRich[lux.key]);
    const p = sampleChance(n, hearts, rec.lastLux === lux.key, rich);
    if (p > 0 && rnd() < p) hits.push({ lux, w: n });
  }
  if (!hits.length) return null;
  const sum = hits.reduce((a, h) => a + Math.max(1, h.w), 0);
  let r = rnd() * sum;
  let pick = hits[0].lux;
  for (const h of hits) {
    r -= Math.max(1, h.w);
    if (r <= 0) { pick = h.lux; break; }
  }
  const pct = hearts >= 3 && rnd() < 0.25 ? 20 : 10;
  return { lux: pick, pct, pay: luxPay(pick, pct) };
}

/**
 * 10 oder 20 % Luxus in eine Mischung einfügen (Summe bleibt 100, Schritte von 10).
 * Höchstens 4 Sorten insgesamt (Küchenregal): bei schon 4 Sorten fällt der kleinste
 * Anteil weg bzw. wird ersetzt.
 */
export function applyLuxuryAnteil(mix, lux, pct = 10) {
  const p = pct >= 20 ? 20 : 10;
  if (!mix || !mix.length || !lux) return mix;
  const copy = mix.map((m) => ({ soap: m.soap, pct: m.pct }));
  if (copy.some((m) => m.soap && (m.soap.id === lux.id || m.soap.key === lux.key))) {
    return copy;
  }
  if (copy.length >= 4) {
    copy.sort((a, b) => a.pct - b.pct || a.soap.id - b.soap.id);
    const drop = copy.shift();
    const leftover = (drop.pct || 0) - p;
    if (leftover >= 10 && copy[0]) copy[0].pct += leftover;
    else if (leftover > 0 && copy[0]) {
      // Rest auf den größten legen, damit die Summe 100 bleibt
      copy.sort((a, b) => b.pct - a.pct);
      copy[0].pct += leftover;
    }
  } else {
    copy.sort((a, b) => b.pct - a.pct);
    let need = p;
    for (const m of copy) {
      const can = Math.max(0, m.pct - 10);
      const take = Math.min(can, need);
      m.pct -= take;
      need -= take;
      if (!need) break;
    }
    if (need) {
      // sollte nicht vorkommen; notfalls den größten weiter kürzen
      copy[0].pct = Math.max(10, copy[0].pct - need);
    }
  }
  copy.push({ soap: lux, pct: p, lux: true });
  const sum = copy.reduce((a, m) => a + m.pct, 0);
  if (sum !== 100 && copy[0]) {
    copy.sort((a, b) => b.pct - a.pct);
    copy[0].pct += 100 - sum;
  }
  return copy.sort((a, b) => b.pct - a.pct || a.soap.id - b.soap.id);
}

/** Luxus-Anteil eines Auftrags (erste Seife, die einen hat). */
export function orderLuxury(order) {
  if (!order) return null;
  for (const it of order.items || [order]) {
    if (it.lux) return it.lux;
    const m = (it.mix || order.mix || []).find((x) => x.lux || isLuxury(x.soap));
    if (m) return { soap: m.soap, pct: m.pct, pay: it.luxPay || 0, badge: m.soap.badge };
  }
  return null;
}

export function itemLuxury(it) {
  if (!it) return null;
  if (it.lux && it.lux.name) return it.lux;
  const m = (it.mix || []).find((x) => x.lux || isLuxury(x.soap));
  if (!m) return null;
  return { soap: m.soap, pct: m.pct, pay: luxPay(m.soap, m.pct), badge: m.soap.badge };
}
