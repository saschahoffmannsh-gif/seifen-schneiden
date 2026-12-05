// SS-36: Labor-Raum im Menü (eigene Kachel ab Stufe 5). Steuert die HTML-Leiste unten und die 3D-Szene (lab.js).
// Herstellen kostet Münzen (makeCost) und legt LAB_BATCH Proben in den Vorrat; beim Verpacken nimmt man
// eine Probe aus diesem Vorrat. Das Labor führt nie selbst in einen anderen Raum – zurück geht es ins Menü.
import { LUXURY_SOAPS, LUX_BY_KEY, labStock, labRoom, luxBuyable, LAB_BATCH, LAB_MAX } from './luxury.js';
import { luxuryThumb } from './luxuryLooks.js';
import { progressInfo } from './progress.js';
import { ICON, rich } from './icons.js';
import { sndCoins, sndGlass, sndWhoosh, sndPop, sndStar, sndBuzz, sndWood, haptic } from './audio.js';
import { isDebug } from './debug.js';
import { createLab } from './lab.js';

const $ = (id) => document.getElementById(id);
const SHORT = { diamant: 'Diamant', rosengold: 'Roségold' };
const shortName = (x) => SHORT[x.key] || x.name;

export function mountLabRoom({ getCoins, make, offerLux } = {}) {
  const view = $('lab-view'), dock = $('lab-dock'), coinsEl = $('lab-coins'), pop = $('lab-pop');
  let lab = null, selKey = null, shown = {}, open = false, popT = 0, timers = [];

  function level() { return progressInfo().level; }
  function stateOf(s) {
    const lvl = level();
    if (!s.unlocked) return luxBuyable(s, lvl) ? 'locked' : 'gated';
    return 'open';
  }
  function defaultKey() {
    if (selKey && LUX_BY_KEY[selKey]) return selKey;
    const open1 = LUXURY_SOAPS.filter((s) => s.unlocked);
    if (open1.length) return open1.slice().sort((a, b) => labStock(a) - labStock(b) || a.id - b.id)[0].key;
    const buy = LUXURY_SOAPS.find((s) => luxBuyable(s, level()));
    return (buy || LUXURY_SOAPS[0]).key;
  }
  const stockShown = (key) => (key in shown ? shown[key] : labStock(key));

  function render() {
    if (!dock) return;
    const s = LUX_BY_KEY[selKey];
    const st = stateOf(s), coins = getCoins ? getCoins() : 0, n = stockShown(s.key);
    const busy = !!(lab && lab.busy);
    if (coinsEl) coinsEl.innerHTML = `${ICON.coin}<b>${coins}</b>`;
    const chips = LUXURY_SOAPS.map((x) => {
      const xs = stateOf(x), xn = stockShown(x.key);
      const sub = xs === 'open' ? `<i class="ld-n${xn ? '' : ' zero'}">${xn}</i>` : xs === 'locked' ? `${ICON.lock}${x.cost}` : `Stufe ${x.minLevel}`;
      return `<button type="button" class="ld-chip ${xs}${x.key === selKey ? ' sel' : ''}" data-key="${x.key}" aria-label="${x.name}${xs === 'open' ? `, Vorrat ${xn}` : xs === 'gated' ? `, ab Stufe ${x.minLevel}` : ', verschlossen'}"${busy ? ' disabled' : ''}>`
        + `<img src="${luxuryThumb(x, 72, 116)}" alt=""><b>${rich(shortName(x))}</b><small>${sub}</small></button>`;
    }).join('');
    let info, btn;
    if (st === 'gated') {
      info = `<span class="ld-line">Ab Stufe ${s.minLevel} freischaltbar</span>`;
      btn = `<button class="btn ld-make" disabled><b>Ab Stufe ${s.minLevel}</b></button>`;
    } else if (st === 'locked') {
      info = `<span class="ld-line">Einmal freischalten, dann hier herstellen</span>`;
      btn = `<button class="btn sun ld-make" data-act="unlock">${ICON.lock}<b>Freischalten</b><span class="ld-cost">${ICON.coin}${s.cost}</span></button>`;
    } else {
      const full = !labRoom(s.key);
      const poor = coins < s.makeCost;
      info = `<span class="ld-line">1× = <b>${LAB_BATCH} Proben</b> zum Beilegen beim Verpacken</span>`;
      if (busy) btn = `<button class="btn go ld-make" disabled><b>Wird hergestellt …</b></button>`;
      else if (full) btn = `<button class="btn ld-make" disabled><b>Vorrat voll (${LAB_MAX})</b></button>`;
      else if (poor) btn = `<button class="btn ld-make poor" data-act="poor"><b>Herstellen</b><span class="ld-cost">${ICON.coin}${s.makeCost}</span></button>`;
      else btn = `<button class="btn go ld-make" data-act="make"><b>Herstellen</b><span class="ld-cost">${ICON.coin}${s.makeCost}</span></button>`;
    }
    dock.innerHTML = `<div class="ld-panel">`
      + `<div class="st-strip ticket ld-strip"><img class="ld-thumb" src="${luxuryThumb(s, 72, 116)}" alt=""><b class="st-name">${rich(s.name)}</b>`
      + (st === 'open' ? `<span class="ld-stock">Vorrat <b>${n}</b></span>` : `<span class="ld-stock lock">${st === 'gated' ? 'gesperrt' : 'verschlossen'}</span>`)
      + (st === 'open' ? `<div class="st-pay">${ICON.coin}<b>${s.makeCost}</b></div>` : '')
      + `</div>`
      + `<div class="ld-row" role="listbox" aria-label="Sorte wählen">${chips}</div>`
      + `<div class="ld-info">${info}</div>`
      + `</div>${btn}`;
    for (const b of dock.querySelectorAll('.ld-chip')) b.onclick = () => choose(b.dataset.key, true);
    const mb = dock.querySelector('.ld-make');
    if (mb) mb.onclick = () => act(mb.dataset.act);
    if (lab) {
      const states = {};
      for (const x of LUXURY_SOAPS) { const xs = stateOf(x); states[x.key] = { locked: xs !== 'open', gated: xs === 'gated' }; }
      lab.setJars(states);
      lab.select(selKey);
    }
  }

  function choose(key, user) {
    if (!LUX_BY_KEY[key] || (lab && lab.busy)) return;
    if (user) { if (key !== selKey) { sndWood(0, 0.5); haptic(6); } }
    selKey = key;
    render();
  }

  function popup(html, cls = '') {
    if (!pop) return;
    pop.className = `lab-pop on ${cls}`;
    pop.innerHTML = html;
    clearTimeout(popT); popT = setTimeout(() => { pop.className = 'lab-pop'; }, 2200);
  }

  function act(what) {
    const s = LUX_BY_KEY[selKey];
    if (!s || (lab && lab.busy)) return;
    if (what === 'unlock') { if (offerLux) offerLux(s); return; }
    if (what === 'poor') { sndBuzz(); haptic([12, 40, 16]); popup(`Nicht genug Münzen · ${s.makeCost} ${ICON.coin}`, 'warn'); return; }
    if (what !== 'make') return;
    const before = labStock(s.key);
    const r = make ? make(s) : { ok: false };
    if (!r || !r.ok) {
      sndBuzz();
      popup(r && r.why === 'full' ? 'Vorrat ist voll' : r && r.why === 'coins' ? 'Nicht genug Münzen' : 'Geht gerade nicht', 'warn');
      render();
      return;
    }
    // Vorrat schon gespeichert; angezeigt wird der neue Stand erst, wenn die Seife fertig ist
    shown[s.key] = before;
    sndCoins(false); haptic(14);
    timers.forEach(clearTimeout);
    timers = [
      setTimeout(() => sndGlass(), 800),
      setTimeout(() => sndWhoosh(0.6), 3000),
      setTimeout(() => sndPop(1.1), 4000),
      setTimeout(() => sndStar(2), 4300),
    ];
    const done = lab ? lab.make(s) : Promise.resolve(true);
    render();
    done.then(() => {
      delete shown[s.key];
      popup(`<b>+${LAB_BATCH} Proben</b> ${rich(s.name)} · Vorrat ${labStock(s.key)}`, 'good');
      haptic(20);
      render();
    });
  }

  function ensureLab() {
    if (lab) return lab;
    // WebGL-Kontext erst beim ersten Öffnen anlegen
    lab = createLab($('lab-canvas'), { onJarTap: (key) => choose(key, true) });
    if (isDebug()) window.__lab = lab;
    return lab;
  }

  function layout() {
    if (!lab || !open) return;
    const head = view.querySelector('.lab-head');
    const vb = view.getBoundingClientRect();
    const top = head ? head.getBoundingClientRect().bottom - vb.top + 6 : 90;
    const bot = dock ? vb.bottom - dock.getBoundingClientRect().top + 6 : 250;
    lab.layout(top, bot);
  }
  window.addEventListener('resize', () => { if (open) { layout(); } });

  const api = {
    open() {
      open = true;
      selKey = defaultKey();
      shown = {};
      ensureLab();
      render();
      lab.start();
      layout();
    },
    close() {
      open = false;
      timers.forEach(clearTimeout); timers = [];
      // laufende Herstellung sofort zu Ende bringen (Vorrat ist längst gutgeschrieben)
      if (lab && lab.busy) lab.step(0.05, 200);
      shown = {};
      if (lab) lab.stop();
      if (pop) pop.className = 'lab-pop';
    },
    refresh() { if (open) render(); },
    get isOpen() { return open; },
    select(key) { choose(key, false); },
    act,
    layout,
  };
  return api;
}
