// SS-28: geführter erster Auftrag. Sprechblasen, Spot, Hand; nur die markierte Aktion
// ist erlaubt. Bei Abweichung wird der Schritt neu verankert. Kein Softlock.
import { avatarStyle } from './avatars.js';
import { save } from './save.js';
import { makeOrder } from './orders.js';
import { sndPop, sndPaper, sndOpen, sndStar, haptic } from './audio.js';
import { isDebug } from './debug.js';

const GUIDE = 'Lina';
const $ = (id) => document.getElementById(id);
const sa = (side) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--sa-' + side);
  return parseFloat(v) || 0;
};

function pad(r, px = 10) {
  if (!r) return null;
  return { left: r.left - px, top: r.top - px, width: r.width + px * 2, height: r.height + px * 2, right: r.right + px, bottom: r.bottom + px };
}
function elRect(sel) {
  if (!sel) return null;
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el || !el.getBoundingClientRect) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 && r.height < 2) return null;
  return r;
}
function btnMatching(rx) {
  for (const b of document.querySelectorAll('#actions .btn')) {
    if (rx.test((b.textContent || '').replace(/\s+/g, ' ').trim())) return b;
  }
  return null;
}
function learningCard() {
  const list = document.querySelectorAll('#ord-list .ord-card');
  for (const c of list) {
    const t = c.textContent || '';
    if (/Vanille/.test(t) && /Erdbeere/.test(t) && /60/.test(t)) return c;
  }
  return list[0] || null;
}

const STEPS = [
  { id: 'welcome', text: 'Willkommen in der Schaumkrone! Ich bin Oma Lina – der Laden gehört jetzt dir. Komm, wir bedienen die erste Kundin.', next: true },
  { id: 'home-orders', text: 'Lies ihren Wunsch – unten steht er genau auf dem Bon. Tippe auf „Gern!“.', sel: '#ld-accept' },
  { id: 'accept-order', text: 'Vanille 60 % und Erdbeere 40 % – tippe den Zettel, um ihn anzunehmen.', target: 'order-card' },
  { id: 'home-shelf', text: 'Super! Hol die Seifen jetzt aus dem Regal.', sel: '#ld-accept' },
  { id: 'shelf-vanille', text: 'Tippe die Vanille-Seife. Genau die Sorten vom Bon.', shelf: 'vanille' },
  { id: 'shelf-erdbeere', text: 'Und jetzt Erdbeere. Dann geht’s in die Küche.', shelf: 'erdbeere' },
  { id: 'kitchen-soap', text: 'Tippe die Seife im Wandregal – sie fliegt über die Schale.', kitchenSoap: 'need' },
  { id: 'kitchen-bars', text: 'Grün = nah am Soll. „Perfekt!“ heißt ganz genau.', sel: '#order', next: true },
  { id: 'kitchen-cut', text: 'Wische nach unten, bis Vanille bei etwa 60 % liegt.', cut: 'vanille', also: ['#order'] },
  { id: 'kitchen-soap2', text: 'Jetzt Erdbeere: tippe sie im Wandregal an.', kitchenSoap: 'erdbeere' },
  { id: 'kitchen-cut2', text: 'Noch vier Scheiben Erdbeere. Tipp: ein flotter Zug ohne Absetzen ist ein glatter Schnitt – das bringt Trinkgeld.', cut: 'erdbeere', also: ['#order'] },
  { id: 'kitchen-melt', text: 'Wenn die Mischung stimmt, tippe auf Schmelzen.', action: /Schmelzen/ },
  { id: 'kitchen-oven', text: 'Einen Moment – die Seife schmilzt in der Schale.' },
  { id: 'kitchen-unmold', text: 'Die Seife ist geschmolzen. Nimm sie aus der Form.', action: /Aus der Form/ },
  { id: 'kitchen-shape', text: 'Für den ersten Auftrag reicht die klassische Form. Tippe sie an.', shape: true },
  { id: 'kitchen-grade', text: 'Hier siehst du deine Note. Gleich geht’s zum Verpacken.', next: true, sel: '#order' },
  { id: 'kitchen-park', text: 'Tippe auf Fertig – dann geht’s direkt an die Geschenktheke.', action: /Fertig/ },
  { id: 'kitchen-menu', text: 'Gleich geht’s an die Geschenktheke …' },
  { id: 'home-pack', text: 'Deine Seife ist fertig. Tippe auf „Zur Theke“.', sel: '#ld-accept' },
  { id: 'pack-box', text: 'Zuerst eine Schachtel wählen. Tippe auf Schachtel.', sel: '.st-tile.t-box' },
  { id: 'pack-pick', text: 'Tippe eine Schachtel an – die einfache reicht völlig.', sel: '#station .so:not(.locked)' },
  { id: 'pack-soap', text: 'Tippe die Seife im Wandregal. Sie legt sich ins Päckchen.', packSoap: true },
  { id: 'pack-lid', text: 'Jetzt den Deckel drauf – tippe auf den Knopf oder den Deckel.', sel: 'button.st-step', packLid: true },
  { id: 'pack-ribbon', text: 'Eine Schleife gibt +½ Stern – ganz freiwillig. Oder einfach weiter.', sel: '.st-tile.t-bow', next: true },
  { id: 'pack-swipe', text: 'Wische das Päckchen zur Seite, um es abzuschicken.', swipe: true },
  { id: 'rating', text: 'Sterne aus Mischung, Tempo und Extras. Mit Sternen richtest du Omas Laden wieder her!', sel: '#quality', next: true },
];

