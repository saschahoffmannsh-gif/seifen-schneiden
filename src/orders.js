// Bestellungen: Kundschaft, eine individuelle Mischung in Prozent (Schritte von 10 % = eine Scheibe),
// manchmal ein gewünschter Zusatz, und die Belohnung.
// Ein Auftrag hat eine oder mehrere Seifen: order.items = [{ mix, additive, shape, reward, qty }].
// Die Seifen werden nacheinander gemacht; order.cur ist die aktuelle, und mix/soaps/additive/shape/reward
// spiegeln sie (setItem). Puzzle: Ein Stück aus dem Schrank = 10 Scheiben = 100 % einer Seife.
// barsNeeded(order) = Stücke je Sorte, wenn man die Scheiben über alle Seifen addiert (ceil(Summe/10)).
// Seifenkörbe (mehrere Seifen in einer Verpackung) kommen später und setzen auf items/qty auf.
import { SOAPS, SHELF_SOAP_BY_KEY } from './soaps.js';
import { getAvailableSorts } from './progress.js';
import { ADDITIVES } from './additives.js';
import { SOAP_SHAPES, DEFAULT_SHAPE } from './shapes.js';
import { PCT_PER_SLICE } from './config.js';
import { BAR_SLICES } from './save.js';
import { CUSTOMER_NAMES, getCustomer, prefHints, keysInFamily, bulkSoapCount } from './customers.js';
import { rollLuxuryAnteil, applyLuxuryAnteil, luxPay, unlockedLuxury, LUX_BY_KEY } from './luxury.js';

// SS-37: Frieda leiht Oma Lina (Führung) ihr Gesicht – sie kommt nicht mehr als Kundin
const CUSTOMERS = CUSTOMER_NAMES.filter((n) => n !== 'Frieda');
let nextId = 1;

/** n Teile (je mindestens 1) die zusammen 10 ergeben, zufällig. */
function parts(n) {
  for (;;) {
    const cuts = [];
    while (cuts.length < n - 1) { const c = 1 + ((Math.random() * 9) | 0); if (!cuts.includes(c)) cuts.push(c); }
    cuts.sort((a, b) => a - b);
    const p = []; let last = 0;
    for (const c of cuts) { p.push(c - last); last = c; }
    p.push(10 - last);
    if (p.every((x) => x >= 1) && !(n === 2 && p[0] === 5 && Math.random() < 0.5)) return p;
  }
}

/**
 * Wie viele Seifen ein neuer Auftrag hat (Puzzle-Kurve nach abgeschlossenen Aufträgen `done`):
 *   Auftrag 1 (Lernauftrag): 1 Seife.
 * Kurve nach Spielerstufe (SS-32): lange meist 1 Seife, 2 allmählich, 3 selten ab der Mitte,
 * 4 nur als Großauftrag und erst spät (siehe bulkSoapCount).
 *   Stufe 1: nur 1 Seife (Lernauftrag und die ersten Zettel).
 *   Stufe 2: 15 % zwei, sonst eine.
 *   Stufe 3–4: 30 % zwei, sonst eine.
 *   Stufe 5–6: 45 % zwei, sonst eine (noch keine 3).
 *   Stufe 7–8: 12 % drei, 46 % zwei, 42 % eine.
 *   Stufe 9–11: 20 % drei, 50 % zwei, 30 % eine.
 *   Stufe 12–13: 30 % drei, 45 % zwei, 25 % eine.
 *   Stufe 14–17: 38 % drei, 40 % zwei, 22 % eine.
 * Ab Stufe 5 hängt, falls nötig, mindestens ein Zwei-Seifen-Zettel am Brett (nie eine 3 erzwungen).
 */
export function soapCountFor(level, done = 0, r = Math.random()) {
  if (done < 1) return 1;
  const L = Math.max(1, level | 0);
  if (L <= 1) return 1;
  if (L === 2) return r < 0.15 ? 2 : 1;
  if (L <= 4) return r < 0.30 ? 2 : 1;
  if (L <= 6) return r < 0.45 ? 2 : 1;
  if (L <= 8) return r < 0.12 ? 3 : r < 0.58 ? 2 : 1;
  if (L <= 11) return r < 0.20 ? 3 : r < 0.70 ? 2 : 1;
  if (L <= 13) return r < 0.30 ? 3 : r < 0.75 ? 2 : 1;
  return r < 0.38 ? 3 : r < 0.78 ? 2 : 1;
}

