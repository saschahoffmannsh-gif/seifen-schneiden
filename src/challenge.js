// SS-27: Mischgenauigkeit, Kundengeduld und die zusammengesetzte Bewertung.
// Reine Formeln, ohne DOM – damit sie in STATUS.md und in Proben prüfbar bleiben.
// Eine Scheibe sind 10 % der Form. Frühe Stufen verzeihen etwa eine Scheibe,
// später zieht sich das Band langsam enger.

import { MAX_LEVEL } from './progress.js';

/** Weiches / enges Toleranzband (Prozentpunkte der Form) je Spielerstufe. */
export function mixTolerance(level = 1) {
  const L = Math.max(1, Math.min(MAX_LEVEL, +level || 1));
  const t = (L - 1) / Math.max(1, MAX_LEVEL - 1); // 0 auf Stufe 1, 1 auf Stufe 17
  return {
    soft: 12 - 8 * t,   // 12 → 4
    tight: 6 - 4 * t,   //  6 → 2
    level: L,
  };
}

const slack = (d, tol) => Math.max(0, d - tol);

/**
 * Genauigkeit der aktuellen Mischung.
 * Abweichung je Rezept-Sorte (Prozentpunkte der Form, also auch Überfüllen)
 * jenseits des weichen Bands, plus fremde Sorten ohne Toleranz.
 * Die Füllung steckt schon in den Sortenanteilen (Summe = Füllung) und wird
 * nicht extra abgezogen; für „Perfekt!“ muss sie trotzdem im engen Band um 100 % liegen.
 */
export function mixAccuracy({ mix = [], pcts = {}, fill = 0 } = {}, tol = mixTolerance(1)) {
  const soft = +tol.soft, tight = +tol.tight;
  let dev = 0, extra = 0;
  const used = new Set();
  const rows = [];
  let allTight = (fill || 0) >= 1;
  for (const m of mix) {
    const id = m.soap ? m.soap.id : m.id;
    used.add(id);
    const a = pcts[id] || 0;
    const d = Math.abs(a - m.pct);
    dev += slack(d, soft);
    if (d > tight) allTight = false;
    rows.push({ id, actual: a, target: m.pct, d, ok: d <= soft, tight: d <= tight, over: a > m.pct + soft });
  }
  for (const key of Object.keys(pcts)) {
    const id = +key;
    if (!used.has(id) && (pcts[id] || 0) > 0.5) {
      extra += pcts[id];
      allTight = false;
    }
  }
  const fillD = Math.abs((fill || 0) - 100);
  if ((fill || 0) < 1 || fillD > tight) allTight = false;
  const accuracy = Math.max(0, Math.round(100 - dev - extra));
  const perfect = allTight && extra < 0.5;
  const grade = perfect ? 'Perfekt' : accuracy >= 90 ? 'Sehr gut' : accuracy >= 75 ? 'Gut' : 'Ok';
  return { accuracy, grade, perfect, dev, extra, fill: Math.round(fill || 0), fillD, rows, soft, tight };
}

/** 0–5 Sterne aus der Genauigkeit (vor Zusatz/Form). 100 % = 5. */
export function starsFromAccuracy(accuracy) {
  return Math.max(0, Math.min(5, (accuracy || 0) / 20));
}

/** Lohn-Faktor der Seife: 1 Stern → 0,65×, 5 Sterne → 1,25× (wie früher die 3-Sterne-Spitze). */
export function priceFactor(stars) {
  const s = Math.max(1, Math.min(5, +stars || 1));
  return 0.50 + 0.15 * s;
}

/** Zeitfenster der Geduld: volle Bonuszeit, danach linearer Abfall. Einheit: Sekunden Arbeitszeit. */
export function patienceTiming({ soaps = 1, additive = false, scale = 1 } = {}) {
  const n = Math.max(1, soaps | 0);
  const sc = Math.max(0.35, +scale || 1);
  const tFull = (210 + 90 * (n - 1) + (additive ? 30 : 0)) * sc; // 3,5 Min. für die erste Seife, skaliert (Eilig/Gemüt)
  const tEmpty = tFull + 240 * Math.max(0.7, Math.min(1.15, sc)); // weitere Zeit bis zum Boden; Auftrag scheitert nie
  return { tFull, tEmpty };
}