const BY_ID = Object.fromEntries(STEPS.map((s) => [s.id, s]));

function scene() {
  const start = $('start');
  const menuOpen = !!(start && start.classList.contains('open') && !start.classList.contains('gone'));
  const home = menuOpen && !start.classList.contains('orders') && !start.classList.contains('shelf');
  const orders = !!(start && start.classList.contains('orders'));
  const shelfView = !!(start && start.classList.contains('shelf'));
  const g = window.__game;
  const q = $('quality');
  const qualityOn = !!(q && q.classList.contains('show'));
  return { start, menuOpen, home, orders, shelfView, g, qualityOn };
}

function chosenShelf(key) {
  const apo = window.__apothecary;
  if (!apo) return false;
  if (apo.hasChosen) return apo.hasChosen(key);
  const ids = apo.chosen || [];
  const g = window.__game;
  const soap = g && g.order && g.order.mix && g.order.mix.map((m) => m.soap).find((s) => s.key === key);
  return soap ? ids.includes(soap.id) || ids.includes(String(soap.id)) : false;
}

function soapPct(key) {
  const g = window.__game;
  if (!g || !g.order) return 0;
  const m = g.order.mix.find((x) => x.soap.key === key);
  return m ? (g.pcts[m.soap.id] || 0) : 0;
}

function mixReady() {
  const g = window.__game;
  if (!g || !g.order) return false;
  const ev = g.rateMix ? g.rateMix() : null;
  if (ev && ev.accuracy >= 75) return true;
  const v = soapPct('vanille'), e = soapPct('erdbeere');
  return v >= 50 && e >= 30 && (g.fillPct || 0) >= 80;
}