const shuffled = (a) => a.slice().sort(() => Math.random() - 0.5);
const pick = (a) => a[(Math.random() * a.length) | 0];

/** Lose Familien, damit Rezepte eher zusammenpassen (Frucht, Blüte, Kraut, Würze, Creme/Holz). */
const FAMILY = {
  fruit: ['erdbeere','kirsche','mango','pfirsich','himbeere','blaubeere','apfel','birne','ananas','kiwi','wassermelone','traube','granatapfel','orange','zitrone','bergamotte'],
  floral: ['lavendel','rose','kamille','jasmin','kirschbluete','veilchen','ringelblume','sonnenblume','hibiskus','holunder','mohn'],
  herb: ['minze','eukalyptus','teebaum','aloe','lemongras','rosmarin','salbei','thymian','basilikum','gurke','matcha'],
  spice: ['zimt','ingwer','kurkuma','kardamom','sternanis','patchouli','kaffee','rooibos'],
  cream: ['vanille','kokos','honig','ziegenmilch','olive','sandelholz','hafer','sheabutter','mandel','walnuss','schokolade','karamell','meersalz','aktivkohle'],
};
const FAMILY_OF = {};
for (const [fam, keys] of Object.entries(FAMILY)) for (const k of keys) FAMILY_OF[k] = fam;
const familyOf = (s) => (s && FAMILY_OF[s.key]) || 'cream';

/** k Sorten aus dem Vorrat, bevorzugt aus derselben (oder der Wunsch-) Familie. */
function pickKinds(pool, k, favFam = null) {
  const list = pool.filter(Boolean);
  if (list.length <= k) return shuffled(list);
  const favKeys = favFam ? new Set(keysInFamily(favFam)) : null;
  const fav = favKeys ? list.filter((s) => favKeys.has(s.key)) : [];
  const start = fav.length && Math.random() < 0.82 ? pick(fav) : pick(list);
  const fam = familyOf(start);
  const same = shuffled(list.filter((s) => s !== start && familyOf(s) === fam));
  const rest = shuffled(list.filter((s) => s !== start && familyOf(s) !== fam));
  return [start, ...same, ...rest].slice(0, k);
}

/** Eine Seife (item): Mischung aus kinds mit zufälligen 10er-Anteilen, ggf. ein Pflichtanteil für die erste Sorte. */
function makeMix(kinds, firstPct = 0) {
  if (firstPct) {
    const rest = kinds.length > 1 ? parts(kinds.length - 1).map((x) => x * (10 - firstPct / 10) / 10) : [];
    // Rest auf ganze 10er verteilen (mindestens 10 % je Sorte)
    let left = 100 - firstPct; const out = [{ soap: kinds[0], pct: firstPct }];
    for (let k = 1; k < kinds.length; k++) {
      const v = k === kinds.length - 1 ? left : Math.max(10, Math.min(left - 10 * (kinds.length - 1 - k), Math.round(rest[k - 1]) * 10 || 10));
      out.push({ soap: kinds[k], pct: v }); left -= v;
    }
    return out.sort((a, b) => b.pct - a.pct);
  }
  const p = parts(kinds.length);
  return kinds.map((soap, k) => ({ soap, pct: p[k] * 10 })).sort((a, b) => b.pct - a.pct);
}

/**
 * Neue Bestellung. first = allererste (Vanille 60 % · Erdbeere 40 %). avoid = Namen, die schon am Brett hängen.
 * done = abgeschlossene Aufträge (Kurve, siehe soapCountFor); soapCount erzwingt eine Anzahl Seifen.
 * Mehrere Seifen: alle teilen sich eine Sorte (das Rätsel: Anteile über die Seifen addieren),
 * höchstens 4 Sorten insgesamt (so viele Plätze hat das Regal).
 */
