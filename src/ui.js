// DOM-Oberfläche: Bestellung (unter der Schale), Münzen, Knöpfe, schwebende Texte, FPS.

import { soapCss } from './cabinet.js';
import { soapThumb } from './soapLooks.js';
import { sndCoins, sndPop, sndStack, sndStar, sndFanfare, sndUnlock, haptic } from './audio.js';
import { fx } from './fx.js';
import { shapeIconURL } from './shapes.js';
import { ICON, rich, buttonLabel } from './icons.js';
import { avatarStyle } from './avatars.js';

// SS-15 Geschenktheke: bunte Kachel-Symbole (gefüllt, wie in der Vorlage)
const TILE_ICON = {
  box: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 17l18-8 18 8v19l-18 8-18-8z" fill="#d9a066" stroke="#5b3a1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M6 17l18 8 18-8M24 25v19" fill="none" stroke="#5b3a1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M15 13l18 8v6" fill="none" stroke="#f3dcb8" stroke-width="3"/></svg>',
  bow: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 22c-6-9-17-10-17-3s9 8 17 3zm0 0c6-9 17-10 17-3s-9 8-17 3z" fill="#f27fb2" stroke="#7a2a55" stroke-width="2.4" stroke-linejoin="round"/><path d="M22 24l-7 15 5-2 3 4 1-15m2-2l7 15-5-2-3 4-1-15" fill="#f59cc6" stroke="#7a2a55" stroke-width="2.2" stroke-linejoin="round"/><circle cx="24" cy="22" r="4" fill="#f27fb2" stroke="#7a2a55" stroke-width="2.2"/></svg>',
  sticker: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5L24 33.7l-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z" fill="#ffd43b" stroke="#8a5a00" stroke-width="2.4" stroke-linejoin="round"/><path d="M18 18l3-1" stroke="#fff6c8" stroke-width="2.6" stroke-linecap="round"/></svg>',
};
const TILES = [['box', 'Schachtel'], ['bow', 'Schleife'], ['sticker', 'Sticker']];

const $ = (id) => document.getElementById(id);


/** Kleine Herz-Leiste (Kundenlaune). Wird auf dem Küchenzettel, der Theke und der Bestellkarte genutzt. */
export function moodHtml(info) {
  if (!info) return '';
  const p = Math.max(0, Math.min(100, Math.round((info.frac || 0) * 100)));
  return `<span class="mood ${info.cls || ''}" title="Laune ${p} %" aria-label="Kundenlaune ${p} Prozent"><i class="mood-h" style="--p:${p}%"></i><b class="mood-bar"><i style="width:${p}%"></i></b></span>`;
}

function paintMood(node, info) {
  if (!node || !info) return;
  const p = Math.max(0, Math.min(100, Math.round((info.frac || 0) * 100)));
  node.className = 'mood ' + (info.cls || '');
  node.title = `Laune ${p} %`;
  node.setAttribute('aria-label', `Kundenlaune ${p} Prozent`);
  const h = node.querySelector('.mood-h');
  if (h) h.style.setProperty('--p', p + '%');
  const b = node.querySelector('.mood-bar > i');
  if (b) b.style.width = p + '%';
}