/** Welcher Schritt zur aktuellen Spiel-Lage passt (fürs Neu-Verankern). */
function desiredId(introDone, current) {
  const { home, orders, shelfView, g, qualityOn, menuOpen } = scene();
  if (!g) return current || 'welcome';

  if (qualityOn) return 'rating';
  if (g.state === 'sending') return current === 'rating' ? 'rating' : 'pack-swipe';

  if (g.inStation || g.state === 'station' || g.state === 'packed' || g.state === 'packing') {
    if (g.state === 'packed' || g.stStep === 'packed') {
      if (!ribbonSeen) return 'pack-ribbon';
      return 'pack-swipe';
    }
    if (g.stStep === 'lid') return 'pack-lid';
    if (g.stStep === 'box') {
      const nIn = (g.stSoaps || []).filter((f) => f.inBox).length;
      const opts = document.querySelector('#station .st-opts:not(.off) .so');
      if (nIn > 0) return 'pack-lid';
      if (opts && !g.pkgType) return 'pack-pick';
      if (g.stOptsOpen || opts) return 'pack-pick';
      return 'pack-soap';
    }
    if (g.stStep === 'table') return 'pack-box';
    return 'pack-box';
  }

  if (menuOpen && home && g.packReady) return 'home-pack';
  if (g.state === 'waiting' && !menuOpen) return 'kitchen-menu';
  if (g.state === 'unmolded') return gradeSeen ? 'kitchen-park' : 'kitchen-grade';
  if (g.state === 'shapeSheet') return 'kitchen-shape';
  if (g.state === 'reveal') return 'kitchen-unmold';
  if (g.state === 'oven') return 'kitchen-oven';

  if (g.state === 'cutting' || g.state === 'flying') {
    const soap = g.block && g.block.soap;
    if (soap && soap.key === 'erdbeere') return 'kitchen-cut2';
    if (!barsSeen) return 'kitchen-bars';
    return 'kitchen-cut';
  }

  if (g.state === 'shelf' && g.stocked && !menuOpen) {
    if (mixReady() && g.loose && g.loose.used > 0) return 'kitchen-melt';
    const miss = g.missingSoaps ? g.missingSoaps() : [];
    if (!miss.length && g.loose && g.loose.used > 0) return 'kitchen-melt';
    if (miss.length) {
      const first = miss[0];
      if (first && first.key === 'erdbeere') return soapPct('vanille') >= 50 ? 'kitchen-soap2' : 'kitchen-soap';
      return 'kitchen-soap';
    }
    return 'kitchen-melt';
  }

  if (shelfView) {
    if (chosenShelf('vanille') && chosenShelf('erdbeere')) return 'shelf-erdbeere';
    if (chosenShelf('vanille')) return 'shelf-erdbeere';
    return 'shelf-vanille';
  }

  if (orders) {
    if (g.order && g.needsSoaps) return 'accept-order'; // just accepted, closing soon; stay until home
    if (g.order) return 'accept-order';
    return 'accept-order';
  }

  if (home) {
    if (g.packReady) return 'home-pack';
    if (g.order && !g.stocked) return 'home-shelf';
    if (!g.order) return introDone ? 'home-orders' : 'welcome';
  }

  if (menuOpen && g.needsSoaps) return 'home-shelf';
  return current || 'welcome';
}

let active = false, stepId = null, introDone = false, barsSeen = false, gradeSeen = false, ribbonSeen = false, raf = 0, placedAt = 0;

function gameTargetRect(step) {
  const g = window.__game;
  if (!g) return null;
  if (step.kitchenSoap) {
    const miss = g.missingSoaps ? g.missingSoaps() : [];
    const soap = step.kitchenSoap === 'erdbeere'
      ? (g.order && g.order.mix.find((m) => m.soap.key === 'erdbeere') || {}).soap
      : (miss[0] || (g.order && g.order.mix[0] && g.order.mix[0].soap));
    if (soap && g.shelfSoapRect) return g.shelfSoapRect(soap.id);
  }
  if (step.packSoap && g.finishedSoapRect) return g.finishedSoapRect();
  if (step.packLid && g.lidScreenRect) {
    const r = g.lidScreenRect();
    const btn = elRect('button.st-step');
    return btn || r;
  }
  if (step.swipe && g.pkgScreenRect) return g.pkgScreenRect();
  if (step.cut) {
    const r = g.focusRects && g.focusRects().find((x) => x.name === 'seife');
    if (r) return { left: r.x0, top: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0, right: r.x1, bottom: r.y1 };
  }
  return null;
}

