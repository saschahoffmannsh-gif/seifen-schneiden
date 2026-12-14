// SS-37: „Schaumkrone“ – Meta-Ebene des Ladens.
// Ladentage (eine Handvoll Kunden, dann Feierabend), Sterne als Währung fürs Herrichten,
// 12 Projekte in 3 Kapiteln; jedes Kapitel ändert das ganze Ladenbild.
import { save } from './save.js';

export const CHAPTERS = [
  { n: 1, title: 'Der verstaubte Laden', line: 'Omas Laden schläft noch unter einer Staubschicht.' },
  { n: 2, title: 'Frisch gestrichen', line: 'Hell, sauber und bereit für mehr.' },
  { n: 3, title: 'Omas Laden lebt', line: 'Die Rosengasse spricht wieder über die Schaumkrone.' },
  { n: 4, title: 'Die Schaumkrone erstrahlt', line: 'Der schönste Seifenladen der Stadt.' },
];

/** Projekte je Kapitel (Sterne). Alle eines Kapitels fertig -> nächstes Kapitel (neues Ladenbild). */
export const PROJECTS = [
  { id: 'staub', ch: 1, cost: 3, name: 'Staub wischen', icon: '🧽' },
  { id: 'spinnweben', ch: 1, cost: 4, name: 'Spinnweben entfernen', icon: '🕸️' },
  { id: 'fenster', ch: 1, cost: 5, name: 'Tür und Fenster putzen', icon: '🪟' },
  { id: 'regale', ch: 1, cost: 6, name: 'Regale reparieren', icon: '🔨' },
  { id: 'farbe', ch: 2, cost: 8, name: 'Regale lila streichen', icon: '🎨' },
  { id: 'tuer', ch: 2, cost: 10, name: 'Tür grün lackieren', icon: '🚪' },
  { id: 'laterne', ch: 2, cost: 12, name: 'Wandlaterne aufhängen', icon: '🏮' },
  { id: 'ware', ch: 2, cost: 14, name: 'Regale mit Seifen füllen', icon: '🧼' },
  { id: 'lichter', ch: 3, cost: 16, name: 'Lichterkette', icon: '✨' },
  { id: 'lavendel', ch: 3, cost: 18, name: 'Lavendeltöpfe', icon: '🪻' },
  { id: 'rosen', ch: 3, cost: 20, name: 'Rosenbogen über der Tür', icon: '🌹' },
  { id: 'krone', ch: 3, cost: 24, name: 'Kronleuchter', icon: '💡' },
];
/** Jedes fertige Projekt: +3 % Lohn auf jeden Auftrag. */
export const PROJECT_BONUS = 0.03;

function blank() { return { v: 1, day: 1, served: 0, stars: 0, earned: 0, dayCoins: 0, dayStars: 0, dayBest: 0, projects: [], seenCh: 1, zenDay: 0, master: 0 }; }

/** Laden-Stand laden; alte Spielstände (ohne Feld) bekommen Start-Sterne je nach Erfahrung. */
export function state() {
  let s = save.laden;
  if (!s) {
    s = blank();
    const done = save.done | 0;
    if (done > 0) s.stars = Math.min(12, done);   // Dankeschön für alte Spielstände – unter 18, damit Kapitel 1 selbst erlebt wird
    save.laden = s;
  }
  // defensiv: kaputte/fremde Werte reparieren
  for (const [k, v] of Object.entries(blank())) if (typeof s[k] !== typeof v || (typeof v === 'number' && !Number.isFinite(s[k]))) s[k] = Array.isArray(v) ? [] : v;
  if (!Array.isArray(s.projects)) s.projects = [];
  for (const k of ['day', 'stars', 'served', 'earned', 'master']) s[k] = Math.max(k === 'day' ? 1 : 0, Math.floor(s[k]));   // SS-38
  s.projects = s.projects.filter((id) => PROJECTS.some((p) => p.id === id));
  // SS-37: Phase-A-Migration gab bis zu 40 Startsterne – unberührte Läden auf 12 kürzen, damit Kapitel 1 selbst erlebt wird
  if (!s.m2) { if (!s.projects.length && !s.earned && s.stars > 12) s.stars = 12; s.m2 = 1; save.laden = s; }
  return s;
}
function flush() { save.laden = state(); }

export const customersPerDay = (day) => Math.min(5, 3 + Math.floor((Math.max(1, day) - 1) / 2));