/**
 * Geduld 1…0 und der Stern-Modifikator.
 * +½ solange flink, 0 in der Mitte, höchstens −½ wenn es lange dauert.
 * Ein Auftrag scheitert nie an der Geduld.
 */
export function patienceFromTime(elapsed, timing) {
  const t = Math.max(0, +elapsed || 0);
  const { tFull, tEmpty } = timing;
  let frac = 1;
  if (t > tFull) frac = t >= tEmpty ? 0 : 1 - (t - tFull) / (tEmpty - tFull);
  const starMod = frac >= 0.8 ? 0.5 : frac >= 0.5 ? 0.25 : frac >= 0.25 ? 0 : -0.5;
  const label = starMod >= 0.5 ? 'flink' : starMod >= 0.25 ? 'zügig' : starMod === 0 ? 'in Ordnung' : 'etwas langsam';
  const cls = frac >= 0.7 ? 'high' : frac >= 0.35 ? 'mid' : 'low';
  const value = starMod > 0 ? `+${starMod === 0.5 ? '½' : '¼'} Stern` : starMod < 0 ? '−½ Stern' : '·';
  return { t, frac, starMod, label, value, cls, tFull, tEmpty };
}

/** Trinkgeld nur bei durchgängig Perfekt und noch guter Laune. */
export function tipCoins({ perfect = false, patience = 0, reward = 0 } = {}) {
  if (!perfect || patience < 0.7) return 0;
  return Math.round((6 + 0.15 * Math.max(0, reward)) * Math.min(1, patience));
}

/**
 * Endbewertung eines Auftrags: Mittel der Seifensterne + optionale Schleife (+½, freiwillig)
 * + Geduld (±½) + optionale Premium-Verpackung (+¼ oder +½). Immer zwischen 1 und 5.
 * `pay` ist der bisherige Lohn (Seifen+Karton+Deko). SS-27-Teile (Mischung, Schleife, Tempo) unverändert.
 */
export function finalRating({ soaps = [], bow = false, patience, pay = 0, pack = 0 } = {}) {
  const list = soaps.length ? soaps : [{ stars: 3, acc: 80, grade: 'Gut', addOk: true, shapeOk: true }];
  const mixAvg = list.reduce((a, f) => a + Math.max(0, Math.min(5, +f.stars || 0)), 0) / list.length;
  const bowBonus = bow ? 0.5 : 0;
  const patMod = patience ? patience.starMod : 0;
  const packBonus = pack > 0.4 ? 0.5 : pack > 0 ? 0.25 : 0;
  const avg = Math.max(1, Math.min(5, mixAvg + bowBonus + patMod + packBonus));
  const allPerfect = list.every((f) => (f.grade === 'Perfekt' || f.perfect) && f.addOk !== false && f.shapeOk !== false);
  const reward = list.reduce((a, f) => a + (f.price || 0), 0) || pay;
  const tip = tipCoins({ perfect: allPerfect, patience: patience ? patience.frac : 0, reward });
  const rows = list.map((f, j) => {
    const bits = [];
    if (f.grade) bits.push(f.grade);
    bits.push(`${Math.round(f.acc || 0)} % genau`);
    if (f.addOk === false) bits.push('Zusatz fehlt');
    if (f.shapeOk === false) bits.push('falsche Form');
    const nice = (f.grade === 'Perfekt' || (f.acc >= 90 && f.addOk !== false && f.shapeOk !== false));
    return {
      label: list.length > 1 ? `Seife ${j + 1}` : 'Mischung',
      value: bits.join(' · '),
      cls: nice ? 'good' : (f.acc || 0) < 75 ? 'bad' : '',
    };
  });
  if (patience) {
    rows.push({
      label: 'Tempo',
      value: `${patience.label} · ${patience.value}`,
      cls: patience.starMod > 0 ? 'good' : patience.starMod < 0 ? 'bad' : '',
    });
  }
  if (bow) rows.push({ label: 'Schleife', value: '+½ Stern', cls: 'good' });
  if (packBonus) rows.push({ label: 'Verpackung', value: packBonus >= 0.5 ? '+½ Stern' : '+¼ Stern', cls: 'good' });
  if (tip) rows.push({ label: 'Trinkgeld', value: `+${tip} 🪙`, cls: 'good' });
  return { avg, mixAvg, bowBonus, patMod, packBonus, tip, allPerfect, rows };
}