function shelfRect(key) {
  const apo = window.__apothecary;
  if (!apo) return null;
  if (apo.focus) apo.focus(key);
  if (apo.screenRect) return apo.screenRect(key);
  const s = apo.screenOf && apo.screenOf(key);
  if (!s) return null;
  const box = $('shelf-canvas') && $('shelf-canvas').getBoundingClientRect();
  if (!box) return null;
  const w = 72, h = 108;
  return { left: box.left + s.x - w / 2, top: box.top + s.y - h / 2, width: w, height: h, right: box.left + s.x + w / 2, bottom: box.top + s.y + h / 2 };
}

function targetRect(step) {
  if (!step) return null;
  if (step.target === 'order-card') return elRect(learningCard());
  if (step.sel) return elRect(step.sel);
  if (step.action) return elRect(btnMatching(step.action));
  if (step.shelf) return shelfRect(step.shelf);
  if (step.shape) {
    const cards = document.querySelectorAll('#pkg-list .pkg-card, #pkg-picker .pkg-card');
    for (const c of cards) if (/Klassisch/i.test(c.textContent || '')) return elRect(c);
    return elRect(cards[0]);
  }
  return gameTargetRect(step);
}

function allowed(ev, step) {
  if (!step) return false;
  const t = ev.target;
  if (!t || !t.closest) return false;
  if (t.closest('#guide-skip') || t.closest('#guide-next') || t.closest('.g-skip')) return true;
  if (t.closest('#guide') && t.closest('button')) return true;
  if (step.next && ev.type !== 'pointerdown') return false;
  const r = targetRect(step);
  if (step.cut || step.swipe) {
    const canvas = document.getElementById('scene');
    if (canvas && (t === canvas || canvas.contains(t))) return true;
    if (step.cut && btnMatching(/Fertig mit dieser Seife/) && t.closest('#actions .btn')) return true;
    if (r && ev.clientX != null) {
      const x = ev.clientX, y = ev.clientY;
      const hit = x >= r.left - 24 && x <= r.right + 24 && y >= r.top - 24 && y <= r.bottom + 24;
      if (hit) return true;
    }
    return false;
  }
  if (step.sel) {
    const el = typeof step.sel === 'string' ? (t.closest(step.sel) || (step.sel.startsWith('#') ? t.closest(step.sel) : null)) : null;
    if (el) return true;
    // station options: any unlocked .so
    if (step.sel.includes('.so')) {
      const so = t.closest('#station .so');
      if (so && !so.classList.contains('locked')) return true;
    }
  }
  if (step.action) {
    const b = t.closest('#actions .btn');
    if (b && step.action.test((b.textContent || '').replace(/\s+/g, ' '))) return true;
  }
  if (step.target === 'order-card' && t.closest('.ord-card') && t.closest('.ord-card') === learningCard()) return true;
  if (step.shelf) {
    const canvas = $('shelf-canvas');
    if (canvas && (t === canvas || canvas.contains(t))) {
      const r = shelfRect(step.shelf);
      if (!r || ev.clientX == null) return true;
      return ev.clientX >= r.left - 20 && ev.clientX <= r.right + 20 && ev.clientY >= r.top - 20 && ev.clientY <= r.bottom + 20;
    }
  }
  if (step.kitchenSoap || step.packSoap) {
    const canvas = document.getElementById('scene');
    if (canvas && (t === canvas || canvas.contains(t))) return true;
  }
  if (step.packLid) {
    if (t.closest('button.st-step')) return true;
    const canvas = document.getElementById('scene');
    if (canvas && (t === canvas || canvas.contains(t))) return true;
  }
  if (step.shape && t.closest('.pkg-card')) return true;
  if (step.next && t.closest('#guide-next')) return true;
  return false;
}

function overlaps(a, b) {
  return a && b && !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}
function areaOverlap(a, b) {
  if (!overlaps(a, b)) return 0;
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}
function asBox(el) {
  if (!el || !el.getBoundingClientRect) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 && r.height < 2) return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

