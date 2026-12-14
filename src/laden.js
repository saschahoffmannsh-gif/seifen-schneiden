// SS-37: Der Laden „Schaumkrone“ – neuer Mittelpunkt des Spiels (ersetzt das Kachelmenü als Hub).
// Kundin steht an der Theke, sagt ihren Wunsch, „Gern!“ startet den Fluss Regal -> Küche -> Theke,
// danach kommt sie zur Übergabe zurück. Nach N Kunden: Feierabend und „Laden herrichten“.
import { ICON, rich } from './icons.js';
import { soapCss } from './cabinet.js';
import { friendState, KIND_META } from './customers.js';
import { wishText, waitText, thanksText } from './wishes.js';
import * as shop from './shop.js';
import { sndBell, sndOpen, sndStar, sndCoins, sndUnlock, sndFanfare, sndBuzz, haptic } from './audio.js';
import { labVisible, LAB_MIN_LEVEL } from './luxury.js';
import { fx } from './fx.js';
import { save } from './save.js';
import bgK1 from './assets/laden/laden-k1.webp';
import bgK2 from './assets/laden/laden-k2.webp';
import bgK3 from './assets/laden/laden-k3.webp';
import bgK4 from './assets/laden/laden-k4.webp';

const BG = { 1: bgK1, 2: bgK2, 3: bgK3, 4: bgK4 };
/** Oberkante der Theke je Ladenbild (Anteil der Bildhöhe): alles darunter liegt vor der Kundin. */
const COUNTER = { 1: 0.703, 2: 0.706, 3: 0.701, 4: 0.736 };
const FACES = import.meta.glob('./assets/kunden/*.webp', { eager: true, import: 'default' });
const faceOf = (name, mood = '') => {
  const n = String(name || '').toLowerCase();
  return (mood === 'sad' && FACES[`./assets/kunden/${n}-sad.webp`]) || FACES[`./assets/kunden/${n}.webp`] || null;
};

const $ = (id) => document.getElementById(id);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

function hearts(n) {
  let s = '<span class="ld-hearts" aria-label="' + n + ' von 5 Herzen">';
  for (let i = 0; i < 5; i++) s += ICON.heart.replace('<svg class="ic"', '<svg class="ic' + (i < n ? ' on' : '') + '"');
  return s + '</span>';
}
function starsRow(v) {
  const full = Math.round((v || 0) * 2) / 2;
  let s = '<span class="ld-stars">';
  for (let i = 1; i <= 5; i++) s += `<i class="${full >= i ? 'on' : full >= i - 0.5 ? 'half' : ''}">${ICON.star}</i>`;
  return s + '</span>';
}

/** Bon: je Seife die Sorten als Farbbalken mit Prozent (die genaue Vorgabe zum Wunsch). */
function bonHtml(o) {
  const items = o.items || [o];
  return items.map((it, k) => {
    const bar = it.mix.map((m) => `<i style="flex:${m.pct};background:${soapCss(m.soap)}"></i>`).join('');
    const lab = it.mix.map((m) => `<span><i style="background:${soapCss(m.soap)}"></i>${rich(m.soap.name)} <b>${m.pct}&nbsp;%</b></span>`).join('');
    const ext = [];
    if (it.shape && it.shape.id !== 'klassisch') ext.push(rich(it.shape.name));
    if (it.additive) ext.push(rich(it.additive.name));
    if (it.lux) ext.push(rich(it.lux.badge || it.lux.soap.name));
    const cutTag = k === items.length - 1 && o.cut ? `<span class="ld-bon-cut">${ICON.knife}${o.cut.need}× glatt <b>+${o.cut.pay}</b>${ICON.coin} +1${ICON.star}</span>` : '';
    return `<div class="ld-bon-row">${items.length > 1 ? `<em>${k + 1}</em>` : ''}<div class="ld-bon-mix"><div class="ld-bon-bar">${bar}</div><div class="ld-bon-lab">${lab}${ext.length ? `<span class="x">+ ${ext.join(' · ')}</span>` : ''}${cutTag}</div></div></div>`;
  }).join('');
}