export function dayInfo() {
  const s = state();
  const need = customersPerDay(s.day);
  return { day: s.day, served: s.served, need, over: s.served >= need, coins: s.dayCoins, stars: s.dayStars, best: s.dayBest };
}

/** Aktuelles Kapitel (1–4): erstes, dessen Projekte noch nicht alle fertig sind. */
export function chapter() {
  const s = state();
  for (const c of [1, 2, 3]) if (PROJECTS.some((p) => p.ch === c && !s.projects.includes(p.id))) return c;
  return 4;
}
export const stars = () => state().stars;
export const projectDone = (id) => state().projects.includes(id);
export const bonusPct = () => state().projects.length * PROJECT_BONUS;

/** Nach dem Verschicken: Sterne gutschreiben, Tag zählen. Gibt { gained, day } zurück. */
export function noteServed({ stars: st = 3, coins = 0, extra = 0 } = {}) {
  const s = state();
  const gained = Math.max(1, Math.min(5, Math.round(st || 3))) + Math.max(0, extra | 0);
  s.stars += gained; s.dayStars += gained; s.earned += gained;
  s.served += 1; s.dayCoins += Math.max(0, coins | 0);
  s.dayBest = Math.max(s.dayBest, st || 0);
  flush();
  return { gained, day: dayInfo() };
}

/** Feierabend vorbei: neuer Tag. */
export function nextDay() {
  const s = state();
  s.day += 1; s.served = 0; s.dayCoins = 0; s.dayStars = 0; s.dayBest = 0;
  flush();
  return dayInfo();
}

/** Projekt bezahlen. { ok, why?, chapterUp? } */
export function buyProject(id) {
  const s = state();
  const p = PROJECTS.find((x) => x.id === id);
  if (!p || s.projects.includes(id)) return { ok: false, why: 'done' };
  if (p.ch > chapter()) return { ok: false, why: 'later' };
  if (s.stars < p.cost) return { ok: false, why: 'stars' };
  const before = chapter();
  s.stars -= p.cost; s.projects.push(id);
  flush();
  const after = chapter();
  return { ok: true, chapterUp: after > before ? after : 0 };
}

/** Kapitel-Wechsel schon gezeigt? (für die kleine Feier beim ersten Betreten) */
export function seenChapter() { return state().seenCh; }
export function markChapterSeen(n) { const s = state(); s.seenCh = Math.max(s.seenCh, n); flush(); }

/** Test-Hook */
/** SS-37: Meisterladen – nach Kapitel 4 wiederkehrende Ladenfeste je Jahreszeit (Sterne -> Münzen + Fest-Toast). */
export const SEASONS = [
  { id: 'winter', name: 'Winterzauber', icon: '❄️', line: 'Tannenduft und Zimtseife – die Rosengasse kommt zum Glühwein vorbei.' },
  { id: 'fruehling', name: 'Frühlingsduft', icon: '🌷', line: 'Tulpen im Fenster, Flieder im Regal – alle wollen Frisches.' },
  { id: 'sommer', name: 'Sommerfest', icon: '☀️', line: 'Limonade vor der Tür und Zitronenseife für alle.' },
  { id: 'herbst', name: 'Herbstlicht', icon: '🍂', line: 'Laternen, Honig und Apfelseife – gemütlicher wird’s nicht.' },
];
export function masterInfo() {
  const s = state(), lvl = s.master | 0;
  return { level: lvl, next: SEASONS[lvl % SEASONS.length], cost: Math.min(60, 30 + lvl * 5), coins: 60 + Math.min(10, lvl) * 10 };
}
export function buyMaster() {
  const s = state(), m = masterInfo();
  if (chapter() < 4) return { ok: false, why: 'later' };
  if (s.stars < m.cost) return { ok: false, why: 'stars' };
  s.stars -= m.cost; s.master = (s.master | 0) + 1; flush();
  return { ok: true, season: m.next, coins: m.coins, level: s.master };
}

/** SS-37: Feierabend-Schnitzblock – kleine Belohnung, einmal je Ladentag. */
export function addStars(n) { const s = state(); s.stars += n; s.earned += n; s.dayStars += n; flush(); }
export function markZen() { const s = state(); s.zenDay = s.day; flush(); }
export function zenDone() { const s = state(); return s.zenDay === s.day; }

export function debugSet(patch) { Object.assign(state(), patch); flush(); return state(); }