export function createUI() {
  const el = {
    orderText: $('order-text'), orderMood: $('order-mood'), orderProgress: $('order-progress'), coins: $('coin-count'),
    coinPill: $('coins'), hint: $('hint'),
    cutBox: $('cut-progress'), cutLabel: $('cut-label'), cutBar: $('cut-bar'), actions: $('actions'), popups: $('popups'), fps: $('fps'),
  };

  let covered = false, coverTimer = 0;   // Vollbild-Schrank verdeckt die Szene -> nicht rendern
  const WORDS = ['Wunderbar', 'Herrlich', 'Sehr fein', 'Wie Butter', 'Schön gleichmäßig', 'Perfekt', 'So entspannend'];

  // Hinweis-Zeile folgt dem Zettel auch bei Höhenänderungen durch reine CSS-Zustände
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      const o = $('order');
      document.documentElement.style.setProperty('--order-h', o.classList.contains('hidden') ? '50px' : `${o.offsetHeight}px`);
    }).observe($('order'));
  }
  return {
    setOrder(order) {
      $('order').classList.toggle('hidden', !order);
      this._mixKey = '';
      if (!order) { this.layoutOrder(); return; }
      const n = order.items ? order.items.length : 1;
      el.orderText.innerHTML = `<span class="avatar">${rich(order.customer[0])}</span><b>${rich(order.customer)}</b> wünscht sich`
        + (n > 1 ? ` <span class="seq">Seife ${order.cur + 1}<small>/${n}</small></span>` : '');
      this.setMix(order, null, 0, []);
    },
    /**
     * Mischungs-Anzeige im Bestell-Zettel: je Sorte ein Balken (jetzt in der Form) mit Ziel-Strich,
     * darunter die Füllung der Form (100 % = voll). pcts: { soapId: Prozent } oder null.
     * Schreibt ins DOM nur, wenn sich die gerundeten Werte ändern.
     */
    setMix(order, pcts, fill, adds, stockOf, takenOf, opts = {}) {
      if (!order) return;
      const soft = opts.soft != null ? opts.soft : 12, tight = opts.tight != null ? opts.tight : 6;
      const key = order.id + '|' + order.mix.map((m) => Math.round(pcts ? pcts[m.soap.id] || 0 : 0) + (stockOf ? '/' + stockOf(m.soap.id) : '')).join(',') + '|' + Math.round(fill) + '|' + adds.map((a) => a.id).join(',') + '|' + (takenOf ? order.mix.map((m) => takenOf(m.soap.id)).join(',') : '') + '|' + (opts.perfect ? 'P' : '') + '|' + Math.round(soft * 10);
      if (key === this._mixKey) return;
      this._mixKey = key;
      const row = (label, col, val, target, scale, cls = '') => {
        const w = Math.min(100, val / scale * 100), t = target / scale * 100;
        const d = Math.abs(val - target);
        const near = d <= tight ? ' ok perfect' : d <= soft ? ' ok' : val > target + soft ? ' over' : '';
        return `<div class="mx${cls}${near}"><span class="mx-n"><i class="sw" style="background:${col}"></i>${label}</span><span class="mx-bar"><i style="width:${w}%;background:${col}"></i><b style="left:${t}%"></b></span>`
          + `<span class="mx-v">${Math.round(val)}<small>/${target} %</small></span></div>`;
      };
      // mehr als ein Stück aus dem Schrank geholt: '×2' hinter dem Namen
      const tk = (m) => { const n = takenOf ? takenOf(m.soap.id) : 0; return n > 1 ? ` <em class="mx-x">×${n}</em>` : ''; };
      let h = order.mix.map((m) => row(rich(m.soap.name) + tk(m), soapCss(m.soap), pcts ? pcts[m.soap.id] || 0 : 0, m.pct, 100)).join('');
      h += row('Füllung', '#c9a27a', fill, 100, 125, ' total');
      if (adds.length || order.additive) {
        const need = order.additive;
        h += `<div class="mx-add">${ICON.drop}${need ? rich((adds.includes(need) ? '✔ ' : '') + need.name + (adds.includes(need) ? '' : ' gewünscht')) : ''}${rich(adds.filter((a) => a !== need).map((a) => (need ? ' · ' : '') + a.name).join(need ? '' : ' · '))}</div>`;
      }
      if (opts.perfect) h += '<div class="mx-cheer" aria-live="polite">Perfekt!</div>';
      el.orderProgress.innerHTML = h;
      this.layoutOrder();
    },
    /** Hinweis-Zeile rutscht unter den (unterschiedlich hohen) Bestell-Zettel. */
    layoutOrder() {
      const o = $('order');
      document.documentElement.style.setProperty('--order-h', o.classList.contains('hidden') ? '50px' : `${o.offsetHeight}px`);
    },
    /** Nach dem Ausformen: statt der Balken nur noch eine Zeile mit dem Ergebnis. */
    setMixSummary(q) {
      // SS-18: die große Bewertung kommt erst nach dem Verschicken; hier nur die kurze Note der Seife.
      const grade = q && q.grade ? `<em class="mx-grade g-${q.grade === 'Sehr gut' ? 'sehr' : q.grade.toLowerCase()}">${rich(q.grade)}</em>` : '';
      const acc = q && q.accuracy != null ? `${q.accuracy}&nbsp;% genau` : '';
      el.orderProgress.innerHTML = `<div class="mx-sum">${ICON.check || '✔'} ${grade}${acc ? ' ' + acc : ''} – wartet aufs Verpacken</div>`;
      this._mixKey = '';
      this.layoutOrder();
    },
    /** Kundenlaune auf dem Küchenzettel und vorhandenen .mood-Elementen aktualisieren. */
    setPatience(info) {
      const host = el.orderMood;
      if (host) {
        if (!info) { host.classList.add('hidden'); host.innerHTML = ''; }
        else {
          host.classList.remove('hidden');
          if (!host.querySelector('.mood')) host.innerHTML = moodHtml(info);
          else paintMood(host.querySelector('.mood'), info);
        }
      }
      for (const node of document.querySelectorAll('.st-mood .mood, .oc-mood .mood')) paintMood(node, info);
      this.layoutOrder();
    },
    setCoins(n, bump) {
      // Münzzähler zählt hoch/runter (kurz, ease-out); ohne bump sofort
      cancelAnimationFrame(this._coinRaf);
      const from = this._coinShown != null ? this._coinShown : n;
      this._coinShown = n;
      if (!bump || from === n) { el.coins.textContent = n; }
      else {
        const t0 = performance.now(), dur = Math.min(900, 300 + Math.abs(n - from) * 6);
        const step = (now) => {
          const t = Math.min(1, (now - t0) / dur), e = 1 - (1 - t) ** 3;
          el.coins.textContent = Math.round(from + (n - from) * e);
          if (t < 1) this._coinRaf = requestAnimationFrame(step);
        };
        this._coinRaf = requestAnimationFrame(step);
      }
      if (bump) { el.coinPill.classList.add('bump'); setTimeout(() => el.coinPill.classList.remove('bump'), 220); }
    },
    /** Deko-Bonus auf dem Bestell-Zettel ('+15 🪙 Deko'). */
    setDeco(n) {
      const d = $('order-deco');
      d.innerHTML = n > 0 ? rich(`+${n} 🪙 Deko`) : '';
      d.classList.toggle('hidden', !(n > 0));
    },
    hint(text) { el.hint.innerHTML = rich(text || ''); },
    /**
     * Auswahl-Sheet (Päckchen und Deko): unten, waagerecht scrollbar, Reiter je Kategorie.
     * items: [{ id, name, sub, thumb, unlocked, cost, bonus, cat, disabled }]
     * o: { title, cats, onSelect(item, ev), onHold(item, ev) (gedrückt halten), onBuy(item) -> bool, onClose, coins() }
     */
    openSheet(items, o) {
      const root = $('pkg-picker'), list = $('pkg-list'), tabs = $('pkg-tabs'), note = $('pkg-note');
      $('pkg-title').textContent = o.title;
      list.innerHTML = ''; tabs.innerHTML = '';
      const cats = (o.cats || []).filter((c) => items.some((it) => it.cat === c));
      const firstOf = {};
      const flash = (text) => {
        note.textContent = text; note.classList.add('show');
        clearTimeout(note._t); note._t = setTimeout(() => note.classList.remove('show'), 1300);
      };
      let closed = false;
      const close = (cancelled) => {
        if (closed) return; closed = true;
        root.classList.remove('open');
        root.onclick = null; $('pkg-close').onclick = null; list.onscroll = null;
        if (cancelled && o.onClose) o.onClose();
      };
      items.forEach((it) => {
        const b = document.createElement('button');
        b.className = 'pkg-card' + (it.unlocked ? '' : ' locked') + (it.disabled ? ' disabled' : '');
        b.innerHTML = `<span class="pkg-thumb"><img alt="" src="${it.thumb}"></span><span class="pkg-name">${rich(it.name)}</span>`
          + (it.unlocked ? `<span class="pkg-sub">${rich(it.sub || '')}</span>` : `<span class="pkg-sub price">${ICON.coin}${it.cost}</span><span class="lock">${ICON.lock}</span>`);
        b.dataset.cat = it.cat || '';
        if (it.cat && !(it.cat in firstOf)) firstOf[it.cat] = b;
        const locked = () => {
          this.openUnlock(it, o.coins(), () => {
            if (!o.onBuy(it)) return false;
            it.unlocked = true;
            b.classList.remove('locked');
            b.querySelector('.lock')?.remove();
            const sub = b.querySelector('.pkg-sub'); sub.classList.remove('price'); sub.innerHTML = rich(it.sub || '');
            return true;
          });
        };
        // Gedrückt halten (Deko): nach kurzer Zeit ohne Wischen startet das Ziehen
        let hold = 0, sx = 0, sy = 0, held = false;
        b.addEventListener('pointerdown', (e) => {
          held = false;
          if (!o.onHold || !it.unlocked || it.disabled) return;
          sx = e.clientX; sy = e.clientY;
          clearTimeout(hold);
          hold = setTimeout(() => { held = true; close(false); o.onHold(it, e); }, 230);
        });
        b.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) > 10 && !held) clearTimeout(hold); });
        const cancelHold = () => clearTimeout(hold);
        b.addEventListener('pointerup', cancelHold); b.addEventListener('pointercancel', cancelHold);
        b.addEventListener('click', (e) => {
          clearTimeout(hold);
          if (held) return;
          if (!it.unlocked) { locked(); return; }
          if (it.disabled) { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); flash(it.disabled); return; }
          close(false); o.onSelect(it, e);
        });
        list.appendChild(b);
      });
      // Reiter: springen zur Kategorie, markieren die sichtbare
      const tabEls = cats.map((c) => {
        const t = document.createElement('button');
        t.className = 'tab'; t.textContent = c;
        t.onclick = () => { list.scrollTo({ left: firstOf[c].offsetLeft - 4, behavior: 'smooth' }); };
        tabs.appendChild(t);
        return t;
      });
      tabs.style.display = cats.length > 1 ? '' : 'none';
      const mark = () => {
        let cur = 0;
        cats.forEach((c, k) => { if (firstOf[c].offsetLeft - 30 <= list.scrollLeft) cur = k; });
        if (list.scrollLeft + list.clientWidth >= list.scrollWidth - 4) cur = cats.length - 1;
        tabEls.forEach((t, k) => t.classList.toggle('on', k === cur));
      };
      list.onscroll = mark;
      $('pkg-close').onclick = () => close(true);
      root.onclick = (e) => { if (e.target === root) close(true); }; // Tipp neben das Fenster
      root.classList.add('open');
      list.scrollLeft = o.startCat && firstOf[o.startCat] ? Math.max(0, firstOf[o.startCat].offsetLeft - 4) : 0; mark();
      return { close };
    },
    /** Freischalt-Dialog: Kosten, Bonus und Knopf (geht nur mit genug Münzen). */
    openUnlock(it, coins, buy, o = {}) {
      const root = $('unlock'), btn = $('unlock-buy');
      $('unlock-img').src = it.thumb;
      $('unlock-name').textContent = it.name;
      $('unlock-bonus').innerHTML = rich(o.line || `+${it.bonus} 🪙 pro Verkauf`);
      $('unlock-have').innerHTML = rich(`Guthaben ${coins} 🪙`);
      const enough = coins >= it.cost;
      btn.disabled = !enough;
      btn.innerHTML = rich(!it.cost ? (o.verb || 'Nehmen') : enough ? `${o.verb || 'Freischalten'} für ${it.cost} 🪙` : `Zu wenig Münzen · ${it.cost} 🪙`);
      const close = () => { root.classList.remove('open'); btn.onclick = null; root.onclick = null; };
      btn.onclick = () => { if (buy()) { if (it.cost) sndCoins(false); sndUnlock(); fx.sparkle(root, 20); haptic(18); close(); } };
      $('unlock-close').onclick = close;
      root.onclick = (e) => { if (e.target === root) close(); };
      root.classList.add('open');
    },
    /** Bestell-Zettel groß. canAccept=false -> nur lesen (Knopf gesperrt). */
    openNote(order, canAccept, onAccept, o2 = {}) {
      const root = $('note-view'), btn = $('note-accept');
      $('note-customer').textContent = order.customer;
      // je Seife: Kuchen-Diagramm + Zeilen mit Prozent (bei mehreren Seifen untereinander, „Seife 1“, „Seife 2“ …)
      const items = order.items || [order];
      const block = (it, k) => {
        let acc = 0;
        const pie = it.mix.map((m) => { const a = acc; acc += m.pct; return `${soapCss(m.soap)} ${a}% ${acc}%`; }).join(',');
        return `<div class="note-item">${items.length > 1 ? `<div class="note-k">Seife ${k + 1}</div>` : ''}<div class="note-item-in"><div class="note-pie" style="background:conic-gradient(${pie})"></div><div class="note-mix">`
          + it.mix.map((m) => `<div class="note-row"><i class="sw" style="background:${soapCss(m.soap)}"></i><span class="nr-name">${rich(m.soap.name)}</span><b>${m.pct} %</b></div>`).join('')
          + (it.shape ? `<div class="note-row shape"><img class="sh-ic" src="${shapeIconURL(it.shape.id, 64)}" alt=""><span class="nr-name">Form</span><b>${rich(it.shape.name)}</b></div>` : '')
          + (it.additive ? `<div class="note-row add">${ICON.drop}mit ${rich(it.additive.name)}</div>` : '') + '</div></div></div>';
      };
      $('note-soaps').classList.toggle('multi', items.length > 1);
      $('note-soaps').innerHTML = items.map(block).join('')
        + (items.length > 1 ? `<div class="note-tip">1 Stück aus dem Schrank = 100 % einer Seife</div>` : '');
      $('note-reward').innerHTML = `<span class="reward-chip">Belohnung bis ${ICON.coin}<b>${Math.round((order.total || order.reward) * 1.25)}</b></span>`;
      btn.disabled = !canAccept;
      btn.textContent = canAccept ? 'Bestellung annehmen' : (o2.lockText || 'Erst die aktuelle Bestellung abschließen');
      const close = () => { root.classList.remove('open'); root.onclick = null; $('note-close').onclick = null; btn.onclick = null; };
      $('note-close').onclick = close;
      root.onclick = (e) => { if (e.target === root) close(); };
      btn.onclick = () => { if (!canAccept) return; close(); onAccept(); };
      root.classList.add('open');
    },
    sceneCovered() { return covered; },
    refreshCabinet() { if (this._cabRefresh) this._cabRefresh(); },
    noteOpen() { return $('note-view').classList.contains('open'); },
    /**
     * Schrank-Gitter vermessen: 3 Spalten sichtbar (große Fächer), Reihen nach Höhe (3–6),
     * alphabetisch spaltenweise; nur wenn selbst 3 Reihen nicht passen, scrollt es auch senkrecht.
     */
    layoutCabinet() {
      const grid = $('cab-grid');
      if (!grid._wired) {
        grid._wired = true;
        grid.addEventListener('scroll', () => this.cabScrolled(), { passive: true });
        const page = (dir) => grid.scrollBy({ left: dir * (grid.clientWidth - 32), behavior: 'smooth' });
        document.querySelector('.cab-more.right').addEventListener('click', () => page(1));
        document.querySelector('.cab-more.left').addEventListener('click', () => page(-1));
        addEventListener('resize', () => { if ($('cabinet').classList.contains('show')) { this.layoutCabinet(); this.cabScrolled(); } });
      }
      const gap = innerWidth < 380 ? 8 : 10, pad = 16;
      const W = grid.clientWidth - 2 * pad, H = grid.clientHeight - 6 - 14;
      // 3 große Fächer nebeneinander; so viele Reihen, wie in der Höhe gut passen (3–6)
      const dw = Math.floor((W - 2 * gap) / 3);
      let rows = Math.max(3, Math.min(6, Math.floor((H + gap) / (dw * 0.86 + gap))));
      let dh = Math.floor((H - (rows - 1) * gap) / rows);
      dh = Math.min(dh, Math.round(dw * 1.2));
      let v = false;
      if (dh < dw * 0.7) { dh = Math.round(dw * 0.8); v = true; }   // sehr flaches Fenster: dann auch senkrecht scrollen
      grid.style.setProperty('--dw', dw + 'px'); grid.style.setProperty('--dh', dh + 'px');
      grid.style.setProperty('--rows', rows); grid.style.setProperty('--cg', gap + 'px');
      grid.classList.toggle('vscroll', v);
      grid._cols = Math.ceil(grid.scrollWidth / (dw + gap));
    },
    /** Rand-Hinweise und Seitenpunkte nach dem Scrollen. */
    cabScrolled() {
      const grid = $('cab-grid'), max = grid.scrollWidth - grid.clientWidth;
      document.querySelector('.cab-more.right').classList.toggle('show', grid.scrollLeft < max - 6);
      document.querySelector('.cab-more.left').classList.toggle('show', grid.scrollLeft > 6);
      const pages = Math.max(1, Math.round(grid.scrollWidth / Math.max(1, grid.clientWidth - 16)));
      const dots = $('cab-pages');
      if (dots.childElementCount !== pages) dots.innerHTML = '<i></i>'.repeat(pages);
      const cur = max > 0 ? Math.round(grid.scrollLeft / max * (pages - 1)) : 0;
      [...dots.children].forEach((d, k) => d.classList.toggle('on', k === cur));
    },
    /**
     * Seifenschrank im Vollbild. layout: Schubladen (cabinet.js). marked(d): Schublade schon gewählt?
     * pick(d) -> Fehlertext (String) oder { find, done }: Schublade fährt raus und bleibt markiert;
     * done = Funktion -> alles gefunden, Schrank geht zu, danach done().
     */
    openCabinet(layout, findText, marked, pick, onClose, drawerStock, opt = {}) {
      const root = $('cabinet'), grid = $('cab-grid'), msg = $('cab-msg');
      if (!grid.childElementCount) {
        for (const d of layout) {
          const b = document.createElement('button');
          b.className = 'drawer ' + d.kind;
          const col = d.kind === 'soap' ? soapCss(d.soap) : d.kind === 'locked' ? d.color : 'transparent';
          const name = d.kind === 'soap' ? d.soap.name : d.kind === 'locked' ? d.name : 'leer';
          const look = d.kind === 'soap' ? `url(${soapThumb(d.soap)})` : col;   // Seifen-Look (Muster/Motiv) als Bildchen
          b.innerHTML = `<span class="soap-pop" style="background:${look}"></span><span class="lab"><span class="dot" style="background:${look}"></span><span class="nm${name.length > 9 ? ' long' : ''}">${name}</span>`
            + '</span><span class="pull"></span>'
            + (d.kind === 'soap' ? '<span class="cnt" aria-live="polite"><small>×</small><b>0</b></span><span class="cnt-minus" role="button" aria-label="Ein Stück zurücklegen"></span>' : '');
          b._d = d;
          grid.appendChild(b);
        }
      }
      this._cabRefresh = () => {
        if (drawerStock) for (const x of grid.children) if (x._d.kind === 'soap') { const n = drawerStock(x._d); x.querySelector('.stk i').style.width = `${n * 10}%`; x.classList.toggle('bare', n === 0); x.title = `${n} Scheiben`; }
      };
      // Zähler am Fach: Badge (Anzahl, grün sobald das Rezept erfüllt ist), Minus nur solange man noch ändern darf
      const paint = (bump) => {
        for (const b of grid.children) {
          if (b._d.kind !== 'soap') continue;
          b.classList.toggle('out', marked(b._d));
          const n = opt.count ? opt.count(b._d) || 0 : 0, need = opt.need ? opt.need(b._d) : 0;
          b.classList.toggle('has-cnt', n > 0);
          b.classList.toggle('cnt-ok', n > 0 && n >= need);
          b.classList.toggle('cnt-edit', n > 0 && !!(opt.canEdit && opt.canEdit()));
          const c = b.querySelector('.cnt');
          if (n > 0) c.querySelector('b').textContent = n;
          c.setAttribute('aria-label', `${n} Stück`);
          if (bump === b) { c.classList.remove('bump', 'dip'); void c.offsetWidth; c.classList.add(bump._dir < 0 ? 'dip' : 'bump'); }
        }
        const done = opt.done ? opt.done() : null, btn = $('cab-done');
        $('cab-foot').classList.toggle('show', !!done);
        if (done) { btn.disabled = !done.ready; btn.textContent = done.label; btn.classList.toggle('ready', done.ready); }
      };
      for (const b of grid.children) {
        b.classList.remove('shake'); b.classList.toggle('out', marked(b._d));
        // Vorrat: wie viele Scheiben in dieser Schublade liegen (0..10)
        if (drawerStock && b._d.kind === 'soap') {
          const n = drawerStock(b._d);
          b.querySelector('.stk i').style.width = `${n * 10}%`;
          b.classList.toggle('bare', n === 0);
          b.title = `${n} Scheiben`;
        }
      }
      $('cab-find').textContent = findText;
      paint(null);
      root.classList.add('show');
      this.layoutCabinet();
      grid.scrollLeft = 0; grid.scrollTop = 0;
      this.cabScrolled();
      // erster Treffer der Bestellung: dorthin scrollen, wenn er nicht auf der ersten Seite liegt
      const first = [...grid.children].find((b) => b._d.kind === 'soap' && opt.focus && opt.focus(b._d));
      if (first && first.offsetLeft + first.offsetWidth > grid.clientWidth) grid.scrollLeft = Math.max(0, first.offsetLeft - 16);
      this.cabScrolled();
      let busy = false;
      const shut = (then) => {
        root.classList.remove('open');
        covered = false; clearTimeout(coverTimer);
        grid.onclick = null; $('cab-close').onclick = null; $('cab-done').onclick = null;
        setTimeout(() => { root.classList.remove('show'); then && then(); }, 480);
      };
      grid.onclick = (e) => {
        const b = e.target.closest('.drawer');
        if (!b || busy) return;
        // Minus am Zähler: ein Stück zurück in die Schublade
        if (e.target.closest('.cnt-minus') && b.classList.contains('cnt-edit')) {
          const r = opt.dec && opt.dec(b._d);
          if (r) { b._dir = -1; $('cab-find').textContent = r.find; paint(b); }
          return;
        }
        if (b.classList.contains('out') && !opt.count) return;
        const r = pick(b._d, b);
        if (r && r.refresh) return;
        if (typeof r === 'string') {
          b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
          msg.textContent = r; msg.classList.add('show');
          clearTimeout(msg._t); msg._t = setTimeout(() => msg.classList.remove('show'), 1300);
          return;
        }
        b._dir = 1;
        $('cab-find').textContent = r.find;
        paint(b);
        if (r.done) { busy = true; setTimeout(() => shut(r.done), 750); }
      };
      $('cab-done').onclick = () => { if (busy || !opt.onDone) return; const d = opt.done && opt.done(); if (!d || !d.ready) return; busy = true; setTimeout(() => shut(opt.onDone), 160); };
      $('cab-close').onclick = () => { if (!busy) shut(onClose); };
      msg.classList.remove('show');
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('open')));
      clearTimeout(coverTimer); coverTimer = setTimeout(() => { covered = true; }, 520);
    },
    /** „Nicht genug Seife“: Erklärung + Nochmal versuchen / anderen Auftrag. */
    showFail(f) {
      const root = $('fail');
      $('fail-title').textContent = f.title;
      $('fail-soap').style.background = soapCss(f.soap);
      $('fail-why').innerHTML = f.lines.map((l) => `<p>${rich(l)}</p>`).join('');
      $('fail-rule').textContent = f.rule;
      const close = (cb) => { root.classList.remove('open'); $('fail-retry').onclick = null; $('fail-other').onclick = null; setTimeout(cb, 180); };
      $('fail-retry').onclick = () => close(f.onRetry);
      $('fail-other').onclick = () => close(f.onOther);
      root.classList.add('open');
    },
    failOpen() { return $('fail').classList.contains('open'); },
    /** Ergebnis-Karte nach dem Ausformen: Genauigkeit, Sterne, Zeilen, Preis. null = ausblenden. */
    showQuality(q) {
      const root = $('quality');
      if (!q) { root.classList.remove('show', 'order'); return; }
      root.classList.remove('order');
      // Sterne ploppen nacheinander auf (mit Funkeln) – je Stern ein weicher Plopp
      $('q-stars').innerHTML = [0, 1, 2].map((k) => `<span class="qs ${k < q.stars ? 'on' : 'off'}" style="--d:${(0.35 + k * 0.32).toFixed(2)}s">${ICON.star}</span>`).join('');
      for (let k = 0; k < q.stars; k++) sndStar(k, 0.35 + k * 0.32 + 0.2);
      setTimeout(() => fx.sparkle($('q-stars'), 14 + q.stars * 4), 400);
      $('q-banner').textContent = q.stars === 3 ? 'Perfekt' : q.stars === 2 ? 'Sehr schön' : 'Geschafft';
      $('q-title').textContent = `Mischung ${q.accuracy} % genau`;
      $('q-rows').innerHTML = q.rows.map((r) => `<div class="q-row"><span>${rich(r.label)}</span><b class="${r.cls || ''}">${rich(r.value)}</b></div>`).join('');
      root.classList.add('show');
    },
    /** SS-18: die einzige Bewertung einer Bestellung, nach dem Verschicken (1–5 Sterne, Durchschnitt der Seifen). */
    showRating(r) {
      const root = $('quality'), n = Math.max(1, Math.min(5, Math.round(r.avg)));
      $('q-stars').innerHTML = [0, 1, 2, 3, 4].map((k) => `<span class="qs ${k < n ? 'on' : 'off'}" style="--d:${(0.3 + k * 0.2).toFixed(2)}s">${ICON.star}</span>`).join('');
      for (let k = 0; k < n; k++) sndStar(k, 0.3 + k * 0.2 + 0.2);
      setTimeout(() => fx.sparkle($('q-stars'), 16 + n * 3), 350);
      $('q-banner').textContent = n >= 5 ? 'Begeistert!' : n >= 4 ? 'Sehr zufrieden' : n >= 3 ? 'Zufrieden' : 'Naja …';
      $('q-title').textContent = `${r.customer || 'Kundschaft'} bewertet: ${(Math.round(r.avg * 2) / 2).toLocaleString('de-DE')} von 5`;
      $('q-rows').innerHTML = r.rows.map((x) => `<div class="q-row"><span>${rich(x.label)}</span><b class="${x.cls || ''}">${rich(x.value)}</b></div>`).join('');
      root.classList.add('show', 'order');
    },
    /** SS-23: Stufenaufstieg nach dem Versand, nennt neu freigeschaltete Sorten. */
    showLevelUp(d, onClose) {
      const root = $('levelup');
      if (!d) {
        root.classList.remove('open');
        $('lu-ok').onclick = null;
        root.onclick = null;
        clearTimeout(this._luT);
        return;
      }
      const names = (d.newSorts || []).filter(Boolean);
      $('lu-banner').textContent = d.to >= 17 ? 'Höchste Stufe!' : 'Neue Stufe!';
      $('lu-level').textContent = `Stufe ${d.to}`;
      $('lu-lead').textContent = names.length
        ? (names.length === 1 ? 'Neue Sorte freigeschaltet:' : 'Neue Sorten freigeschaltet:')
        : (d.to >= 17 ? 'Alle Stufen-Sorten sind frei.' : 'Alle neuen Sorten hattest du schon.');
      $('lu-sorts').innerHTML = names.map((s, i) =>
        `<div class="lu-sort" style="--d:${(0.12 + i * 0.1).toFixed(2)}s"><i class="lu-sw" style="background:${s.swatch || s.base}"></i><b>${s.name}</b></div>`
      ).join('');
      const close = () => {
        clearTimeout(this._luT);
        $('lu-ok').onclick = null; root.onclick = null;
        root.classList.remove('open');
        if (onClose) onClose();
      };
      $('lu-ok').onclick = close;
      root.onclick = (e) => { if (e.target === root) close(); };
      root.classList.add('open');
      try { sndFanfare(); haptic([20, 40, 20, 40, 45]); } catch { /* optional */ }
      setTimeout(() => fx.sparkle(root.querySelector('.lu-card') || root, 28), 120);
      for (let k = 0; k < Math.min(3, Math.max(1, names.length)); k++) sndStar(k + 1, 0.55 + k * 0.14);
      clearTimeout(this._luT);
      this._luT = setTimeout(close, 7200);
    },
    /**
     * SS-21 Geschenktheke: schmale Wunsch-Leiste, Auswahlreihe nur während der Wahl, kompakte Kacheln, ein Aktionsknopf.
     */
    station(d) {
      const root = $('station');
      document.body.classList.toggle('station', !!d);
      root.classList.toggle('hidden', !d);
      root.setAttribute('lang', 'de');
      if (!d) { root.innerHTML = ''; return; }
      const wishes = d.wishes.length ? d.wishes.map((w) => `<span class="sw ${w.ok ? 'ok' : 'miss'}" title="${w.name}">${w.icon}<i>${w.ok ? ICON.check : ICON.close}</i></span>`).join('') : '';
      const opts = d.options.map((o, k) => `<button class="so${o.sel ? ' sel' : ''}${o.locked ? ' locked' : ''}" data-k="${k}"><img src="${o.thumb}" alt=""><b>${rich(o.name)}</b><small>${o.locked ? `${ICON.lock}${o.cost}` : o.sub}</small></button>`).join('');
      root.innerHTML = `<div class="st-strip ticket"><span class="st-av" style="${avatarStyle(d.customer)}"></span>`
        + `<b class="st-name">${rich(d.customer)}</b>${d.mood ? `<span class="st-mood">${d.mood}</span>` : ''}${d.seq ? `<span class="st-seq">${d.seq}</span>` : ''}`
        + (wishes ? `<div class="st-wishes">${wishes}</div>` : '')
        + `<div class="st-pay">${ICON.coin}<b>${d.pay}</b></div></div>`
        + (d.extra ? `<div class="st-extra">${ICON.star}${rich(d.extra)}</div>` : '')
        + (d.options.length ? `<div class="st-opts scroll-x${d.optsOff ? ' off' : ''}" role="listbox">${opts}</div>` : '')
        + `<div class="st-tiles">${TILES.map(([id, name]) => `<button class="st-tile t-${id}${d.tile === id ? ' sel' : ''}${d.enabled && !d.enabled[id] ? ' off' : ''}" data-t="${id}">${TILE_ICON[id]}<b>${name}</b></button>`).join('')}</div>`
        + (d.step ? `<${d.step.onClick ? 'button' : 'div'} class="st-step${d.step.onClick ? ' btn' : ''}"><span class="st-dots">${Array.from({ length: d.step.of }, (_, k) => `<i class="${k < d.step.done ? 'done' : k === d.step.n - 1 ? 'now' : ''}"></i>`).join('')}</span>${ICON[d.step.icon] || ''}<b>${rich(d.step.text)}</b></${d.step.onClick ? 'button' : 'div'}>` : '');
      const card = root.querySelector('.st-strip'); if (card) root.style.setProperty('--st-card-h', `${card.offsetHeight}px`);
      for (const b of root.querySelectorAll('.st-tile')) b.onclick = () => d.onTile(b.dataset.t);
      const row = root.querySelector('.st-opts');
      const touch = { x: 0, y: 0, left: 0, moved: false };
      if (row) {
        row.addEventListener('pointerdown', (e) => { touch.x = e.clientX; touch.y = e.clientY; touch.left = row.scrollLeft; touch.moved = false; }, { passive: true });
        row.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - touch.x) > 10 || Math.abs(e.clientY - touch.y) > 10) touch.moved = true; }, { passive: true });
        row.addEventListener('pointercancel', () => { touch.moved = true; }, { passive: true });
        row.addEventListener('scroll', () => { if (Math.abs(row.scrollLeft - touch.left) > 6) touch.moved = true; }, { passive: true });
      }
      for (const b of root.querySelectorAll('.so')) b.onclick = () => { if (touch.moved) return; d.onOption(d.options[+b.dataset.k]); };
      const stp = root.querySelector('button.st-step'); if (stp) stp.onclick = d.step.onClick;
      const sel = root.querySelector('.so.sel');
      if (sel && d.scroll) sel.scrollIntoView({ inline: 'center', block: 'nearest' });
    },

    /** Knöpfe unten setzen: [{label, alt, onClick}] */
    actions(list) {
      el.actions.innerHTML = '';
      for (const a of list) {
        const b = document.createElement('button');
        b.className = 'btn' + (a.alt ? ' alt' : '');
        b.innerHTML = buttonLabel(a.label);
        b.addEventListener('click', a.onClick);
        el.actions.appendChild(b);
      }
      // mit Knöpfen unten wird der Zettel kompakter, damit Hinweis und Knöpfe nicht kollidieren
      document.body.classList.toggle('has-actions', list.length > 0);
      this.layoutOrder();
    },
    popup(text) {
      const d = document.createElement('div');
      d.className = 'popup';
      d.innerHTML = rich(text || WORDS[(Math.random() * WORDS.length) | 0]);
      // lange Texte (Deko-Namen) kleiner und mittig, damit nichts über den Rand ragt
      const long = d.textContent.length > 12;
      if (long) d.style.fontSize = `${Math.min(30, Math.floor(window.innerWidth * 1.5 / d.textContent.length))}px`;
      d.style.left = long ? '50%' : `${40 + Math.random() * 20}%`;
      el.popups.appendChild(d);
      setTimeout(() => d.remove(), 1150);
    },
    /** Schneide-Fortschritt der aktuellen Seife (0..1) oder null zum Ausblenden. Nur bei Änderung ins DOM schreiben. */
    setCut(frac, soap) {
      if (frac == null) { el.cutBox.classList.add('hidden'); this._cutPct = -1; return; }
      el.cutBox.classList.remove('hidden');
      const pct = Math.round(frac * 100);
      if (pct === this._cutPct) return;
      this._cutPct = pct;
      el.cutLabel.textContent = `${soap ? soap.name + ' · ' : ''}${pct} % geschnitten`;
      el.cutBar.style.width = `${pct}%`;
    },
    showFps(show) { el.fps.classList.toggle('hidden', !show); },
    setFps(text) { el.fps.textContent = text; },
  };
}