export function makeOrder({ first = false, avoid = [], avoidRecipes = [], done = 0, soapCount = 0, sorts, keys, mix, kind = null, customer: forced, level = 1, lux = null, luxPct = 0 } = {}) {
  let customer = forced && CUSTOMERS.includes(forced) ? forced : (first && !forced ? 'Anna' : null);
  if (!customer) {
    do { customer = CUSTOMERS[(Math.random() * CUSTOMERS.length) | 0]; } while (avoid.includes(customer) && avoid.length < CUSTOMERS.length);
  }
  const cust = getCustomer(customer);
  const favFam = (!first && cust) ? cust.family : null;
  const poolSrc = (sorts && sorts.length) ? sorts
    : (keys && keys.length) ? keys.map((k) => SHELF_SOAP_BY_KEY[k]).filter(Boolean)
    : getAvailableSorts();
  let n = first && !mix && !keys && !sorts ? 1 : soapCount || (mix ? 1 : soapCountFor(level, done));
  if (kind === 'bulk' && !first) n = soapCount || bulkSoapCount(level);
  if (first) kind = null;
  let mixes;
  if (mix && mix.length) {
    mixes = [mix.map((m) => ({ soap: m.soap || SHELF_SOAP_BY_KEY[m.key], pct: m.pct })).filter((m) => m.soap)];
  } else if (first && !keys && !sorts && !mix) {
    mixes = [[{ soap: SOAPS.vanille, pct: 60 }, { soap: SOAPS.erdbeere, pct: 40 }]];
  } else if (n === 1) {
    const k = keys && keys.length ? Math.min(3, Math.max(1, poolSrc.length)) : (Math.random() < 0.35 ? 3 : 2);
    for (let tries = 0; tries < 20; tries++) {   // keine zwei gleichen Rezepte gleichzeitig am Brett
      const kinds = (keys && keys.length) ? poolSrc.slice(0, k) : pickKinds(poolSrc, Math.min(k, poolSrc.length), favFam);
      mixes = [makeMix(kinds)];
      if (!avoidRecipes.includes(mixes[0].map((m) => m.soap.id + ':' + m.pct).join('+'))) break;
    }
  } else {
    // gemeinsame Sorte + je Seife 1 (bei 2 Seifen manchmal 2) weitere Sorten, insgesamt höchstens 4
    const pool = (keys && keys.length) ? shuffled(poolSrc) : pickKinds(poolSrc, poolSrc.length, favFam);
    const shared = pool[0], others = pool.slice(1);
    const extra = n === 2 && Math.random() < 0.35 ? 2 : 1;
    // Anteile der gemeinsamen Sorte: in gut der Hälfte der Aufträge zusammen über 100 % (dann 2 Stücke nötig)
    const over = Math.random() < 0.6;
    mixes = [];
    let used = 1, sum = 0;
    for (let k = 0; k < n; k++) {
      const kinds = [shared];
      for (let e = 0; e < extra; e++) {
        // neue Sorte, solange Platz ist, sonst eine schon benutzte wiederverwenden
        const fresh = others.filter((x) => !kinds.includes(x) && !mixes.some((m) => m.some((q) => q.soap === x)));
        const prev = [...new Set(mixes.flat().map((q) => q.soap))].filter((x) => x !== shared && !kinds.includes(x));
        kinds.push(used < 4 && fresh.length ? (used++, fresh[0]) : pick(prev.length ? prev : fresh));
      }
      const lo = over ? 50 : 20, hi = over ? 80 : 50;
      let sp = (lo + Math.floor(Math.random() * ((hi - lo) / 10 + 1)) * 10);
      if (k === n - 1 && !over) sp = Math.min(sp, Math.max(10, 100 - sum));   // knapp unter/auf 100 % bleiben
      if (k === n - 1 && over && sum + sp <= 100) sp = Math.min(90 - (kinds.length - 2) * 10, 110 - sum);
      sp = Math.max(10, Math.min(100 - (kinds.length - 1) * 10, sp));
      sum += sp;
      mixes.push(makeMix(kinds, sp));
    }
  }
  const items = mixes.map((mix, k) => {
    // manchmal ein Wunsch-Zusatz (nur freigeschaltete, damit es immer machbar ist); bei mehreren Seifen höchstens bei einer
    let additive = null;
    if (!first && (k === 0 || n === 1) && Math.random() < (n > 1 ? 0.25 : 0.4)) {
      const ok = ADDITIVES.filter((a) => a.unlocked);
      if (ok.length) additive = pick(ok);
    }
    // Seifenform: nur freigeschaltete; Klassisch bleibt häufig, besondere Formen bringen mehr
    let shape = DEFAULT_SHAPE;
    const special = SOAP_SHAPES.filter((s) => s.unlocked && s !== DEFAULT_SHAPE);
    if (!first && special.length && Math.random() < 0.6) shape = pick(special);
    const reward = 36 + mix.length * 4 + (additive ? 8 : 0) + shape.bonus + ((Math.random() * 4) | 0) * 2;
    return { mix, additive, shape, reward, qty: 1 };
  });
  // SS-33: optionaler Luxus-Anteil (nur nach Proben an genau diesen Kunden, oder im Test erzwungen)
  if (!first) {
    const forcedLux = typeof lux === 'string' ? LUX_BY_KEY[lux] : (lux && lux.key ? lux : null);
    const hit = forcedLux
      ? { lux: forcedLux, pct: luxPct >= 20 ? 20 : 10, pay: luxPay(forcedLux, luxPct >= 20 ? 20 : 10) }
      : rollLuxuryAnteil(customer, { unlocked: unlockedLuxury() });
    if (hit && items[0]) {
      const it = items[0];
      it.mix = applyLuxuryAnteil(it.mix, hit.lux, hit.pct);
      it.lux = { soap: hit.lux, pct: hit.pct, pay: hit.pay, badge: hit.lux.badge };
      it.reward += hit.pay;
    }
  }
  if (kind === 'gift') {

    for (const it of items) it.reward = Math.round(it.reward * 1.25) + 10;
  } else if (kind === 'bulk') {
    for (const it of items) it.reward = Math.round(it.reward * 1.12) + 6;
  } else if (kind === 'rush') {
    for (const it of items) it.reward = Math.round(it.reward * 1.08) + 4;
  }
  const order = {
    id: nextId++, customer, items, kind: kind || null,
    hints: first ? [] : prefHints(cust),
    cur: 0, total: items.reduce((a, it) => a + it.reward, 0),
  };
  return setItem(order, 0);
}

