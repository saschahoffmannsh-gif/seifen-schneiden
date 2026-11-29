// SS-31: Drei Tagesziele je lokalem Kalendertag, Reset um Mitternacht, persistent.
import { save } from './save.js';
import { grantXp, progressInfo } from './progress.js';
import { isDebug } from './debug.js';

const POOL = [
  { id: 'ship3', title: 'Verschicke 3 Bestellungen', ev: 'ship', need: 3, coins: 25, xp: 8 },
  { id: 'ship5', title: 'Verschicke 5 Bestellungen', ev: 'ship', need: 5, coins: 40, xp: 12, minDone: 4 },
  { id: 'perfect1', title: '1× Perfekt', ev: 'perfect', need: 1, coins: 20, xp: 10 },
  { id: 'perfect2', title: '2× Perfekt', ev: 'perfect', need: 2, coins: 35, xp: 14, minLevel: 3 },
  { id: 'stars5', title: 'Eine 5-Sterne-Bewertung', ev: 'stars5', need: 1, coins: 25, xp: 10 },
  { id: 'tin1', title: 'Benutze eine Metalldose', ev: 'tin', need: 1, coins: 30, xp: 10, minLevel: 4 },
  { id: 'premium1', title: 'Verpacke besonders', ev: 'premium', need: 1, coins: 25, xp: 8, minLevel: 4 },
  { id: 'bow1', title: 'Packe eine Schleife dazu', ev: 'bow', need: 1, coins: 15, xp: 6 },
  { id: 'rush1', title: 'Eine Eilbestellung rechtzeitig', ev: 'rushOk', need: 1, coins: 30, xp: 10, minLevel: 3 },
  { id: 'gift1', title: 'Eine Geschenkbox verschicken', ev: 'gift', need: 1, coins: 30, xp: 10, minLevel: 4 },
  { id: 'bulk1', title: 'Einen Großauftrag abschließen', ev: 'bulk', need: 1, coins: 35, xp: 12, minLevel: 10 },
  { id: 'coins80', title: 'Verdiene 80 Münzen heute', ev: 'coins', need: 80, coins: 20, xp: 8 },
];

function todayKey(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function rng(seed) {
  let a = seed | 0 || 1;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

function hashDay(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

function eligible(pool, { level = 1, done = 0 } = {}) {
  return pool.filter((g) => (g.minLevel || 1) <= level && (g.minDone || 0) <= done);
}

function pickThree(key, info) {
  const ok = eligible(POOL, info);
  const r = rng(hashDay(key) || 1);
  const bag = ok.slice().sort(() => r() - 0.5);
  // Immer mindestens ein „Verschicken“, wenn möglich
  const ship = bag.filter((g) => g.ev === 'ship');
  const rest = bag.filter((g) => g.ev !== 'ship');
  const out = [];
  if (ship.length) out.push(ship[0]);
  for (const g of rest) {
    if (out.length >= 3) break;
    if (!out.some((x) => x.id === g.id || x.ev === g.ev && g.ev !== 'perfect')) out.push(g);
  }
  for (const g of bag) {
    if (out.length >= 3) break;
    if (!out.includes(g)) out.push(g);
  }
  return out.slice(0, 3).map((g) => ({
    id: g.id, title: g.title, ev: g.ev, need: g.need,
    have: 0, coins: g.coins, xp: g.xp, done: false,
  }));
}

export function getDaily(now = new Date()) {
  const key = todayKey(now);
  let d = save.daily;
  if (!d || d.day !== key || !Array.isArray(d.goals) || d.goals.length !== 3) {
    const pr = progressInfo();
    d = { day: key, goals: pickThree(key, { level: pr.level, done: save.done }) };
    save.daily = d;
  }
  return d;
}

/**
 * Fortschritt zu Ereignissen. Gibt neu abgeschlossene Ziele zurück
 * (Belohnung wird hier gutgeschrieben).
 */
export function noteDaily(events = {}, now = new Date()) {
  const d = getDaily(now);
  const done = [];
  for (const g of d.goals) {
    if (g.done) continue;
    const add = +events[g.ev] || 0;
    if (add <= 0) continue;
    g.have = Math.min(g.need, (g.have || 0) + add);
    if (g.have >= g.need) {
      g.have = g.need;
      g.done = true;
      const coins = g.coins | 0;
      const xp = g.xp | 0;
      if (coins) { save.coins = (save.coins || 0) + coins; }
      const up = xp ? grantXp(xp) : null;
      done.push({
        id: g.id, title: g.title, coins, xp,
        leveled: !!(up && up.leveled), levelUp: up && up.leveled ? up : null,
      });
    }
  }
  if (done.length || Object.keys(events).length) save.daily = d;
  return done;
}

/** Ereignisse eines abgeschlossenen Auftrags in die Tagesziele schreiben. */
export function noteShipment({
  perfect = false, stars = 0, tin = false, premium = false, bow = false,
  kind = null, rushOk = false, earned = 0,
} = {}) {
  const ev = { ship: 1 };
  if (perfect) ev.perfect = 1;
  if (stars >= 4.97) ev.stars5 = 1;
  if (tin) ev.tin = 1;
  if (premium) ev.premium = 1;
  if (bow) ev.bow = 1;
  if (kind === 'gift') ev.gift = 1;
  if (kind === 'bulk') ev.bulk = 1;
  if (rushOk) ev.rushOk = 1;
  if (earned > 0) ev.coins = earned;
  return noteDaily(ev);
}

export function dailyProgress() {
  const d = getDaily();
  const n = d.goals.filter((g) => g.done).length;
  return { day: d.day, goals: d.goals, done: n, all: d.goals.length, allDone: n === d.goals.length };
}

export function debugSetDaily(goals, day) {
  if (!isDebug()) return null;
  const key = day || todayKey();
  const list = (goals || getDaily().goals).map((g) => ({
    id: g.id, title: g.title, ev: g.ev, need: g.need,
    have: g.have || 0, coins: g.coins || 20, xp: g.xp || 8, done: !!g.done,
  }));
  save.daily = { day: key, goals: list };
  return getDaily();
}

export { POOL as DAILY_POOL, todayKey };