function place() {
  const root = $('guide');
  if (!root || !active) return;
  const step = BY_ID[stepId];
  if (!step) return;
  let r = targetRect(step);
  if (r && r.width) r = pad(r, 8);
  const spot = root.querySelector('.g-spot');
  const hand = root.querySelector('.g-hand');
  const bubble = root.querySelector('.g-bubble');
  const skip = $('guide-skip');
  const vw = innerWidth, vh = innerHeight;
  const topSafe = sa('top') + 8, botSafe = sa('bottom') + 8;
  // SS-37: im Laden-Tutorial auf kurzen Schirmen kompakte Lina-Karte, damit das Gesicht der Kundin frei bleibt
  const custNow = document.querySelector('.ld-cust:not(.gone) img');
  bubble.classList.toggle('compact', !!custNow && vh < 800);
  const HS = 56;

  if (r) {
    let left = r.left, top = r.top, w = Math.max(36, r.width), h = Math.max(36, r.height);
    if (left < 6) { w -= (6 - left); left = 6; }
    if (top < topSafe) { h -= (topSafe - top); top = topSafe; }
    if (left + w > vw - 6) w = Math.max(32, vw - 6 - left);
    if (top + h > vh - botSafe) h = Math.max(32, vh - botSafe - top);
    spot.classList.add('on');
    spot.style.left = left + 'px';
    spot.style.top = top + 'px';
    spot.style.width = w + 'px';
    spot.style.height = h + 'px';
    // Finger (oben links in der Hand-Grafik) auf die untere rechte Ecke zeigen,
    // damit die Handfläche nicht auf dem Knopftext liegt.
    const buttonLike = !!(step.action || step.shape || (step.sel && /btn|st-tile|st-step|\.tile|pkg-card|button/.test(step.sel)));
    let hx, hy;
    if (buttonLike) { hx = left + w * 0.78; hy = top + h + 10; }
    else { hx = left + w * 0.62; hy = top + h * 0.68; }
    // Hand darf unten/rechts etwas über den Rand ragen, damit der Finger neben dem Label sitzt
    hx = Math.max(4, Math.min(vw - HS * 0.4, hx));
    hy = Math.max(topSafe, Math.min(vh - HS * 0.35, hy));
    hand.classList.add('on');
    hand.style.left = hx + 'px';
    hand.style.top = hy + 'px';
  } else {
    spot.classList.remove('on');
    hand.classList.remove('on');
  }

  bubble.style.maxWidth = Math.min(340, vw - 24) + 'px';
  const bh = bubble.offsetHeight || 120, bw = Math.min(340, vw - 24);

  const startEl = $('start');
  const onHome = !!(startEl && startEl.classList.contains('open') && !startEl.classList.contains('gone')
    && !startEl.classList.contains('shelf') && !startEl.classList.contains('orders'));

  if (skip) {
    const sw = skip.offsetWidth || 180, sh = skip.offsetHeight || 32;
    const logoBox = asBox(document.querySelector('#start.open .logo'));
    const belowLogo = logoBox ? Math.min(logoBox.bottom + 8, vh * 0.42) : topSafe + 52;
    const title = asBox(document.querySelector('.shelf-title')) || asBox(document.querySelector('#shelf-view h2'));
    const belowTitle = title ? title.bottom + 12 : topSafe + 56;
    const ldb = onHome && startEl.classList.contains('home') ? asBox($('ld-bubble')) : null;
    skip._cands = ldb
      ? [{ left: vw - 12 - sw, top: ldb.bottom + 22 }, { left: 12, top: ldb.bottom + 22 }]
      : onHome
      ? [{ left: 12, top: belowLogo }, { left: 12, top: topSafe + 4 }, { left: vw - 12 - sw, top: belowLogo }]
      : (title
        ? [{ left: vw - 12 - sw, top: belowTitle }, { left: 12, top: belowTitle }, { left: vw - 12 - sw, top: belowTitle + 8 }]
        : [{ left: vw - 12 - sw, top: topSafe + 4 }, { left: 12, top: topSafe + 4 }, { left: vw - 12 - sw, top: topSafe + 52 }]);
    skip._title = title;
    skip._wh = { sw, sh };
    skip.style.left = skip._cands[0].left + 'px';
    skip.style.right = 'auto';
    skip.style.top = skip._cands[0].top + 'px';
  }

  const obstacles = [];
  if (r) obstacles.push(r);
  for (const sel of ['#actions', '#order', '#hud', '#dock', '#menu-btn', '#station', '#pkg-picker', '#quality', '#home-rating', '#home-bar', '.shelf-title', '.ord-title', '#ld-bon', '#ld-bubble', '.ld-hud']) {
    document.querySelectorAll(sel).forEach((el) => {
      const b = asBox(el);
      if (!b) return;
      if (r && areaOverlap(b, r) / Math.max(1, b.width * b.height) > 0.6) return;
      obstacles.push(b);
    });
  }

  // SS-37: Gesicht der Kundin im Laden freihalten (obere Hälfte der Figur)
  const custEl = document.querySelector('.ld-cust:not(.gone) img');
  const cb = custEl ? asBox(custEl) : null;
  // Kopf der Kundin: mittlere 70 % der Breite, obere 46 % der Höhe (Haare bis Kinn)
  if (cb) { const mx = cb.width * 0.15; obstacles.push({ left: cb.left + mx, right: cb.right - mx, top: cb.top, bottom: cb.top + cb.height * 0.46, width: cb.width - 2 * mx, height: cb.height * 0.46 }); }
  const cands = [];
  const bonB = asBox($('ld-bon'));
  if (bonB) cands.push({ top: bonB.top - bh - 8, left: (vw - bw) / 2 });
  if (r) {
    cands.push({ top: r.bottom + 12, left: r.left + r.width / 2 - bw / 2 });
    cands.push({ top: r.top - bh - 12, left: r.left + r.width / 2 - bw / 2 });
    cands.push({ top: r.top, left: r.right + 12 });
    cands.push({ top: r.top, left: r.left - bw - 12 });
    cands.push({ top: r.top + r.height / 2 - bh / 2, left: r.right + 12 });
    cands.push({ top: r.top + r.height / 2 - bh / 2, left: r.left - bw - 12 });
  }
  const bars = asBox($('home-bar')) || asBox($('home-rating'));
  if (bars) cands.push({ top: bars.bottom + 16, left: (vw - bw) / 2 });
  cands.push({ top: topSafe + 64, left: (vw - bw) / 2 });
  cands.push({ top: Math.max(topSafe + 48, vh * 0.2), left: (vw - bw) / 2 });
  cands.push({ top: Math.max(topSafe + 48, vh * 0.36), left: 16 });
  cands.push({ top: Math.max(topSafe + 48, vh * 0.36), left: vw - bw - 16 });
  cands.push({ top: vh - botSafe - bh - 16, left: (vw - bw) / 2 });

  let best = null, bestS = -1e9;
  for (const c of cands) {
    const left = Math.max(12, Math.min(vw - bw - 12, c.left));
    const top = Math.max(topSafe, Math.min(vh - botSafe - bh, c.top));
    const box = { left, top, right: left + bw, bottom: top + bh, width: bw, height: bh };
    let s = 0;
    if (box.bottom > vh - botSafe + 1 || box.top < topSafe - 1) s -= 250;
    for (const o of obstacles) {
      const a = areaOverlap(box, o);
      if (a > 0) s -= 120 * a / (bw * bh);
    }
    if (r) {
      const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
      const tx = (r.left + r.right) / 2, ty = (r.top + r.bottom) / 2;
      s -= Math.hypot(cx - tx, cy - ty) * 0.015;
      if (overlaps(box, r)) s -= 40;
    }
    if (s > bestS) { bestS = s; best = box; }
  }
  const left = best ? best.left : Math.max(12, (vw - bw) / 2);
  const top = best ? best.top : Math.max(topSafe + 48, vh * 0.22);
  bubble.style.left = left + 'px';
  bubble.style.top = top + 'px';
  bubble.style.right = 'auto';
  bubble.style.bottom = 'auto';

  if (skip && skip._cands) {
    const bub = { left, top, right: left + bw, bottom: top + bh };
    const header = asBox(document.querySelector('#start.open .logo')) || asBox(document.querySelector('#start.open .eyebrow'));
    let pick = skip._cands[0], pickS = -1e9;
    for (const c of skip._cands) {
      const box = { left: c.left, top: c.top, right: c.left + skip._wh.sw, bottom: c.top + skip._wh.sh };
      let s = 0;
      if (overlaps(box, bub)) s -= 80;
      if (header && overlaps(box, header)) s -= 70;
      const back = asBox($('shelf-back') || $('ord-back'));
      if (back && overlaps(box, back)) s -= 90;
      const title = skip._title;
      if (title && overlaps(box, title)) s -= 400;
      if (title && box.top < title.bottom + 10 && box.bottom > title.top - 4 && box.left < title.right && box.right > title.left) s -= 80;
      const menu = asBox($('menu-btn'));
      const startOpen = !!($('start') && $('start').classList.contains('open') && !$('start').classList.contains('gone'));
      if (menu && !startOpen && overlaps(box, menu)) s -= 90;
      if (s > pickS) { pickS = s; pick = c; }
    }
    skip.style.left = pick.left + 'px';
    skip.style.top = pick.top + 'px';
    skip.style.right = 'auto';
    // Hart: nie in den Regal-Titel schieben (kurze 360er Schirme)
    const shelfTitle = skip._title;
    if (shelfTitle && pick.top < shelfTitle.bottom + 8) skip.style.top = (shelfTitle.bottom + 10) + 'px';
  }
}