/** Aktuelle Seife k eines Auftrags: mix/soaps/additive/shape/reward spiegeln items[k] (der Rest des Spiels liest diese Felder). */
export function setItem(order, k) {
  const it = order.items[k];
  order.cur = k;
  order.mix = it.mix; order.soaps = it.mix.map((m) => m.soap);
  order.additive = it.additive; order.shape = it.shape; order.reward = it.reward;
  order.lux = it.lux || null;
  return order;
}

/** Scheiben je Sorte, die ab Seife `from` (inklusive) noch gebraucht werden: Map soapId -> Scheiben. */
export function slicesNeeded(order, from = 0) {
  const need = new Map();
  for (let k = from; k < order.items.length; k++) {
    const it = order.items[k];
    for (const m of it.mix) need.set(m.soap.id, (need.get(m.soap.id) || 0) + m.pct / PCT_PER_SLICE * (it.qty || 1));
  }
  return need;
}

/** Text wie "Vanille 60 % · Erdbeere 40 %". */
export const mixText = (mix) => mix.map((m) => `${m.soap.name} ${m.pct} %`).join(' · ');

/**
 * Bedarf an Seifenstücken je Sorte: Map soapId -> Stückzahl = aufgerundet (Scheiben über alle Seifen / 10).
 * Beispiel: Seife 1 mit 70 % Vanille + Seife 2 mit 40 % Vanille = 11 Scheiben -> 2 Stücke.
 * (Reste eines angeschnittenen Stücks bleiben innerhalb des Auftrags nutzbar.)
 */
export function barsNeeded(order) {
  const need = new Map();
  if (!order) return need;
  for (const [id, sl] of slicesNeeded(order)) need.set(id, Math.ceil(sl / BAR_SLICES - 1e-9));
  return need;
}

/** Alle Sorten eines Auftrags (über alle Seifen), in der Reihenfolge ihres ersten Auftretens. */
export function orderSorts(order) {
  const out = [];
  for (const it of order.items || [order]) for (const m of it.mix) if (!out.includes(m.soap)) out.push(m.soap);
  return out;
}
