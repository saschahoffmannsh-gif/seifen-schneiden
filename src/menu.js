// Startbildschirm (Spielen / Fortsetzen / Neu beginnen), Einstellungen (Ton, Fortschritt zurücksetzen),
// Sammlung (wie viel schon freigeschaltet ist) und Pause-Menü über den Knopf oben links.
// Hinter dem Startbildschirm laufen 3D-Seifen (startscene.js) – nur solange er offen ist.
import { ICON, rich } from './icons.js';
import { moodHtml } from './ui.js';
import { sound } from './sound.js';
import { save } from './save.js';
import { progressInfo } from './progress.js';
import { PACKAGE_TYPES } from './decor.js';
import { DECO_ITEMS } from './decoItems.js';
import { ADDITIVES } from './additives.js';
import { SOAP_SHAPES } from './shapes.js';
import { sndWood, sndOpen } from './audio.js';
import { createStartScene } from './startscene.js';
import icoOrders from './assets/home/orders.webp';
import icoShelf from './assets/home/shelf.webp';
import icoKitchen from './assets/home/kitchen.webp';
import icoPack from './assets/home/pack.webp';
import icoLab from './assets/home/lab.webp';
const HOME_ICONS = { orders: icoOrders, shelf: icoShelf, kitchen: icoKitchen, pack: icoPack, lab: icoLab };
import { avatarStyle } from './avatars.js';
import { listFriends, friendState, prefHints, getCustomer, KIND_META, patienceScale } from './customers.js';
import { dailyProgress } from './daily.js';
import { patienceTiming } from './challenge.js';
import { soapCss } from './cabinet.js';
import { mountApothecary } from './apothecary.js';
import { shapeIconURL, DEFAULT_SHAPE } from './shapes.js';
import { LUXURY_SOAPS, samplesOf, labVisible, LAB_MIN_LEVEL } from './luxury.js';
import { mountLabRoom } from './labRoom.js';
import { mountLaden } from './laden.js';
// Kunden-Porträts (4×4-Blatt, generiert): Name -> Zelle
const CARD_COLORS = ['c-mint', 'c-sun', 'c-lilac', 'c-peach', 'c-sky'];
const KIND_ICON = { gift: 'gift', rush: 'bolt', bulk: 'crate' };

function heartsHtml(n, max = 5) {
  const h = Math.max(0, Math.min(max, n | 0));
  let s = '<span class="oc-hearts" aria-label="' + h + ' von ' + max + ' Herzen">';
  for (let i = 0; i < max; i++) s += ICON.heart.replace('<svg class="ic"', '<svg class="ic' + (i < h ? ' on' : '') + '"');
  return s + '</span>';
}

const SAVE_KEY = 'seifen-save-v1';
const $ = (id) => document.getElementById(id);

function hasProgress() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    return !!d && (d.coins > 0 || (d.sortXp > 0) || (d.unlocked && d.unlocked.length > 0) || (d.stock && Object.keys(d.stock).length > 0));
  } catch { return false; }
}

function openModal(id) { const m = $(id); m.classList.add('open'); sndOpen(); }
function closeModal(id) { $(id).classList.remove('open'); }