function render() {
  const root = $('guide');
  if (!root) return;
  const step = BY_ID[stepId];
  if (!active || !step) {
    root.classList.add('hidden');
    document.body.classList.remove('guide-on', 'guide-rate');
    return;
  }
  root.classList.remove('hidden');
  document.body.classList.add('guide-on');
  document.body.classList.toggle('guide-rate', step.id === 'rating');
  const msg = root.querySelector('.g-msg');
  if (msg) msg.textContent = step.text;
  const next = $('guide-next');
  if (next) next.classList.toggle('hidden', !step.next);
  place();
}

function goto(id, { silent = false } = {}) {
  if (!BY_ID[id] || stepId === id) {
    if (stepId === id) place();
    return;
  }
  stepId = id;
  if (id !== 'welcome') introDone = true;
  placedAt = performance.now();
  if (!silent) {
    try { sndPop(1.05); haptic(6); } catch { /* optional */ }
  }
  render();
}

function sync() {
  if (!active) return;
  const want = desiredId(introDone, stepId);
  if (want && want !== stepId) {
    // nicht vom Welcome weg, bevor Weiter gedrückt wurde
    if (stepId === 'welcome' && !introDone && want === 'home-orders') return;
    // grade: kurz stehen bleiben (Weiter)
    if (stepId === 'kitchen-grade' && want === 'kitchen-park' && performance.now() - placedAt < 400) return;
    if (stepId === 'pack-ribbon' && want === 'pack-swipe' && performance.now() - placedAt < 400) return;
    if (stepId === 'kitchen-bars' && want === 'kitchen-cut' && performance.now() - placedAt < 300) return;
    goto(want);
  } else place();
}

