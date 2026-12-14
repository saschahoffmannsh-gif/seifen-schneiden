// Spielstand im Browser (localStorage): Münzen und freigeschaltete Päckchen/Deko.
const KEY = 'seifen-save-v1';

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};   // SS-38: nur echte Objekte
  } catch { return {}; }
}
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, d = 0, max = 1e9) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(0, Math.min(max, +v)) : d);
const data = Object.assign({ coins: 0, unlocked: [], stock: {} }, read());
// SS-38: Spielstand robust machen – kaputte, fehlende oder alte Felder bekommen sichere Werte.
data.coins = Math.floor(num(data.coins));
if (data.done != null) data.done = Math.floor(num(data.done, 0, 1e6));
if (data.sortXp != null) data.sortXp = Math.floor(num(data.sortXp, 0, 1e7));
if (data.tutorial != null && typeof data.tutorial !== 'boolean') delete data.tutorial;
if (data.rating != null) { const r = isObj(data.rating) ? data.rating : {}; const n = Math.floor(num(r.n, 0, 1e6)); data.rating = { n, sum: n ? Math.min(num(r.sum, n * 3), n * 5) : 0 }; }
if (data.friends != null) {
  if (!isObj(data.friends)) data.friends = {};
  for (const [k, f] of Object.entries(data.friends)) {
    if (!isObj(f)) { delete data.friends[k]; continue; }
    f.xp = num(f.xp); f.hearts = Math.floor(num(f.hearts, 0, 5)); f.orders = Math.floor(num(f.orders));
    if (!Array.isArray(f.gifts)) f.gifts = [];
    if (f.samples != null && !isObj(f.samples)) f.samples = {};
    if (f.sampleRich != null && !isObj(f.sampleRich)) f.sampleRich = {};
  }
}
if (data.daily != null && !(isObj(data.daily) && Array.isArray(data.daily.goals) && data.daily.goals.every(isObj))) data.daily = null;
if (data.labStock != null && !isObj(data.labStock)) data.labStock = {};
if (data.laden != null && !isObj(data.laden)) data.laden = null;
// Alte Spielstände: Lavendelzweige und lose Rosenblätter gibt es nicht mehr (nur noch echte Blüten).
// Wer sie gekauft hatte, bekommt die gleichwertige Blüte frei; unbekannte Einträge stören nicht.
const RENAMED = { 'deco:lavendel': 'deco:hortensien', 'deco:rosenblaetter': 'deco:kirschblueten' };
if (!Array.isArray(data.unlocked)) data.unlocked = [];
if (!data.stock || typeof data.stock !== 'object') data.stock = {};
data.unlocked = [...new Set(data.unlocked.filter((x) => typeof x === 'string').map((x) => RENAMED[x] || x))];

// Früher: Seifen-Vorrat im Schrank in Scheiben. Seit dem Puzzle-Prinzip sind die Schrankfächer immer voll;
// stock()/setStock() bleiben nur für alte Spielstände lesbar und werden vom Spiel nicht mehr benutzt.
export const STOCK_START = 20, STOCK_MAX = 30, BAR_SLICES = 10, BAR_PRICE = 6;

export const save = {
  get coins() { return data.coins; },
  /** Abgeschlossene Aufträge (für die Puzzle-Kurve: ab wann 2 und 3 Seifen kommen). */
  get done() { return data.done || 0; },
  set done(v) { data.done = v; this.flush(); },
  set coins(v) { data.coins = v; this.flush(); },
  isUnlocked(id) { return data.unlocked.includes(id); },
  unlock(id) { if (!data.unlocked.includes(id)) data.unlocked.push(id); this.flush(); },
  /** Erfahrung für Seifen-Stufen (SS-23). undefined = noch nicht migriert. */
  get sortXp() { return data.sortXp ?? 0; },
  set sortXp(v) { data.sortXp = Math.max(0, v | 0); this.flush(); },
  get sortsReady() { return typeof data.sortXp === 'number'; },
  /** Vorrat einer Sorte (Scheiben). */
  stock(id) { return data.stock[id] ?? STOCK_START; },
  setStock(id, n) { data.stock[id] = Math.max(0, Math.min(STOCK_MAX, n)); this.flush(); },
  /**
   * Shop-Bewertung (SS-13): je abgeschlossener Bestellung 1–5 Sterne, gespeichert als Summe + Anzahl.
   * rating = { avg (0 = noch keine), n }.
   */
  get rating() { const r = data.rating || { sum: 0, n: 0 }; return { avg: r.n ? r.sum / r.n : 0, n: r.n }; },
  addRating(stars) {
    const r = data.rating && typeof data.rating === 'object' ? data.rating : { sum: 0, n: 0 };
    r.sum += Math.max(1, Math.min(5, stars)); r.n += 1; data.rating = r; this.flush();
  },
  /**
   * SS-28: Tutorial erledigt. Fehlendes Feld: alte Stände mit fertigen Aufträgen
   * zählen als erledigt und überspringen die Führung automatisch.
   */
  get tutorialDone() {
    if (data.tutorial === true) return true;
    if (data.tutorial === false) return false;
    return (data.done || 0) > 0;
  },
  set tutorialDone(v) { data.tutorial = !!v; this.flush(); },
  /** SS-31: Freundschaft je Stammkunde { xp, hearts, orders, gifts }. */
  get friends() {
    if (!data.friends || typeof data.friends !== 'object') data.friends = {};
    return data.friends;
  },
  /** SS-31: Tagesziele { day: 'YYYY-MM-DD', goals: [...] }. */
  get daily() { return data.daily && typeof data.daily === 'object' ? data.daily : null; },
  set daily(v) { data.daily = v; this.flush(); },
  /**
   * SS-36: im Labor hergestellte Luxus-Proben je Sorte { key: Anzahl }.
   * Alte Spielstände haben das Feld nicht: dann einfach leerer Vorrat.
   */
  labStock(key) {
    const m = data.labStock;
    const n = m && typeof m === 'object' ? m[key] : 0;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  },
  setLabStock(key, n) {
    if (!data.labStock || typeof data.labStock !== 'object') data.labStock = {};
    data.labStock[key] = Math.max(0, Math.floor(+n || 0));
    this.flush();
  },
  /** SS-37: Laden „Schaumkrone“ (Ladentage, Sterne, Herrichten-Projekte). null = alter Stand, wird in shop.js migriert. */
  get laden() { return data.laden && typeof data.laden === 'object' ? data.laden : null; },
  set laden(v) { data.laden = v; this.flush(); },
  flush() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* privat-Modus: egal */ } },
};

/** Freigeschaltet-Status aus dem Spielstand auf eine Liste übertragen (Präfix trennt Päckchen/Deko). */
export function applyUnlocks(list, prefix) {
  for (const t of list) if (!t.unlocked && save.isUnlocked(prefix + t.id)) t.unlocked = true;
}