export function createMenu({ getCoins, board = null, rooms = null }) {
  const start = $('start');
  let started = false, openedAt = 0, stopT = 0, apo = null, laden = null, bookFromLaden = false;
  const scene3d = createStartScene($('st-canvas'));

  function refreshStart() {
    const prog = hasProgress();
    const word = started ? 'Zurück in den Laden' : 'Laden aufschließen';
    slide.txt.textContent = word;
    slide.el.setAttribute('aria-label', word);
    $('start-new').style.display = prog && !started ? '' : 'none';
    const p = $('st-progress');
    if (prog || started) {
      const n = PACKAGE_TYPES.filter((t) => t.unlocked).length + DECO_ITEMS.filter((t) => t.unlocked).length + ADDITIVES.filter((t) => t.unlocked).length + SOAP_SHAPES.filter((t) => t.unlocked).length + LUXURY_SOAPS.filter((t) => t.unlocked).length;
      p.innerHTML = `<span class="chip">${ICON.coin}<b>${getCoins()}</b></span><span class="chip-sep"></span><span class="chip">${ICON.sparkle}<b>${n}</b>&nbsp;freigeschaltet</span>`;
      p.style.display = '';
    } else p.style.display = 'none';
    // Hauptmenü: Fortschrittsleiste (Münzen links, Freigeschaltetes als Leiste bis zum Stern)
    const lists = [PACKAGE_TYPES, DECO_ITEMS, ADDITIVES, SOAP_SHAPES];
    const un = lists.reduce((a, l) => a + l.filter((t) => t.unlocked).length, 0), all = lists.reduce((a, l) => a + l.length, 0);
    // Shop-Bewertung (Durchschnitt der abgeschlossenen Bestellungen, 1–5 Sterne)
    const rt = save.rating, starRow = ICON.star.repeat(5);
    $('home-rating').innerHTML = `<span class="hr-stars" aria-hidden="true"><span class="hr-off">${starRow}</span><span class="hr-on" style="width:${(rt.avg / 5 * 100).toFixed(1)}%">${starRow}</span></span>`
      + (rt.n ? `<b>${rt.avg.toFixed(1).replace('.', ',')}</b><span class="hr-txt">Shop-Bewertung<small>${rt.n} ${rt.n === 1 ? 'Bewertung' : 'Bewertungen'}</small></span>`
        : '<span class="hr-txt one">Noch keine Bewertung</span>');
    $('home-rating').setAttribute('aria-label', rt.n ? `Shop-Bewertung ${rt.avg.toFixed(1)} von 5 Sternen aus ${rt.n} Bewertungen` : 'Noch keine Shop-Bewertung');
    const pr = progressInfo();
    const pct = pr.maxed ? 100 : Math.max(6, Math.round((pr.need ? pr.into / pr.need : 1) * 100));
    const xpLabel = pr.maxed ? 'Max' : `${pr.into}/${pr.need}`;
    $('home-bar').innerHTML = `<span class="hb-coin">${ICON.coin}<b>${getCoins()}</b></span><span class="hb-lvl" title="Stufe ${pr.level}">${pr.level}</span><span class="hb-track"><i style="width:${pct}%"></i><em>${xpLabel}</em></span>`;
    $('home-bar').setAttribute('aria-label', pr.maxed
      ? `Stufe ${pr.level}, höchste Stufe, ${getCoins()} Münzen, ${pr.unlocked} von ${pr.total} Sorten`
      : `Stufe ${pr.level}, ${pr.into} von ${pr.need} Erfahrung, ${getCoins()} Münzen, ${pr.unlocked} von ${pr.total} Sorten`);
    packBadge();
    shelfBadge();
    labTile();
    renderGoals();
    placeSoaps();
    if (laden && start.classList.contains('home') && !start.classList.contains('orders') && !start.classList.contains('shelf') && !start.classList.contains('lab')) laden.render();
  }
  // 3D-Seifen mittig in den freien Raum zwischen Wortmarke und Menü setzen
  function placeSoaps() {
    const lg = start.querySelector('.tagline').getBoundingClientRect(), mn = start.querySelector('.st-menu > :not([style*="none"])').getBoundingClientRect();
    const h = window.innerHeight || 1;
    if (!lg.height || !mn.height) return;
    scene3d.layout(((lg.bottom + mn.top) / 2) / h, Math.max(0.12, (mn.top - lg.bottom) / h));
    $('st-canvas').style.setProperty('--fade-y', `${Math.round(mn.top)}px`);   // Schale läuft unten zum Regler hin aus
  }
  window.addEventListener('resize', () => { if (start.classList.contains('open')) placeSoaps(); });
  // Safe-Area/Schriften können das Layout nach dem ersten Messen verschieben -> neu einpassen
  if (window.ResizeObserver) new ResizeObserver(() => { if (start.classList.contains('open')) placeSoaps(); }).observe(start.querySelector('.st-inner'));
  window.addEventListener('load', () => { if (start.classList.contains('open')) placeSoaps(); });

  // ---------- Schieberegler (wie früher „Zum Entsperren schieben“): Fortschritt = Schnitttiefe ----------
  const slide = (() => {
    const el = $('start-play'), knob = el.querySelector('.sg-knob'), fill = el.querySelector('.sg-fill'), txt = el.querySelector('.sg-txt');
    knob.innerHTML = ICON.play;
    let p = 0, drag = null, anim = 0, busy = false;
    const range = () => Math.max(1, el.clientWidth - knob.offsetWidth - 2 * knob.offsetLeft);
    function set(v) {
      p = Math.max(0, Math.min(1, v));
      const x = p * range();
      knob.style.transform = `translateX(${x}px)`;
      fill.style.width = `${x + knob.offsetWidth + knob.offsetLeft}px`;
      txt.style.opacity = String(Math.max(0, 1 - p * 2.4));
      el.setAttribute('aria-valuenow', String(Math.round(p * 100)));
      scene3d.setCut(p);
    }
    function animateTo(v, ms, ease, done) {
      cancelAnimationFrame(anim);
      const p0 = p, t0 = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        set(p0 + (v - p0) * ease(t));
        if (t < 1) anim = requestAnimationFrame(tick); else if (done) done();
      };
      anim = requestAnimationFrame(tick);
    }
    const easeOut = (t) => 1 - (1 - t) ** 3;
    const springBack = (t) => 1 - (1 - t) ** 3 * Math.cos(t * 4.2);   // federt kurz nach (über das Ziel hinaus)
    function complete() {
      busy = true; el.classList.add('done');
      animateTo(1, 110, easeOut, () => {
        scene3d.finish();
        setTimeout(() => { goHome(); if (window.__tutorial && window.__tutorial.onHome) window.__tutorial.onHome(); }, 750);
      });
    }
    el.addEventListener('pointerdown', (e) => {
      if (busy || drag) return;
      const kr = knob.getBoundingClientRect();
      if (e.clientX > kr.right + 16) {   // SS-37: Tipp irgendwo auf den Knopf -> Messer fährt selbst durch
        busy = true;
        animateTo(1, 620, (t) => t * t * (3 - 2 * t), () => { busy = false; complete(); });
        e.preventDefault();
        return;
      }
      cancelAnimationFrame(anim);
      drag = { id: e.pointerId, x0: e.clientX - p * range() };
      el.setPointerCapture(e.pointerId);
      el.classList.add('drag');
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      set((e.clientX - drag.x0) / range());
    });
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null; el.classList.remove('drag');
      if (p >= 0.94) complete();
      else animateTo(0, 520, springBack);   // vor dem Ende losgelassen: Griff federt zurück, Messer hebt sich
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', (e) => {
      if (busy || !['Enter', ' ', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      animateTo(1, 650, (t) => t * t * (3 - 2 * t), complete);
    });
    return {
      el, txt,
      reset() { cancelAnimationFrame(anim); drag = null; busy = false; el.classList.remove('done', 'drag'); set(0); },
      get busy() { return busy; },
    };
  })();

  // Hauptmenü (nach dem Schieben bzw. aus dem Spiel): Werkstatt-Hintergrund, 2×2 Kacheln; 3D-Szene aus
  let homeT = 0;
  function goHome() {
    start.classList.add('home');
    refreshStart();
    clearTimeout(homeT);
    homeT = setTimeout(() => { if (start.classList.contains('home')) scene3d.stop(); }, 700);
  }
  apo = mountApothecary($('shelf-canvas'), () => rooms && rooms.shelfContents ? rooms.shelfContents() : null, {
    onLocked: (soap) => {
      if (soap && soap.lux && rooms && rooms.offerLux) rooms.offerLux(soap);
      else if (rooms && rooms.offerSort) rooms.offerSort(soap);
    },
    onLuxLocked: (soap) => { if (rooms && rooms.offerLux) rooms.offerLux(soap); },
    // alle gesuchten Seifen gewählt -> Stücke nehmen und direkt in die Küche (Ausnahme vom Rückweg ins Menü)
    onPicked: () => {
      if (!rooms || !rooms.takeSoaps()) return;
      start.classList.remove('shelf'); apo.stop();
      rooms.enterKitchen(); hide();
    },
  });
  window.__apothecary = apo;
  // SS-36: Labor (eigene Kachel ab Stufe 5); stellt Luxus-Proben für das Verpacken her
  const labRoomApi = mountLabRoom({
    getCoins,
    make: (soap) => (rooms && rooms.labMake ? rooms.labMake(soap) : { ok: false }),
    offerLux: (soap) => { if (rooms && rooms.offerLux) rooms.offerLux(soap); },
  });
  window.__labRoom = labRoomApi;
  for (const b of start.querySelectorAll('.tile')) {
    const img = b.querySelector('img');
    if (img && HOME_ICONS[b.dataset.tile]) img.src = HOME_ICONS[b.dataset.tile];
    b.addEventListener('click', () => {
      b.classList.remove('wob'); void b.offsetWidth; b.classList.add('wob');   // kleiner Wackler (noch ohne eigene Seite)
      const t = b.dataset.tile;
      if (t === 'kitchen') setTimeout(() => {
        if (!start.classList.contains('open')) return;
        if (rooms && rooms.needsOrder()) { toast('Erst unter „Bestellungen“ eine Bestellung wählen'); return; }
        if (rooms && rooms.needsSoaps()) { toast('Erst im Seifenregal die Seifen wählen'); return; }
        rooms && rooms.enterKitchen(); hide();
      }, 320);
      if (t === 'orders' && board) setTimeout(openOrders, 220);
      if (t === 'shelf') setTimeout(openShelf, 220);
      if (t === 'lab') setTimeout(() => {
        if (!start.classList.contains('open')) return;
        if (!labVisible()) { toast(`Das Labor öffnet ab Stufe ${LAB_MIN_LEVEL}`); return; }
        openLab();
      }, 220);
      if (t === 'pack' && rooms) setTimeout(() => {
        if (!start.classList.contains('open')) return;
        if (rooms.packReady()) { hide(); rooms.enterPack(); } else toast('Noch keine fertige Seife – erst in der Küche eine machen');
      }, 320);
    });
    b.addEventListener('animationend', () => b.classList.remove('wob'));
  }

  // SS-37: Räume vom Laden aus
  function goRoom(t) {
    if (t === 'shelf') { setTimeout(openShelf, 120); return; }
    if (t === 'book') { openBook(undefined, true); return; }
    if (t === 'col') { fillCollection(); openModal('collection'); return; }
    if (t === 'lab') { setTimeout(openLab, 120); return; }
    if (t === 'kitchen') {
      if (rooms && rooms.needsOrder()) { toast('Erst eine Kundin bedienen – tippe auf „Gern!“'); return; }
      if (rooms && rooms.needsSoaps()) { toast('Erst im Regal die Seifen holen'); setTimeout(openShelf, 160); return; }
      if (rooms && rooms.packReady()) { hide(); rooms.enterPack(); return; }
      rooms && rooms.enterKitchen(); hide(); return;
    }
    if (t === 'pack') {
      if (rooms && rooms.packReady()) { hide(); rooms.enterPack(); } else toast('Noch keine fertige Seife – erst in der Küche eine machen');
    }
  }
  laden = mountLaden({ start, getCoins, board, rooms, nav: goRoom, toast: (m) => toast(m), settings: () => { syncSound(); openModal('settings'); } });
  window.__laden = laden;

  // kurzer Hinweis im Hauptmenü (z. B. "Noch keine fertige Seife")
  let toastT = 0;
  function toast(msg) {
    let el = start.querySelector('.home-toast');
    if (!el) { el = document.createElement('div'); el.className = 'home-toast'; el.setAttribute('role', 'status'); start.appendChild(el); }
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2400);
  }
  // Seifenregal-Kachel: Abzeichen, solange die gewählte Bestellung ihre Seifen noch braucht
  function shelfBadge() {
    const b = start.querySelector('.tile.t-shelf');
    if (!b) return;
    const info = rooms && rooms.orderInfo ? rooms.orderInfo() : null;
    const on = !!(rooms && rooms.needsSoaps && rooms.needsSoaps() && info);
    b.classList.toggle('pick', on);
    if (on) b.dataset.pick = `${info.customer}: Seifen wählen`; else delete b.dataset.pick;
    b.setAttribute('aria-label', on ? `Seifenregal – Seifen für ${info.customer}s Bestellung wählen` : 'Seifenregal');
  }
  // Labor-Kachel: erst ab Stufe 5 (bzw. sobald eine Luxusseife frei ist); 5 Kacheln -> 3er-Raster
  function labTile() {
    const b = start.querySelector('.tile.t-lab');
    if (!b) return;
    const on = labVisible();
    b.hidden = !on;
    const grid = $('home-grid');
    if (grid) grid.classList.toggle('five', on);
  }
  // Verpacken-Kachel: Abzeichen, wenn eine fertige Seife wartet
  function packBadge() {
    const b = start.querySelector('.tile.t-pack');
    const n = rooms && rooms.packReady() ? Math.max(1, rooms.packCount ? rooms.packCount() : 1) : 0;
    if (b) { b.classList.toggle('ready', n > 0); b.dataset.n = n > 1 ? `${n}` : '1'; b.setAttribute('aria-label', n ? `Verpacken – ${n} ${n === 1 ? 'Seife wartet' : 'Seifen warten'}` : 'Verpacken'); }
  }

  // ---------- Bestellungen: die echten Aufträge vom Brett (game.notes.orders), je Seife ein Schüssel-Slot ----------
  // Schüsselinhalt als SVG: Grundfarbe = größte Sorte, die anderen als verwirbelte Spiralbänder (Farben der echten Sorten)
  function spiral(turn, r0, r1, rot) {
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const t = k / 40, a = rot + t * turn * Math.PI * 2, r = r0 + (r1 - r0) * t;
      pts.push(`${(50 + Math.cos(a) * r * 50).toFixed(1)},${(20 + Math.sin(a) * r * 20).toFixed(1)}`);
    }
    return 'M' + pts.join(' L');
  }
  function bowlMix(mix) {
    const [first, ...rest] = mix;
    let svg = `<svg viewBox="0 0 100 40" preserveAspectRatio="none"><rect width="100" height="40" fill="${soapCss(first.soap)}"/>`;
    rest.forEach((m, k) => {
      const w = 4 + m.pct * 0.22, rot = (k + 1) * 2.4;
      svg += `<path d="${spiral(1.6, 0.08, 0.95, rot)}" fill="none" stroke="${soapCss(m.soap)}" stroke-width="${w.toFixed(1)}" stroke-linecap="round"/>`;
    });
    return svg + '</svg>';
  }
  function orderCard(o, i, st) {
    const items = o.items || [o];
    const slots = items.map((it, k) => {
      const ext = [];
      if (it.shape && it.shape !== DEFAULT_SHAPE) ext.push(`<span><img src="${shapeIconURL(it.shape.id, 48)}" alt="">${rich(it.shape.name)}</span>`);
      if (it.additive) ext.push(`<span>${ICON.drop}${rich(it.additive.name)}</span>`);
      const lux = it.lux;
      return `<div class="oc-slot"><div class="bowl"><i>${bowlMix(it.mix)}</i></div>`
        + `<div class="oc-mix">${it.mix.map((m) => `<span><i style="background:${soapCss(m.soap)}"></i>${rich(m.soap.name)} <b>${m.pct}&nbsp;%</b></span>`).join('')}</div>`
        + (lux ? `<div class="oc-lux">${rich(lux.badge)} · +${lux.pay} 🪙</div>` : '')
        + (ext.length ? `<div class="oc-ext">${ext.join('')}</div>` : '')
        + `<div class="oc-chip"><i class="bar"></i>${items.length > 1 ? `Seife ${k + 1}` : '1 Seife'}</div></div>`;
    }).join('');
    const live = st.active === o;
    const g = typeof window !== 'undefined' && window.__game;
    const mood = live && g && g.order === o && g.patienceInfo ? `<div class="oc-mood">${moodHtml(g.patienceInfo())}</div>` : '';
    const fr = friendState(o.customer);
    const kind = o.kind && KIND_META[o.kind];
    const kindBadge = kind ? `<span class="oc-kind">${ICON[KIND_ICON[o.kind]] || ''}${rich(kind.short)}</span>` : '';
    let timer = '';
    if (o.kind === 'rush') {
      if (live && g && g.order === o && g.patienceInfo) {
        const p = g.patienceInfo();
        const left = Math.max(0, p.tFull - p.t);
        const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
        timer = `<span class="oc-timer">${ICON.clock}${left > 0 ? `${mm}:${String(ss).padStart(2, '0')}` : 'Bonus vorbei'}</span>`;
      } else {
        const t = patienceTiming({ soaps: items.length, additive: items.some((it) => it.additive), scale: patienceScale(o) });
        const mm = Math.max(1, Math.round(t.tFull / 60));
        timer = `<span class="oc-timer">${ICON.clock}ca. ${mm} Min.</span>`;
      }
    }
    const hints = (o.hints && o.hints.length ? o.hints : prefHints(getCustomer(o.customer))).slice(0, 3);
    const hintRow = hints.length ? `<div class="oc-hints">${hints.map((h) => `<span>${rich(h)}</span>`).join('')}</div>` : '';
    const nSlot = items.length >= 4 ? 4 : items.length === 3 ? 3 : Math.min(items.length, 2);
    return `<button class="ord-card ${CARD_COLORS[i % CARD_COLORS.length]}${kind ? ' kind-' + o.kind : ''}${live ? ' live' : ''}${!live && !st.canAccept ? ' wait' : ''}" data-i="${i}">`
      + kindBadge
      + `<div class="oc-who"><span class="oc-av" style="${avatarStyle(o.customer)}"></span><b>${rich(o.customer)}</b>${heartsHtml(fr.hearts)}${mood}${timer}</div>`
      + `<div class="oc-slots n${nSlot}">${slots}</div>`
      + hintRow
      + `<div class="oc-reward"><small>bis</small>${ICON.coin}<b>${Math.round((o.total || o.reward) * 1.25)}</b></div>`
      + (live ? '<div class="oc-badge">Läuft gerade</div>' : '') + '</button>';
  }
  function renderOrders() {
    const st = board();
    const list = st.orders.map((o, i) => (o ? orderCard(o, i, st) : '')).join('');
    $('ord-list').innerHTML = list || '<div class="ord-empty">Gerade keine Bestellungen – gleich kommen neue!</div>';
    $('ord-msg').textContent = st.active && !st.canAccept ? 'Eine Bestellung läuft gerade – tippe sie an, um zurück ins Menü zu gehen.' : st.active ? 'Tippe eine andere an, um zu wechseln – oder zurück ins Menü.' : st.canAccept ? 'Tippe eine Bestellung an, um sie anzunehmen.' : '';
    for (const c of $('ord-list').querySelectorAll('.ord-card')) {
      c.onclick = () => {
        if (ordScrolled()) return;   // SS-16: war ein Scroll-Wisch, kein Tipp -> nichts annehmen
        const i = +c.dataset.i, s2 = board();
        c.classList.remove('wob'); void c.offsetWidth; c.classList.add('wob');
        // Ablauf: Bestellung wählen -> zurück ins Menü -> Seifenregal (Seifen wählen) -> direkt Küche
        if (s2.active && s2.orders[i] === s2.active) { setTimeout(closeOrders, 260); return; }
        if (!s2.canAccept) { $('ord-msg').textContent = 'Erst die laufende Bestellung abschließen.'; return; }
        setTimeout(() => {
          s2.accept(i); closeOrders();
          const info = rooms && rooms.orderInfo ? rooms.orderInfo() : null;
          toast(info ? `${info.customer}s Bestellung angenommen – im Seifenregal die Seifen wählen` : 'Angenommen!');
        }, 260);
      };
      c.addEventListener('animationend', () => c.classList.remove('wob'));
    }
  }
  // SS-16: Tipp vs. Scroll-Wisch unterscheiden (Finger bewegt oder Liste gescrollt seit dem Aufsetzen)
  const ordTouch = { y: 0, x: 0, top: 0, moved: false };
  $('ord-list').addEventListener('pointerdown', (e) => { ordTouch.x = e.clientX; ordTouch.y = e.clientY; ordTouch.top = $('ord-list').scrollTop; ordTouch.moved = false; }, { passive: true });
  $('ord-list').addEventListener('pointermove', (e) => { if (Math.abs(e.clientY - ordTouch.y) > 10 || Math.abs(e.clientX - ordTouch.x) > 10) ordTouch.moved = true; }, { passive: true });
  $('ord-list').addEventListener('pointercancel', () => { ordTouch.moved = true; }, { passive: true });
  $('ord-list').addEventListener('scroll', () => { if (Math.abs($('ord-list').scrollTop - ordTouch.top) > 6) ordTouch.moved = true; }, { passive: true });
  const ordScrolled = () => ordTouch.moved;
  function openOrders() { start.classList.remove('shelf', 'book'); renderOrders(); $('ord-list').scrollTop = 0; start.classList.add('orders'); }
  function closeOrders() { start.classList.remove('orders', 'book'); refreshStart(); }
  $('ord-back').onclick = closeOrders;
  if ($('ord-book')) {
    $('ord-book').innerHTML = ICON.book;
    $('ord-book').onclick = (e) => { e.stopPropagation(); openBook(); };
  }
  if ($('book-back')) $('book-back').onclick = closeBook;

  function openLab() {
    start.classList.remove('orders', 'shelf', 'book');
    if (apo) apo.stop();
    start.classList.add('lab');
    labRoomApi.open();
    requestAnimationFrame(() => labRoomApi.layout());
  }
  function closeLab() { start.classList.remove('lab'); labRoomApi.close(); refreshStart(); }
  $('lab-back').onclick = closeLab;

  function openShelf() {
    start.classList.remove('orders');
    start.classList.add('shelf');
    if (apo) { apo.refresh(); apo.resetCam(); apo.start(); }
  }
  function closeShelf() { start.classList.remove('shelf'); if (apo) apo.stop(); refreshStart(); }
  $('shelf-back').onclick = closeShelf;

  function show() {
    if (start.classList.contains('lab')) labRoomApi.close();
    start.classList.remove('orders', 'shelf', 'book', 'lab');
    if (apo) apo.stop();
    const home = started;   // aus dem Spiel zurück: direkt ins Hauptmenü
    slide.reset();
    start.classList.toggle('home', home);
    refreshStart();
    document.body.classList.add('menu-open');
    start.classList.remove('gone');
    placeSoaps();
    clearTimeout(stopT);
    if (!home) scene3d.start();
    requestAnimationFrame(() => { start.classList.add('open'); openedAt = performance.now(); sndOpen(); if (laden && laden.reacting) laden.afterReaction(flushPending); else flushPending(); });
  }
  function hide() {
    started = true;
    start.classList.remove('open');
    document.body.classList.remove('menu-open');
    clearTimeout(stopT);
    stopT = setTimeout(() => { if (!start.classList.contains('open')) { start.classList.add('gone'); scene3d.stop(); } }, 650);
  }

  // ---------- Einstellungen ----------
  function syncSound() {
    const b = $('set-sound');
    b.classList.toggle('on', sound.on);
    b.setAttribute('aria-checked', String(sound.on));
    $('set-sound-ic').innerHTML = sound.on ? ICON.soundOn : ICON.soundOff;
    const m = $('set-music');
    if (m) {
      m.classList.toggle('on', sound.music);
      m.setAttribute('aria-checked', String(sound.music));
      const ic = $('set-music-ic');
      if (ic) ic.innerHTML = sound.music ? ICON.musicOn : ICON.musicOff;
    }
  }
  $('set-sound').onclick = () => { sound.on = !sound.on; syncSound(); if (sound.on) sndWood(); };
  $('set-music').onclick = () => { sound.music = !sound.music; syncSound(); if (sound.music && sound.on) sndWood(0, 0.6); };
  $('set-reset').onclick = () => openModal('confirm');
  const tutBtn = $('set-tutorial');
  if (tutBtn) tutBtn.onclick = () => {
    closeModal('settings');
    if (window.__tutorial && window.__tutorial.replay) window.__tutorial.replay();
  };
  $('confirm-no').onclick = () => closeModal('confirm');
  $('confirm-yes').onclick = () => {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* egal */ }
    location.reload();
  };

  // ---------- Sammlung ----------
  function fillCollection() {
    const rows = [
      ['Verpackungen', ICON.box, PACKAGE_TYPES, 'rose'],
      ['Dekoration', ICON.leaf, DECO_ITEMS, 'honey'],
      ['Zusätze', ICON.drop, ADDITIVES, 'mint'],
      ['Seifenformen', ICON.heart, SOAP_SHAPES, 'rose'],
      ['Luxusseifen', ICON.sparkle, LUXURY_SOAPS, 'honey'],
    ];
    const pr = progressInfo();
    $('col-rows').innerHTML = rows.map(([name, ic, list, c]) => {
      const n = list.filter((x) => x.unlocked).length, all = list.length;
      return `<div class="col-row ${c}"><span class="col-ic">${ic}</span><span class="col-txt"><b>${name}</b><span class="col-bar"><i style="width:${Math.round(n / all * 100)}%"></i></span></span><span class="col-n">${n}<small>/${all}</small></span></div>`;
    }).join('')
      + `<div class="col-row honey"><span class="col-ic">${ICON.sparkle}</span><span class="col-txt"><b>Seifensorten</b><span class="col-bar"><i style="width:${Math.round(pr.unlocked / pr.total * 100)}%"></i></span></span><span class="col-n">${pr.unlocked}<small>/${pr.total}</small></span></div>`
      + `<div class="col-coins">${rich(`Stufe ${pr.level} · Guthaben ${getCoins()} 🪙`)}</div>`;
  }


  function renderGoals() {
    const box = $('home-goals');
    if (!box) return;
    const d = dailyProgress();
    box.hidden = false;
    box.innerHTML = `<div class="hg-head"><b>Heutige Ziele</b><small>${d.done}/${d.all}</small></div>`
      + d.goals.map((g) => {
        const pct = Math.round((g.have || 0) / Math.max(1, g.need) * 100);
        return `<div class="hg-row${g.done ? ' done' : ''}"><span>${g.done ? ICON.check + ' ' : ''}${rich(g.title)}</span><span class="hg-n">${g.have}/${g.need}</span><span class="hg-bar"><i style="width:${pct}%"></i></span></div>`;
      }).join('');
  }

  function showDailyPop(list) {
    const pop = $('daily-pop');
    if (!pop || !list || !list.length) return;
    const show = (i) => {
      const g = list[i];
      if (!g) { pop.hidden = true; pop.innerHTML = ''; refreshStart(); return; }
      pop.hidden = false;
      pop.innerHTML = `<h3>Ziel geschafft!</h3><p>${rich(g.title)}</p>`
        + `<div class="dp-rew">${g.coins ? ICON.coin + '<b>+' + g.coins + '</b>' : ''}${g.xp ? '<span>+' + g.xp + ' EP</span>' : ''}</div>`
        + `<button class="btn" type="button">Weiter</button>`;
      const btn = pop.querySelector('.btn');
      const go = () => show(i + 1);
      btn.onclick = go;
      pop.onclick = (e) => { if (e.target === pop) go(); };
      sndOpen();
      try { fx.sparkle(pop, 18); } catch {}
    };
    show(0);
  }

  function flushPending() {
    const g = typeof window !== 'undefined' && window.__game;
    if (!g) return;
    if (g.pendingDaily && g.pendingDaily.length) {
      const list = g.pendingDaily.slice();
      g.pendingDaily = [];
      setTimeout(() => showDailyPop(list), 280);
    }
    if (g.pendingGift && g.pendingGift.text) {
      toast(g.pendingGift.text);
      g.pendingGift = null;
    }
  }

  function renderBook(name) {
    const list = listFriends();
    $('book-list').innerHTML = list.map((c) =>
      `<button class="bk-card" data-name="${c.name}"><span class="oc-av" style="${avatarStyle(c.name)}"></span><b>${rich(c.name)}</b>${heartsHtml(c.hearts)}`
      + `<span class="bk-meta">${c.orders ? c.orders + (c.orders === 1 ? ' Auftrag' : ' Aufträge') : 'Noch neu'}</span></button>`
    ).join('');
    for (const b of $('book-list').querySelectorAll('.bk-card')) {
      b.onclick = () => openProfile(b.dataset.name);
    }
    if (name) openProfile(name); else {
      const pr = $('book-profile');
      if (pr) { pr.hidden = true; pr.innerHTML = ''; }
    }
  }
  function openProfile(name) {
    const c = listFriends().find((x) => x.name === name);
    const pr = $('book-profile');
    if (!c || !pr) return;
    pr.hidden = false;
    pr.innerHTML = `<button class="x-btn bp-close" type="button" aria-label="Schließen"></button>`
      + `<div class="bp-top"><span class="oc-av" style="${avatarStyle(c.name)}"></span><div>`
      + `<h3>${rich(c.name)}</h3>${heartsHtml(c.hearts)}`
      + `<div class="bk-meta">${c.orders || 0} ${c.orders === 1 ? 'Auftrag' : 'Aufträge'}</div></div></div>`
      + `<p class="bp-blurb">${rich(c.blurb)}</p>`
      + `<div class="bp-prefs">${c.hints.map((h) => `<span>${rich(h)}</span>`).join('')}</div>`;
    const sm = samplesOf(c.name);
    const tried = LUXURY_SOAPS.filter((s) => (sm[s.key] || 0) > 0);
    if (tried.length) {
      pr.innerHTML += `<div class="bp-prefs bp-lux">${tried.map((s) => `<span>Probe ${rich(s.name)} ×${sm[s.key]}</span>`).join('')}</div>`;
    }
    const close = pr.querySelector('.bp-close');
    close.innerHTML = ICON.close;
    close.onclick = () => { pr.hidden = true; pr.innerHTML = ''; };
  }
  function openBook(name, fromLaden = false) {
    bookFromLaden = fromLaden;
    start.classList.remove('shelf');
    start.classList.add('orders', 'book');
    renderBook(name);
    $('book-list').scrollTop = 0;
    sndOpen();
  }
  function closeBook() {
    start.classList.remove('book');
    const pr = $('book-profile');
    if (pr) { pr.hidden = true; pr.innerHTML = ''; }
    if (bookFromLaden) { bookFromLaden = false; start.classList.remove('orders'); refreshStart(); return; }
    renderOrders();
  }

  // ---------- Knöpfe ----------
  $('start-new').onclick = () => openModal('confirm');
  $('start-settings').onclick = () => { syncSound(); openModal('settings'); };
  $('start-collection').onclick = () => { fillCollection(); openModal('collection'); };
  $('menu-btn').onclick = () => show();
  for (const m of document.querySelectorAll('.modal')) {
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('.m-close')) m.classList.remove('open'); });
  }
  syncSound();

  // ?start=0 (Tests/Debug): direkt ins Spiel
  if (new URLSearchParams(location.search).get('start') === '0') { started = true; start.classList.add('gone'); document.body.classList.remove('menu-open'); }
  else show();

  return {
    show, hide, refresh: refreshStart, goHome, openOrders, openShelf, closeOrders, closeShelf, openBook, toast, showDailyPop, openLab, closeLab,
    get open() { return start.classList.contains('open'); },
    /** Startbildschirm deckt das Spiel komplett ab (nach dem Einblenden) -> Spielszene nicht rendern. */
    covers() { return start.classList.contains('open') && performance.now() - openedAt > 600; },
  };
}