export function mountLaden(ctx) {
  const { start, getCoins, board, rooms, nav } = ctx;
  const root = h('div', 'laden');
  root.id = 'laden-view';
  root.setAttribute('aria-label', 'Laden');
  root.innerHTML = `
    <div class="ld-stage" aria-hidden="true">
      <div class="ld-bg"></div><div class="ld-bg ld-bg2"></div>
      <div class="ld-cust"><img alt=""><img class="ld-mood" alt=""></div>
      <div class="ld-front"></div>
      <div class="ld-glow"></div>
    </div>
    <div class="ld-hud">
      <button class="ld-pill ld-day" id="ld-day" type="button"></button>
      <span class="ld-pill ld-coins" id="ld-coins"></span>
      <button class="ld-pill ld-starbank" id="ld-starbank" type="button" aria-label="Laden herrichten"></button>
      <button class="ld-gear" id="ld-gear" type="button" aria-label="Einstellungen">${ICON.gear}</button>
    </div>
    <div class="ld-bubble" id="ld-bubble" role="status">
      <div class="ld-who" id="ld-who"></div>
      <p class="ld-say" id="ld-say"></p>
    </div>
    <div class="ld-queue" id="ld-queue"></div>
    <div class="ld-counter">
      <div class="ld-bon" id="ld-bon"></div>
      <div class="ld-cta"><button class="btn go ld-accept" id="ld-accept" type="button"></button><span class="ld-pay" id="ld-pay"></span></div>
      <nav class="ld-nav" id="ld-nav" aria-label="Räume">
        <button type="button" data-go="shelf"><span>🧼</span>Regal</button>
        <button type="button" data-go="kitchen"><span>🔪</span>Küche</button>
        <button type="button" data-go="pack"><span>🎁</span>Theke</button>
        <button type="button" data-go="lab"><span>⚗️</span>Labor</button>
        <button type="button" data-go="fix"><span>🔨</span>Herrichten</button>
        <button type="button" data-go="book"><span>📖</span>Kunden</button>
        <button type="button" data-go="col"><span>✨</span>Sammlung</button>
      </nav>
    </div>
    <div class="ld-panel" id="ld-panel" hidden></div>`;
  start.appendChild(root);

  const stage = root.querySelector('.ld-stage');
  const bg1 = root.querySelector('.ld-bg'), bg2 = root.querySelector('.ld-bg2'), front = root.querySelector('.ld-front');
  const cust = root.querySelector('.ld-cust'), custImg = cust.querySelector('img'), moodImg = cust.querySelector('.ld-mood');
  let shownCh = 0, shownWho = null, sel = 0, reacting = null, reactAt = 0, reactT = 0, waitT = 0, after = [];

  function setChapter(ch, animate) {
    if (ch === shownCh) return;
    const url = `url(${BG[ch]})`;
    if (animate && shownCh) {
      bg2.style.backgroundImage = url; bg2.classList.add('on');
      setTimeout(() => { bg1.style.backgroundImage = url; bg2.classList.remove('on'); front.style.backgroundImage = url; stage.style.setProperty('--counter', `${COUNTER[ch] * 100}%`); }, 1300);
    } else {
      bg1.style.backgroundImage = url; front.style.backgroundImage = url;
      stage.style.setProperty('--counter', `${COUNTER[ch] * 100}%`);
    }
    shownCh = ch;
  }

  /** Kundin wechseln: alte geht, neue kommt durch die Tür (Glocke). */
  function showCustomer(name, { enter = true } = {}) {
    if (name === shownWho) return;
    shownWho = name;
    const url = faceOf(name);
    if (!name || !url) { cust.classList.remove('in'); cust.classList.add('gone'); return; }
    cust.classList.remove('in', 'happy', 'sad');
    cust.classList.add('gone');
    moodImg.classList.remove('on');
    // SS-38: onload sofort lösen und src nur bei Bedarf setzen. Vorher setzte go() die src erneut,
    // das löste wieder onload -> go() aus: Endlosschleife (Bild-Ladeereignisse + je 6 Oszillatoren der
    // Glocke pro Durchlauf) – der Speicher wuchs um ~300 MB/s, iOS beendete den Tab („Absturz“).
    const go = () => {
      custImg.onload = null;
      if (shownWho !== name) return;
      if (custImg.getAttribute('src') !== url) custImg.src = url;
      custImg.alt = name;
      void cust.offsetWidth;
      cust.classList.remove('gone');
      cust.classList.add('in');
      if (enter) { try { sndBell(0.8); } catch { /* optional */ } }
    };
    if (custImg.complete && custImg.src === url) go(); else { custImg.onload = go; custImg.src = url; if (custImg.complete) go(); }
  }

  function queue() {
    const st = board();
    return st.orders.map((o, i) => (o ? { o, i } : null)).filter(Boolean);
  }

  function say(whoName, text, extra = '') {
    const fr = whoName ? friendState(whoName) : null;
    $('ld-who').innerHTML = whoName ? `<b>${rich(whoName)}</b>${hearts(fr.hearts || 0)}${extra}` : '';
    $('ld-say').innerHTML = text;
    const b = $('ld-bubble');
    b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  }

  function setCta(label, fn, { alt = false, pay = '' } = {}) {
    const b = $('ld-accept');
    b.hidden = !label;
    b.textContent = label || '';
    b.classList.toggle('go', !alt);
    b.onclick = fn ? (e) => { e.stopPropagation(); fn(); } : null;
    $('ld-pay').innerHTML = pay;
  }

  function hud() {
    const d = shop.dayInfo();
    $('ld-day').innerHTML = `Tag ${d.day}<small>${Math.min(d.served, d.need)}/${d.need} Kunden</small>`;
    $('ld-coins').innerHTML = `${ICON.coin}<b>${getCoins()}</b>`;
    $('ld-starbank').innerHTML = `${ICON.star}<b>${shop.stars()}</b>`;
    const cheapest = shop.PROJECTS.filter((p) => p.ch === shop.chapter() && !shop.projectDone(p.id)).sort((a, b) => a.cost - b.cost)[0];
    $('ld-starbank').classList.toggle('ready', cheapest ? shop.stars() >= cheapest.cost : shop.chapter() >= 4 && shop.stars() >= shop.masterInfo().cost);
    const labBtn = root.querySelector('[data-go="lab"]');
    labBtn.hidden = !labVisible();
    const pack = root.querySelector('[data-go="pack"]');
    pack.classList.toggle('dot', !!(rooms.packReady && rooms.packReady()));
    root.querySelector('[data-go="fix"]').classList.toggle('dot', $('ld-starbank').classList.contains('ready'));
  }

  // ---------- Hauptdarstellung ----------
  function render() {
    setChapter(shop.chapter(), false);
    hud();
    const g = window.__game;
    if (!g) return;
    if (reacting) return;   // Übergabe läuft
    if (g.lastServed) { react(g.lastServed); return; }
    const panel = $('ld-panel');
    if (!panel.hidden && panel.dataset.kind) return;   // Feierabend, Herrichten oder Kapitel-Feier offen
    const st = board();
    const o = st.active;
    if (o) {
      // Auftrag läuft: Kundin wartet, Knopf führt in den richtigen Raum
      showCustomer(o.customer, { enter: false });
      $('ld-bon').innerHTML = bonHtml(o);
      $('ld-queue').innerHTML = '';
      if (rooms.packReady()) { say(o.customer, waitText(o, 'pack')); setCta('Zur Theke', () => nav('pack')); }
      else if (rooms.needsSoaps()) { say(o.customer, waitText(o, 'shelf')); setCta('Zum Regal', () => nav('shelf')); }
      else { say(o.customer, waitText(o, 'kitchen')); setCta('Weiter in der Küche', () => nav('kitchen')); }
      return;
    }
    const d = shop.dayInfo();
    if (d.over) { evening(); return; }
    const q = queue();
    if (!q.length) {
      showCustomer(null);
      $('ld-bon').innerHTML = '';
      $('ld-queue').innerHTML = '';
      say(null, '<i>Gleich klingelt die Ladenglocke …</i>');
      setCta('', null);
      clearTimeout(waitT);
      const poll = () => { if (!isOpen() || reacting) return; if (queue().length) render(); else waitT = setTimeout(poll, 700); };
      waitT = setTimeout(poll, 700);
      return;
    }
    if (sel >= q.length) sel = 0;
    const cur = q[sel];
    showCustomer(cur.o.customer);
    const kind = cur.o.kind && KIND_META[cur.o.kind];
    say(cur.o.customer, wishText(cur.o), kind ? `<span class="ld-kind k-${cur.o.kind}">${rich(kind.short)}</span>` : '');
    $('ld-bon').innerHTML = bonHtml(cur.o);
    // weitere Wartende (antippen = vorziehen)
    const tutOn = window.__tutorial && window.__tutorial.active;
    $('ld-queue').innerHTML = q.length > 1 && !tutOn ? `<small>wartet</small>` + q.map((x, k) => (k === sel ? '' : `<button type="button" class="ld-q" data-k="${k}" aria-label="${x.o.customer} vorziehen"><img src="${faceOf(x.o.customer) || ''}" alt=""></button>`)).join('') : '';
    for (const b of $('ld-queue').querySelectorAll('.ld-q')) b.onclick = (e) => { e.stopPropagation(); sel = +b.dataset.k; shownWho = null; render(); };
    setCta('Gern!', () => {
      const s2 = board();
      if (!s2.canAccept) return;
      haptic(10);
      s2.accept(cur.i);
      sel = 0;
      nav('shelf');
    }, { pay: `<small>bis</small>${ICON.coin}<b>${Math.round((cur.o.total || cur.o.reward) * 1.25 * (1 + shop.bonusPct())) + (cur.o.cut ? cur.o.cut.pay : 0)}</b>` });
  }

  /** Kleine Herzen steigen über dem Kopf der Kundin auf (Freude). */
  function floatHearts(n) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < n; i++) {
      const e = h('i', 'ld-heart', '♥');
      e.style.left = `${(i % 2 ? 60 : 28) + Math.random() * 12}%`;
      e.style.setProperty('--dx', `${(Math.random() - 0.5) * 60}px`);
      e.style.animationDelay = `${i * 0.12}s`;
      e.style.fontSize = `${22 + Math.random() * 14}px`;
      stage.appendChild(e);
      setTimeout(() => e.remove(), 2200 + i * 120);
    }
  }

  // ---------- Übergabe: Reaktion, Sterne fliegen in die Sternenkasse ----------
  function react(info) {
    const g = window.__game;
    reacting = info;
    reactAt = performance.now();
    g.lastServed = null;
    shownWho = null;
    showCustomer(info.customer, { enter: false });
    const st = info.stars || 0;
    const mood = st < 2.75 ? 'sad' : 'happy';
    // Gesichtsausdruck: kurz „Paket anschauen“, dann Freude (Hüpfen + Herzen) oder Enttäuschung (eigenes Bild)
    setTimeout(() => {
      if (reacting !== info) return;
      cust.classList.add(mood);
      if (mood === 'sad') { const sw = h('i', 'ld-sigh', '💧'); stage.appendChild(sw); setTimeout(() => sw.remove(), 2600); const u = faceOf(info.customer, 'sad'); if (u) { moodImg.onload = () => moodImg.classList.add('on'); moodImg.src = u; if (moodImg.complete) moodImg.classList.add('on'); } }
      else floatHearts(st >= 4.5 ? 9 : 6);
    }, 380);
    // kompakte Aufschlüsselung: erst was fehlte, dann Boni (max. 3 Zeilen) + Lohn
    const rows = (info.rows || []).filter((r) => r.cls === 'bad' || (r.cls === 'good' && /\+|Herzen|Probe|Dankeschön/.test(r.value) && !/%/.test(r.value)));
    const prio = (r) => (r.cls === 'bad' ? 0 : /Schnittwunsch/.test(r.label) ? 1 : /Herzen|Dankeschön/.test(r.value + r.label) ? 2 : 3);
    rows.sort((a, b) => prio(a) - prio(b));
    const list = rows.slice(0, 3).map((r) => `<li class="${r.cls}"><span>${rich(r.label)}</span><b>${rich(String(r.value).replace(/\s*🪙/g, '').replace(/^(\d+) % \/ (\d+) %$/, '$1 % statt $2 %'))}${/🪙/.test(r.value) ? ICON.coin : ''}</b></li>`).join('');
    say(info.customer, `${rich(thanksText(info.customer, st, info.seed || 0))}<span class="ld-react">${starsRow(st)}<span class="ld-gain">+${info.gained || 0} ${ICON.star}</span></span>`
      + `<ul class="ld-rows">${list}<li class="sum"><span>Lohn</span><b>+${info.coins || 0}${ICON.coin}</b></li></ul>`);
    $('ld-bon').innerHTML = '';
    $('ld-queue').innerHTML = '';
    const n = Math.round(st);
    for (let i = 0; i < n; i++) setTimeout(() => { try { sndStar(i, 0); } catch { /* */ } }, 250 + i * 110);
    try { fx.sparkle($('ld-bubble'), 10 + n * 3); } catch { /* optional */ }
    const done = () => {
      clearTimeout(reactT);
      if (reacting !== info) return;
      reacting = null;
      const q = after; after = [];
      setTimeout(() => q.forEach((f) => { try { f(); } catch (e) { console.warn(e); } }), 380);
      cust.classList.remove('in', 'happy', 'sad'); cust.classList.add('gone');
      setTimeout(() => moodImg.classList.remove('on'), 340);
      shownWho = null;
      setTimeout(() => render(), 420);
    };
    setCta('Auf Wiedersehen!', done, { alt: true });
    reactT = setTimeout(done, list ? 5600 : 4600);
  }

  // ---------- Feierabend ----------
  function evening() {
    const d = shop.dayInfo();
    showCustomer(null);
    $('ld-bon').innerHTML = ''; $('ld-queue').innerHTML = '';
    say(null, '');
    setCta('', null);
    const p = $('ld-panel');
    p.dataset.kind = 'evening';
    p.hidden = false;
    p.innerHTML = `<div class="ld-card"><h2>Feierabend!</h2><p class="ld-sub">Tag ${d.day} geschafft</p>
      <div class="ld-sum"><div><b>${d.served}</b><small>Kunden</small></div><div>${ICON.coin}<b>+${d.coins}</b><small>Münzen</small></div><div>${ICON.star}<b>+${d.stars}</b><small>Sterne</small></div></div>
      ${d.best ? `<div class="ld-best">Beste Note heute ${starsRow(d.best)}</div>` : ''}
      ${shop.zenDone() ? '' : `<button class="ld-zen" type="button"><b>✂ Schnitzblock ›</b><small>Ein ruhiger Block zum Abschalten · kleine Belohnung</small></button>`}<div class="ld-card-btns"><button class="btn ld-fix" type="button">Laden herrichten</button><button class="btn go ld-next" type="button">Tag ${d.day + 1} beginnen</button></div></div>`;
    try { sndFanfare(); } catch { /* */ }
    p.querySelector('.ld-fix').onclick = () => openFix(true);
    const zb = p.querySelector('.ld-zen');
    if (zb) zb.onclick = () => {
      const g = window.__game;
      if (!g || !g.startZen()) return;
      closePanel();
      if (window.__menu && window.__menu.hide) window.__menu.hide();
    };
    p.querySelector('.ld-next').onclick = () => { shop.nextDay(); closePanel(); toastDay(); render(); };
  }
  function toastDay() {
    const d = shop.dayInfo();
    ctx.toast(`Tag ${d.day}: Die Schaumkrone öffnet – heute kommen ${d.need} Kunden`);
  }

  // ---------- Meisterladen (nach Kapitel 4) ----------
  function masterHtml() {
    const m = shop.masterInfo(), can = shop.stars() >= m.cost;
    return `<p class="ld-final">Alles hergerichtet – Oma Lina ist stolz! Jede Bestellung bringt den vollen Laden-Bonus.</p>
      <div class="ld-master"><div class="ld-eyebrow">Meisterladen · ${m.level} ${m.level === 1 ? 'Fest' : 'Feste'} gefeiert</div>
      <button class="ld-proj ld-fest${can ? ' can' : ''}" type="button"><span class="pi">${m.next.icon}</span><span class="pn">Ladenfest: ${rich(m.next.name)}<small>${rich(m.next.line)}</small></span><span class="pc">${ICON.star}<b>${m.cost}</b></span></button>
      <small class="ld-master-note">Jedes Fest bringt ${m.coins} Münzen – danach kommt die nächste Jahreszeit.</small></div>`;
  }

  // ---------- Laden herrichten ----------
  function openFix(fromEvening = false) {
    const p = $('ld-panel');
    p.dataset.kind = 'fix';
    p.dataset.back = fromEvening ? 'evening' : '';
    p.hidden = false;
    const ch = shop.chapter();
    const C = shop.CHAPTERS[ch - 1];
    const list = shop.PROJECTS.filter((x) => x.ch === ch);
    const doneN = list.filter((x) => shop.projectDone(x.id)).length;
    p.innerHTML = `<div class="ld-card ld-fixcard"><button class="x-btn ld-x" type="button" aria-label="Schließen">${ICON.close}</button>
      <div class="ld-eyebrow">Kapitel ${Math.min(ch, 4)} von 4</div><h2>${rich(C.title)}</h2><p class="ld-sub">${rich(C.line)}</p>
      <div class="ld-bank">${ICON.star}<b>${shop.stars()}</b> Sterne · Laden-Bonus <b>+${Math.round(shop.bonusPct() * 100)}&nbsp;%</b> Lohn</div>
      ${ch < 4 ? `<div class="ld-chbar"><i style="width:${Math.round(doneN / list.length * 100)}%"></i><em>${doneN}/${list.length} bis Kapitel ${ch + 1}</em></div>` : ''}
      <div class="ld-projects">${ch < 4 ? list.map((x) => {
        const done = shop.projectDone(x.id), can = shop.stars() >= x.cost;
        return `<button class="ld-proj${done ? ' done' : can ? ' can' : ''}" data-id="${x.id}" type="button" ${done ? 'disabled' : ''}><span class="pi">${x.icon}</span><span class="pn">${rich(x.name)}</span><span class="pc">${done ? ICON.check : `${ICON.star}<b>${x.cost}</b>`}</span></button>`;
      }).join('') : masterHtml()}</div>
      <div class="ld-card-btns"><button class="btn ld-close" type="button">${fromEvening ? 'Zurück' : 'Fertig'}</button></div></div>`;
    p.querySelector('.ld-x').onclick = closeFix;
    const fest = p.querySelector('.ld-fest');
    if (fest) fest.onclick = () => {
      const r = shop.buyMaster();
      if (!r.ok) { fest.classList.remove('nope'); void fest.offsetWidth; fest.classList.add('nope'); try { sndBuzz(); } catch { /* */ } ctx.toast('Noch nicht genug Sterne – zufriedene Kunden bringen mehr'); return; }
      const g = window.__game;
      if (g) { g.coins += r.coins; save.coins = g.coins; if (g.ui && g.ui.setCoins) g.ui.setCoins(g.coins, true); }
      try { sndFanfare(); haptic(14); fx.sparkle(fest, 30); } catch { /* */ }
      floatHearts(8);
      ctx.toast(`${r.season.icon} ${r.season.name}! Die ganze Gasse feiert mit · +${r.coins} Münzen`);
      hud(); openFix(fromEvening);
    };
    p.querySelector('.ld-close').onclick = closeFix;
    for (const b of p.querySelectorAll('.ld-proj:not(.done):not(.ld-fest)')) {
      b.onclick = () => {
        const r = shop.buyProject(b.dataset.id);
        if (!r.ok) {
          b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope');
          try { sndBuzz(); } catch { /* */ }
          ctx.toast(r.why === 'stars' ? 'Noch nicht genug Sterne – zufriedene Kunden bringen mehr' : 'Erst das aktuelle Kapitel fertig machen');
          return;
        }
        try { sndUnlock(); haptic(14); } catch { /* */ }
        try { fx.sparkle(b, 16); } catch { /* */ }
        hud();
        if (r.chapterUp) {
          setChapter(r.chapterUp, true);
          setTimeout(() => chapterParty(r.chapterUp, fromEvening), 400);
        } else openFix(fromEvening);
      };
    }
    sndOpen();
  }
  function chapterParty(ch, fromEvening) {
    const p = $('ld-panel');
    const C = shop.CHAPTERS[ch - 1];
    p.dataset.kind = 'party';
    clearTimeout(waitT); shownWho = null; custImg.onload = null;
    cust.classList.remove('in', 'happy', 'sad'); cust.classList.add('gone');   // neuer Laden soll frei zu sehen sein
    const finale = ch === 4;
    p.innerHTML = finale
      ? `<div class="ld-card ld-party ld-finale"><div class="ld-eyebrow">Große Eröffnung</div><h2>${rich(C.title)}</h2>
        <p class="ld-sub">Alle Projekte geschafft · voller Laden-Bonus auf jeden Auftrag</p>
        <div class="ld-card-btns"><button class="btn go" type="button">Danke, Oma!</button></div></div>`
      : `<div class="ld-card ld-party"><div class="ld-eyebrow">Neues Kapitel</div><h2>${rich(C.title)}</h2><p class="ld-sub">${rich(C.line)}</p>
      <div class="ld-card-btns"><button class="btn go" type="button">Wunderbar!</button></div></div>`;
    root.classList.toggle('finale', finale);
    if (finale) {
      $('ld-say').innerHTML = ''; $('ld-who').innerHTML = '';
      // Oma Lina kommt zur Eröffnung durch die Tür – Glocke, Herzen, Funkeln
      setTimeout(() => {
        const lina = faceOf('Frieda');
        if (!lina) return;
        custImg.src = lina; custImg.alt = 'Oma Lina';
        $('ld-who').innerHTML = '<b>Oma Lina</b>';
        $('ld-say').innerHTML = 'Kind, schau dich um – so hat die Schaumkrone nicht mal zu meiner Zeit geglänzt. Der Laden gehört jetzt ganz dir. Ich bin so stolz!';
        const b = $('ld-bubble'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
        void cust.offsetWidth; cust.classList.remove('gone'); cust.classList.add('in', 'happy');
        try { sndBell(1); } catch { /* */ }
        floatHearts(9);
        for (let i = 0; i < 4; i++) setTimeout(() => { try { fx.sparkle(stage, 24); } catch { /* */ } }, 300 + i * 450);
      }, 900);
    }
    p.classList.add('see');
    try { sndFanfare(); fx.sparkle(p.querySelector('.ld-card'), 30); } catch { /* */ }
    shop.markChapterSeen(ch);
    p.querySelector('.btn').onclick = () => { p.classList.remove('see'); if (finale) { root.classList.remove('finale'); cust.classList.remove('in', 'happy'); cust.classList.add('gone'); shownWho = null; } if (fromEvening) evening(); else closePanel(); render(); };
  }
  function closeFix() {
    const p = $('ld-panel');
    if (p.dataset.back === 'evening') { evening(); return; }
    closePanel(); render();
  }
  function closePanel() { const p = $('ld-panel'); p.hidden = true; p.innerHTML = ''; p.dataset.kind = ''; p.classList.remove('see'); }

  // ---------- Leiste ----------
  for (const b of root.querySelectorAll('.ld-nav button')) {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = b.dataset.go;
      if (t === 'fix') { openFix(false); return; }
      if (t === 'lab' && !labVisible()) { ctx.toast(`Das Labor öffnet ab Stufe ${LAB_MIN_LEVEL}`); return; }
      nav(t);
    });
  }
  $('ld-starbank').onclick = () => openFix(false);
  $('ld-day').onclick = () => { const d = shop.dayInfo(); ctx.toast(`Tag ${d.day}: ${Math.min(d.served, d.need)} von ${d.need} Kunden bedient – dann ist Feierabend`); };
  $('ld-gear').onclick = () => ctx.settings();
  // Antippen der Bühne während der Übergabe = weiter
  // Antippen überspringt die Reaktion – aber nicht der Tipp, der gerade erst aus der Küche hierher geführt hat
  stage.addEventListener('click', () => { if (reacting && performance.now() - reactAt > 1200) $('ld-accept').click(); });

  function isOpen() { return start.classList.contains('open') && start.classList.contains('home') && !start.classList.contains('orders') && !start.classList.contains('shelf') && !start.classList.contains('lab'); }

  return {
    render, openFix,
    /** Etwas (z. B. Stufenfeier) erst nach der Übergabe-Reaktion zeigen. */
    afterReaction(fn) { if (reacting || (window.__game && window.__game.lastServed)) after.push(fn); else fn(); },
    get reacting() { return !!reacting; },
    debug: { shop, faceOf },
  };
}