function loop() {
  if (!active) return;
  sync();
  raf = requestAnimationFrame(loop);
}

function onPointer(e) {
  if (!active) return;
  const step = BY_ID[stepId];
  if (!step) return;
  if (e.type === 'pointermove' || e.type === 'pointerup' || e.type === 'pointercancel') return;
  if (allowed(e, step)) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.stopImmediatePropagation) e.stopImmediatePropagation();
}

function complete() {
  if (!active) return;
  active = false; document.body.classList.remove("tut-on");
  stepId = null;
  save.tutorialDone = true;
  cancelAnimationFrame(raf);
  try {
    const g = window.__game;
    if (g && g.roomT) clearTimeout(g.roomT);
  } catch { /* optional */ }
  const root = $('guide');
  if (root) root.classList.add('hidden');
  document.body.classList.remove('guide-on', 'guide-rate');
  window.removeEventListener('pointerdown', onPointer, true);
  window.removeEventListener('click', onPointer, true);
  window.removeEventListener('resize', place);
  try { sndStar(2, 0); sndPaper(); } catch { /* optional */ }
}

function skip() {
  complete();
}

function prepareOrder() {
  const g = window.__game;
  if (!g) return;
  try {
    if (g.inStation && g.leaveStation) g.leaveStation();
    g.ui && g.ui.showQuality && g.ui.showQuality(null);
    if (g.order) {
      g.resetOrderProgress && g.resetOrderProgress();
      if (g.activeNote >= 0 && g.notes) g.notes.setActive(g.activeNote, false);
      g.activeNote = -1;
      g.order = null;
      g.toChoose && g.toChoose();
    }
    const o = makeOrder({ first: true });
    if (g.notes && g.notes.set) g.notes.set(0, o);
  } catch (err) { console.warn('tutorial prepare', err); }
}

