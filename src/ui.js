// DOM-Oberfläche: Bestellung (unter der Schale), Münzen, Knöpfe, schwebende Texte, FPS.

import { soapCss } from './cabinet.js';
import { soapThumb } from './soapLooks.js';
import { sndCoins, sndPop, sndStack, sndStar, sndFanfare, sndUnlock, haptic } from './audio.js';
import { fx } from './fx.js';
import { shapeIconURL } from './shapes.js';
import { ICON, rich, buttonLabel } from './icons.js';
import { avatarStyle } from './avatars.js';
import { KIND_META } from './customers.js';

// SS-15 Geschenktheke: bunte Kachel-Symbole (gefüllt, wie in der Vorlage)
const TILE_ICON = {
  box: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 17l18-8 18 8v19l-18 8-18-8z" fill="#d9a066" stroke="#5b3a1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M6 17l18 8 18-8M24 25v19" fill="none" stroke="#5b3a1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M15 13l18 8v6" fill="none" stroke="#f3dcb8" stroke-width="3"/></svg>',
  bow: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 22c-6-9-17-10-17-3s9 8 17 3zm0 0c6-9 17-10 17-3s-9 8-17 3z" fill="#f27fb2" stroke="#7a2a55" stroke-width="2.4" stroke-linejoin="round"/><path d="M22 24l-7 15 5-2 3 4 1-15m2-2l7 15-5-2-3 4-1-15" fill="#f59cc6" stroke="#7a2a55" stroke-width="2.2" stroke-linejoin="round"/><circle cx="24" cy="22" r="4" fill="#f27fb2" stroke="#7a2a55" stroke-width="2.2"/></svg>',
  sticker: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5L24 33.7l-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z" fill="#ffd43b" stroke="#8a5a00" stroke-width="2.4" stroke-linejoin="round"/><path d="M18 18l3-1" stroke="#fff6c8" stroke-width="2.6" stroke-linecap="round"/></svg>',
};
const TILES = [['box', 'Schachtel'], ['bow', 'Schleife'], ['sticker', 'Sticker']];

const $ = (id) => document.getElementById(id);


/** Kleine Herz-Leiste (Kundenlaune). Wird auf dem Küchenzettel, der Theke und der Bestellkarte genutzt. */
const FACE = { high: 'happy', mid: 'ok', low: 'sad' };

export function moodHtml(info) {
  if (!info) return '';
  const p = Math.max(0, Math.min(100, Math.round((info.frac || 0) * 100)));
  const face = FACE[info.cls] || 'happy';
  return `<span class="mood ${info.cls || ''}" title="Laune ${p} %" aria-label="Kundenlaune ${p} Prozent"><i class="mood-h" style="--p:${p}%"></i><i class="mood-face" data-face="${face}" aria-hidden="true"></i><b class="mood-bar"><i style="width:${p}%"></i></b></span>`;
}

function paintMood(node, info) {
  if (!node || !info) return;
  const p = Math.max(0, Math.min(100, Math.round((info.frac || 0) * 100)));
  node.className = 'mood ' + (info.cls || '');
  node.title = `Laune ${p} %`;
  node.setAttribute('aria-label', `Kundenlaune ${p} Prozent`);
  const h = node.querySelector('.mood-h');
  if (h) h.style.setProperty('--p', p + '%');
  const face = node.querySelector('.mood-face');
  if (face) face.setAttribute('data-face', FACE[info.cls] || 'happy');
  const b = node.querySelector('.mood-bar > i');
  if (b) b.style.width = p + '%';
}

/** Bewertungssterne: 4,5 = vier volle und ein halber. */
function starRow(avg, count = 5) {
  const v = Math.max(0, Math.min(count, +avg || 0));
  return Array.from({ length: count }, (_, k) => {
    const frac = Math.max(0, Math.min(1, v - k));
    const cls = frac >= 0.75 ? 'on' : frac >= 0.25 ? 'half' : 'off';
    return `<span class="qs ${cls}" style="--d:${(0.3 + k * 0.2).toFixed(2)}s"><span class="qs-off">${ICON.star}</span><span class="qs-clip"><span class="qs-fill">${ICON.star}</span></span></span>`;
  }).join('');
}

