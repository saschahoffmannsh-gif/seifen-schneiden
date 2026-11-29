// SS-23: Freischalten der Seifensorten über Stufen (Erfahrung) und Münzen.
// Start: die klassischen 12. Die 48 Extra-Sorten kommen je drei pro Stufe
// oder früher im Seifenregal für Münzen.
import { save } from './save.js';
import { SOAP_LIST, SHELF_SOAP_LIST, SHELF_SOAP_BY_KEY } from './soaps.js';

/** Klassische Startsorten (immer frei, inkl. Lernauftrag Vanille/Erdbeere). */
export const START_SORT_KEYS = SOAP_LIST.map((s) => s.key);
const START = new Set(START_SORT_KEYS);

/**
 * Extra-Sorten je Stufe (ab Stufe 2). Reihenfolge: vertraute Früchte und
 * milde Grundlagen zuerst, seltene Würz- und Spezialsorten zum Schluss.
 */
export const UNLOCK_WAVES = {
  2:  ['ziegenmilch', 'pfirsich', 'himbeere'],
  3:  ['kirsche', 'mango', 'blaubeere'],
  4:  ['apfel', 'birne', 'wassermelone'],
  5:  ['ananas', 'kiwi', 'traube'],
  6:  ['sheabutter', 'hafer', 'mandel'],
  7:  ['olive', 'jasmin', 'meersalz'],
  8:  ['eukalyptus', 'aloe', 'teebaum'],
  9:  ['lemongras', 'bergamotte', 'granatapfel'],
  10: ['zimt', 'ingwer', 'kurkuma'],
  11: ['rosmarin', 'salbei', 'basilikum'],
  12: ['thymian', 'kardamom', 'sandelholz'],
  13: ['kaffee', 'karamell', 'schokolade'],
  14: ['kirschbluete', 'veilchen', 'ringelblume'],
  15: ['sonnenblume', 'hibiskus', 'mohn'],
  16: ['walnuss', 'gurke', 'patchouli'],
  17: ['sternanis', 'rooibos', 'holunder'],
};

export const MAX_LEVEL = 17;

const KEY_LEVEL = new Map();
for (const k of START_SORT_KEYS) KEY_LEVEL.set(k, 1);
for (const [lvl, keys] of Object.entries(UNLOCK_WAVES)) {
  const L = +lvl;
  for (const k of keys) KEY_LEVEL.set(k, L);
}

/** Erfahrung, die man braucht, um Stufe `level` zu erreichen (kumulativ). */
export function xpToReach(level) {
  if (level <= 1) return 0;
  let x = 0;
  for (let n = 2; n <= level; n++) x += 30 + 12 * (n - 2);
  return x;
}

export function levelFromXp(xp) {
  const v = Math.max(0, xp | 0);
  let L = 1;
  while (L < MAX_LEVEL && v >= xpToReach(L + 1)) L++;
  return L;
}

/** Erfahrung für einen abgeschlossenen Auftrag: Basis + Sterne + extra Seifen. */
export function xpForOrder({ stars = 3, soaps = 1 } = {}) {
  const st = Math.max(1, Math.min(5, +stars || 3));
  const n = Math.max(1, soaps | 0);
  return 10 + Math.round(8 * st) + 5 * (n - 1);
}

/** Preis, um eine Sorte vor ihrer Stufe zu kaufen. Startsorten: 0. */
export function sortPrice(key) {
  const L = KEY_LEVEL.get(key) || 2;
  if (L <= 1) return 0;
  return 30 + 12 * (L - 2);
}

/** Stufe, ab der die Sorte kostenlos freigeschaltet wird. */
export function sortLevel(key) {
  return KEY_LEVEL.get(key) || 1;
}

export function isSortUnlocked(key) {
  if (START.has(key)) return true;
  return save.isUnlocked('sort:' + key);
}

export function getAvailableSorts() {
  return SHELF_SOAP_LIST.filter((s) => isSortUnlocked(s.key));
}

export function unlockedSorts() {
  return getAvailableSorts();
}