function start({ replay = false } = {}) {
  const menu = window.__menu;
  if (replay) {
    if (menu && menu.show) {
      const settings = $('settings');
      if (settings) settings.classList.remove('open');
      menu.show();
    }
    prepareOrder();
    if (menu && menu.refresh) menu.refresh();
  }
  introDone = false; barsSeen = false; gradeSeen = false; ribbonSeen = false;
  active = true; document.body.classList.add("tut-on");
  stepId = null;
  goto('welcome', { silent: true });
  try { sndOpen(); } catch { /* optional */ }
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('click', onPointer, true);
  window.addEventListener('resize', place);
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
  render();
}

function onHome() {
  if (active) { sync(); return; }
  if (save.tutorialDone) return;
  // Erst nach dem Ankommen im Hauptmenü (nach dem Schieben)
  start({ replay: false });
}

export function initTutorial() {
  const root = $('guide');
  if (!root) return;
  const av = root.querySelector('.g-av');
  if (av) av.setAttribute('style', avatarStyle('Frieda'));
  $('guide-skip').onclick = () => skip();
  $('guide-next').onclick = () => {
    const step = BY_ID[stepId];
    try { sndPaper(); haptic(8); } catch { /* optional */ }
    if (stepId === 'welcome') { introDone = true; goto('home-orders'); return; }
    if (stepId === 'kitchen-bars') { barsSeen = true; goto('kitchen-cut'); return; }
    if (stepId === 'kitchen-grade') { gradeSeen = true; goto('kitchen-park'); return; }
    if (stepId === 'pack-ribbon') { ribbonSeen = true; goto('pack-swipe'); return; }
    if (stepId === 'rating') {
      complete();
      const g = window.__game;
      if (g && g.ui) g.ui.showQuality(null);
      if (window.__menu && window.__menu.show) window.__menu.show();
      if (g && g.pendingLevelUp) {
        const up = g.pendingLevelUp;
        g.pendingLevelUp = null;
        // SS-37: erst die Reaktion der Kundin im Laden, dann die Stufenfeier
        const L = window.__laden;
        if (L && L.afterReaction) setTimeout(() => L.afterReaction(() => g.ui.showLevelUp(up)), 60); else g.ui.showLevelUp(up);
      }
      return;
    }
  };
  return api;
}

function debugShow(id) {
  if (!isDebug()) return false;
  if (!BY_ID[id]) return false;
  if (!active) {
    active = true; document.body.classList.add("tut-on");
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('click', onPointer, true);
    window.addEventListener('resize', place);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }
  introDone = true;
  goto(id, { silent: true });
  place();
  return true;
}

const api = {
  init: initTutorial,
  start, skip, replay() { start({ replay: true }); },
  complete, sync, onHome,
  debugShow,
  get active() { return active; },
  get step() { return stepId; },
  get steps() { return STEPS.map((s) => s.id); },
};

export const tutorial = api;