export function createUI() {
  const el = {
    orderText: $('order-text'), orderMood: $('order-mood'), orderProgress: $('order-progress'), coins: $('coin-count'),
    coinPill: $('coins'), hint: $('hint'),
    cutBox: $('cut-progress'), cutLabel: $('cut-label'), cutBar: $('cut-bar'), actions: $('actions'), popups: $('popups'), fps: $('fps'),
  };

  let covered = false;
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
      const kind = order.kind && KIND_META[order.kind];
      el.orderText.innerHTML = `<span class="avatar">${rich(order.customer[0])}</span><b>${rich(order.customer)}</b>`
        + (kind ? `<span class="st-kind">${rich(kind.short)}</span>` : '')
        + (order.lux ? `<span class="lux-badge">${rich(order.lux.badge || ('mit ' + order.lux.soap.name + 'anteil'))}</span>` : '')
        + (order.kind === 'rush' ? '<span class="rush-t"></span>' : '')
        + ` wünscht sich`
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
      const band = (val, target, allow) => Math.abs(val - target) <= allow;
      const fillVal = fill || 0;
      // Grün nur, wenn alle Rezept-Zeilen im weichen Band und die Füllung im engen Band liegen
      // (110 % Füllung auf Stufe 1 bleibt damit nicht mehr grün).
      const allOk = order.mix.every((m) => band(pcts ? pcts[m.soap.id] || 0 : 0, m.pct, soft)) && band(fillVal, 100, tight);
      const allPerfect = opts.perfect || (allOk && order.mix.every((m) => band(pcts ? pcts[m.soap.id] || 0 : 0, m.pct, tight)) && band(fillVal, 100, tight));
      const row = (label, col, val, target, scale, cls = '') => {
        const w = Math.min(100, val / scale * 100), t = target / scale * 100;
        const d = Math.abs(val - target);
        const near = !allOk ? (val > target + soft ? ' over' : '') : (allPerfect && d <= tight ? ' ok perfect' : ' ok');
        return `<div class="mx${cls}${near}"><span class="mx-n"><i class="sw" style="background:${col}"></i>${label}</span><span class="mx-bar"><i style="width:${w}%;background:${col}"></i><b style="left:${t}%"></b></span>`
          + `<span class="mx-v">${Math.round(val)}<small>/${target} %</small></span></div>`;
      };
      // mehr als ein Stück aus dem Schrank geholt: '×2' hinter dem Namen
      const tk = (m) => { const n = takenOf ? takenOf(m.soap.id) : 0; return n > 1 ? ` <em class="mx-x">×${n}</em>` : ''; };
      let h = order.mix.map((m) => row(rich(m.soap.name) + tk(m), soapCss(m.soap), pcts ? pcts[m.soap.id] || 0 : 0, m.pct, 100)).join('');
      h += row('Füllung', '#c9a27a', fillVal, 100, 125, ' total');
      if (adds.length || order.additive) {
        const need = order.additive;
        h += `<div class="mx-add">${ICON.drop}${need ? rich((adds.includes(need) ? '✔ ' : '') + need.name + (adds.includes(need) ? '' : ' gewünscht')) : ''}${rich(adds.filter((a) => a !== need).map((a) => (need ? ' · ' : '') + a.name).join(need ? '' : ' · '))}</div>`;
      }
      if (order.lux) h += `<div class="mx-lux">${rich(order.lux.badge)} · +${order.lux.pay} 🪙</div>`;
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
      const rt = document.querySelector('#order .rush-t');
      if (rt && info) {
        const left = Math.max(0, (info.tFull || 0) - (info.t || 0));
        const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
        rt.textContent = left > 0 ? `${mm}:${String(ss).padStart(2, '0')}` : '';
      }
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
        b.className = 'pkg-card' + (it.unlocked ? '' : ' locked') + (it.gated ? ' gated' : '') + (it.disabled ? ' disabled' : '');
        const lockSub = it.gated
          ? `<span class="pkg-sub price"><span class="pkg-lvl">Stufe ${it.minLevel}</span></span><span class="lock">${ICON.lock}</span>`
          : `<span class="pkg-sub price">${ICON.coin}${it.cost}</span><span class="lock">${ICON.lock}</span>`;
        b.innerHTML = `<span class="pkg-thumb"><img alt="" src="${it.thumb}"></span><span class="pkg-name">${rich(it.name)}</span>`
          + (it.unlocked ? `<span class="pkg-sub">${rich(it.sub || '')}</span>` : lockSub);
        b.dataset.cat = it.cat || '';
        if (it.cat && !(it.cat in firstOf)) firstOf[it.cat] = b;
        const locked = () => {
          if (it.gated) {
            this.openUnlock(it, o.coins(), () => false, { line: `Ab Stufe ${it.minLevel} kaufbar.`, verb: `Ab Stufe ${it.minLevel}` });
            return;
          }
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
      const gated = !!(it.gated || o.gated);
      const enough = coins >= it.cost;
      btn.disabled = gated || !enough;
      btn.innerHTML = rich(gated ? (o.verb || `Ab Stufe ${it.minLevel}`) : !it.cost ? (o.verb || 'Nehmen') : enough ? `${o.verb || 'Freischalten'} für ${it.cost} 🪙` : `Zu wenig Münzen · ${it.cost} 🪙`);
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
          + (it.additive ? `<div class="note-row add">${ICON.drop}mit ${rich(it.additive.name)}</div>` : '')
          + (it.lux ? `<div class="note-row lux">${rich(it.lux.badge)} · +${it.lux.pay} 🪙</div>` : '') + '</div></div></div>';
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
    sceneCovered() { return false; },
    noteOpen() { return $('note-view').classList.contains('open'); },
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
      const root = $('quality'), avg = Math.max(1, Math.min(5, +r.avg || 0));
      const n = Math.round(avg * 2) / 2;
      $('q-stars').innerHTML = starRow(n, 5);
      for (let k = 0; k < Math.ceil(n); k++) sndStar(k, 0.3 + k * 0.2 + 0.2);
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
      const packs = (d.newPacks || []).filter(Boolean);
      const luxes = (d.newLux || []).filter(Boolean);
      $('lu-banner').textContent = d.to >= 17 ? 'Höchste Stufe!' : 'Neue Stufe!';
      $('lu-level').textContent = `Stufe ${d.to}`;
      const bits = [];
      if (names.length) bits.push(names.length === 1 ? 'Neue Sorte' : 'Neue Sorten');
      if (packs.length) bits.push(packs.length === 1 ? 'neue Verpackung kaufbar' : 'neue Verpackungen kaufbar');
      if (luxes.length) bits.push(luxes.length === 1 ? 'neue Luxusseife kaufbar' : 'neue Luxusseifen kaufbar');
      $('lu-lead').textContent = bits.length
        ? (bits.join(' und ')[0].toUpperCase() + bits.join(' und ').slice(1) + ':')
        : (d.to >= 17 ? 'Alle Stufen-Sorten sind frei.' : 'Alle neuen Sorten hattest du schon.');
      const packRows = packs.map((s, i) =>
        `<div class="lu-sort lu-pack" style="--d:${(0.12 + (names.length + i) * 0.1).toFixed(2)}s"><i class="lu-sw lu-pkg"></i><b>${s.name}</b><small>jetzt kaufbar</small></div>`
      );
      const luxRows = luxes.map((s, i) =>
        `<div class="lu-sort lu-lux" style="--d:${(0.12 + (names.length + packs.length + i) * 0.1).toFixed(2)}s"><i class="lu-sw" style="background:${s.swatch || '#e8c65a'}"></i><b>${s.name}</b><small>jetzt kaufbar</small></div>`
      );
      $('lu-sorts').innerHTML = names.map((s, i) =>
        `<div class="lu-sort" style="--d:${(0.12 + i * 0.1).toFixed(2)}s"><i class="lu-sw" style="background:${s.swatch || s.base}"></i><b>${s.name}</b></div>`
      ).join('') + packRows.join('') + luxRows.join('');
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
      for (let k = 0; k < Math.min(3, Math.max(1, names.length + packs.length)); k++) sndStar(k + 1, 0.55 + k * 0.14);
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
      const opts = d.options.map((o, k) => {
        const badge = o.gated ? `<span class="so-lvl">Stufe ${o.minLevel}</span>` : '';
        const sub = o.locked ? (o.gated ? `${ICON.lock}` : `${ICON.lock}${o.cost}`) : o.sub;
        return `<button class="so${o.sel ? ' sel' : ''}${o.locked ? ' locked' : ''}${o.gated ? ' gated' : ''}" data-k="${k}"><img src="${o.thumb}" alt=""><b>${rich(o.name)}</b>${badge}<small>${sub}</small></button>`;
      }).join('');
      root.innerHTML = `<div class="st-strip ticket"><span class="st-av" style="${avatarStyle(d.customer)}"></span>`
        + `<b class="st-name">${rich(d.customer)}</b>${d.mood ? `<span class="st-mood">${d.mood}</span>` : ''}${d.seq ? `<span class="st-seq">${d.seq}</span>` : ''}`
        + (wishes ? `<div class="st-wishes">${wishes}</div>` : '')
        + `<div class="st-pay">${ICON.coin}<b>${d.pay}</b></div></div>`
        + (d.extra ? `<div class="st-extra">${ICON.star}${rich(d.extra)}</div>` : '')
        + (d.options.length ? `<div class="st-opts scroll-x${d.optsOff ? ' off' : ''}" role="listbox">${opts}</div>` : '')
        + (d.probes && d.probes.length ? `<div class="st-probe" role="listbox">${d.probes.map((o, k) => `<button type="button" class="sp${o.sel ? ' sel' : ''}${o.locked ? ' locked' : ''}${o.gated ? ' gated' : ''}${o.done ? ' done' : ''}${o.empty ? ' empty' : ''}" data-p="${k}"><img src="${o.thumb}" alt=""><b>${rich(o.name)}</b><small>${o.locked && !o.gated ? ICON.lock : ''}${o.sub}</small></button>`).join('')}</div>` : '')
        + (d.hideTiles ? '' : `<div class="st-tiles">${TILES.map(([id, name]) => `<button class="st-tile t-${id}${d.tile === id ? ' sel' : ''}${d.enabled && !d.enabled[id] ? ' off' : ''}" data-t="${id}">${TILE_ICON[id]}<b>${name}</b></button>`).join('')}</div>`)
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
      const prow = root.querySelector('.st-probe');
      if (prow) {
        prow.addEventListener('pointerdown', (e) => { touch.x = e.clientX; touch.y = e.clientY; touch.left = prow.scrollLeft; touch.moved = false; }, { passive: true });
        prow.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - touch.x) > 10 || Math.abs(e.clientY - touch.y) > 10) touch.moved = true; }, { passive: true });
        prow.addEventListener('scroll', () => { if (Math.abs(prow.scrollLeft - touch.left) > 6) touch.moved = true; }, { passive: true });
      }
      for (const b of root.querySelectorAll('.sp')) b.onclick = () => { if (touch.moved) return; d.onProbe && d.onProbe(d.probes[+b.dataset.p]); };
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
      d.style.left = long || d.textContent.length > 6 ? '50%' : `${44 + Math.random() * 12}%`;   // SS-37: längere Popups („Glatt 2/4“) mittig, nichts ragt raus
      const n = el.popups.children.length;   // SS-37: gleichzeitige Popups untereinander statt übereinander
      if (n) d.style.marginTop = `${Math.min(n, 3) * 46}px`;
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