export function unlockedCount() {
  return SHELF_SOAP_LIST.reduce((n, s) => n + (isSortUnlocked(s.key) ? 1 : 0), 0);
}

function unlockKeys(keys) {
  const newly = [];
  for (const key of keys) {
    if (START.has(key) || isSortUnlocked(key)) continue;
    save.unlock('sort:' + key);
    const soap = SHELF_SOAP_BY_KEY[key];
    if (soap) newly.push(soap);
  }
  return newly;
}

/** Alle Sorten, die bis einschließlich Stufe `level` automatisch frei sind. */
export function keysForLevel(level) {
  const keys = [...START_SORT_KEYS];
  for (let L = 2; L <= level; L++) {
    const w = UNLOCK_WAVES[L];
    if (w) keys.push(...w);
  }
  return keys;
}

function applyLevelUnlocks(fromLevel, toLevel) {
  const keys = [];
  for (let L = fromLevel + 1; L <= toLevel; L++) {
    const w = UNLOCK_WAVES[L];
    if (w) keys.push(...w);
  }
  return unlockKeys(keys);
}

export function progressInfo() {
  const xp = save.sortXp;
  const level = levelFromXp(xp);
  const at = xpToReach(level);
  const next = level >= MAX_LEVEL ? at : xpToReach(level + 1);
  const need = Math.max(0, next - at);
  const into = Math.max(0, xp - at);
  return {
    xp, level, max: MAX_LEVEL, into, need,
    nextAt: next, maxed: level >= MAX_LEVEL,
    unlocked: unlockedCount(), total: SHELF_SOAP_LIST.length,
  };
}

/**
 * Erfahrung gutschreiben und neu erreichte Stufen-Sorten freischalten.
 * Bereits gekaufte Sorten erscheinen nicht noch einmal in `newSorts`.
 */
export function grantXp(amount) {
  const add = Math.max(0, Math.round(+amount || 0));
  const fromXp = save.sortXp;
  const from = levelFromXp(fromXp);
  const xp = fromXp + add;
  save.sortXp = xp;
  const to = levelFromXp(xp);
  const newSorts = applyLevelUnlocks(from, to);
  return {
    from, to, leveled: to > from, xp, gained: add,
    need: progressInfo().need, into: progressInfo().into,
    newSorts,
  };
}

export function grantOrderXp({ stars = 3, soaps = 1 } = {}) {
  return grantXp(xpForOrder({ stars, soaps }));
}

/** XP setzen (Tests) und fehlende Stufen-Sorten nachziehen. Käufe bleiben. */
export function setXp(value) {
  const xp = Math.max(0, Math.round(+value || 0));
  const from = 1;
  save.sortXp = xp;
  const to = levelFromXp(xp);
  applyLevelUnlocks(from - 1, to); // from 0 so level-1 start is skipped, 2..to applied
  // Start is implicit; apply from level 2.
  return progressInfo();
}

export function sortUnlockInfo(soapOrKey) {
  const key = typeof soapOrKey === 'string' ? soapOrKey : soapOrKey.key;
  const soap = typeof soapOrKey === 'string' ? SHELF_SOAP_BY_KEY[key] : soapOrKey;
  return {
    key,
    soap,
    unlocked: isSortUnlocked(key),
    level: sortLevel(key),
    price: sortPrice(key),
  };
}

/**
 * Alte Spielstände: Erfahrung aus abgeschlossenen Aufträgen ableiten und
 * die dazu passenden Stufen-Sorten nachträglich freischalten, damit
 * bestehende Tester nicht plötzlich weniger Sorten haben.
 */
export function migrateProgress() {
  if (save.sortsReady) return progressInfo();
  const done = save.done || 0;
  let xp = 0;
  if (done > 0) {
    const avg = save.rating.n ? save.rating.avg : 3.5;
    xp = Math.round(done * xpForOrder({ stars: avg, soaps: 1 }));
  }
  save.sortXp = xp;
  applyLevelUnlocks(1, levelFromXp(xp));
  return progressInfo();
}

migrateProgress();
