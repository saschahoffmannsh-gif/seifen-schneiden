// Gemaltes Seifenregal (SS-20): 2D-Panorama, Schrank fest in der Welt,
// Kamera fährt beim Wischen mit Schwung und Endanschlag.
import { SOAP_LIST, SHELF_SOAP_LIST, SHELF_SOAP_BY_ID } from './soaps.js';
import { LUXURY_SOAPS, LUX_BY_ID, luxVisible, luxBuyable, isLuxUnlocked, labStock } from './luxury.js';
import { luxuryThumb, luxCss } from './luxuryLooks.js';
import { progressInfo } from './progress.js';
import { ICON, rich } from './icons.js';
import { isSortUnlocked, sortPrice, sortLevel } from './progress.js';
import { sndDrawer, sndWood, sndBuzz, haptic } from './audio.js';
import { isDebug } from './debug.js';
import cabinetUrl from './assets/shelf/cabinet-12col.webp';
import cabinetMeta from './assets/shelf/cabinet-12col.json';

const soapUrlByKey = import.meta.glob('./assets/shelf/soap-*.webp', { eager: true, import: 'default' });
const soapUrl = (key) => soapUrlByKey[`./assets/shelf/soap-${key}.webp`];
export const soapSpriteUrl = soapUrl;

const COLS = cabinetMeta.cols, ROWS = cabinetMeta.rows;
const CELLS = cabinetMeta.cells;
const soapImgs = new Map(); // key -> HTMLImageElement
let cabinetImg = null;

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

async function loadAssets() {
  if (cabinetImg && soapImgs.size) return;
  cabinetImg = await loadImg(cabinetUrl);
  const keys = SHELF_SOAP_LIST.map((s) => s.key);
  await Promise.all(keys.map(async (k) => {
    const url = soapUrl(k);
    if (!url) return;
    soapImgs.set(k, await loadImg(url));
  }));
}

function pack(getItems) {
  const raw = getItems();
  if (raw && Array.isArray(raw.items)) return { items: raw.items, caption: raw.caption || '', pick: raw.pick || null };
  if (Array.isArray(raw) && raw.length) return { items: raw, caption: '' };
  return {
    items: SHELF_SOAP_LIST.map((soap) => ({ soap, pieces: 2 })),
    caption: 'Die Sorten der Manufaktur',
  };
}

function soapKey(soap) {
  return soap.key || SOAP_LIST.find((s) => s.id === soap.id)?.key;
}

function mulberry(seed) {
  let s = seed | 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawStar(ctx, x, y, r, a, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = a;
  ctx.fillStyle = '#f4e38a';
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const c = Math.cos(ang), s = Math.sin(ang);
    if (i === 0) ctx.moveTo(c * r, s * r);
    else ctx.lineTo(c * r, s * r);
    const b = ang + Math.PI / 4;
    ctx.lineTo(Math.cos(b) * r * 0.32, Math.sin(b) * r * 0.32);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function mountApothecary(canvas, getItems, hooks = {}) {
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true , willReadFrequently: true });
  const labelsEl = document.getElementById('shelf-labels');
  const msg = document.getElementById('shelf-msg');

  let running = false, raf = 0, ready = false;
  let camX = 0, vel = 0, dragging = false, lastPX = 0, lastPT = 0;
  let scale = 1, bandY = 0, cabW = 0, cabH = 0, viewW = 0, viewH = 0, maxCam = 0;
  let placed = []; // { soap, pieces, cell, stars: [{lx,ly,r,ph}] }
  let pills = [];
  let seen = new Map(), pops = [], isVorrat = false;
  // Auswahl-Modus (SS-21 Ablauf): mit aktiver Bestellung tippt man die gesuchten Seifen an
  const soapRects = new Map();
  let pick = null, chosen = new Set(), completing = 0, wrong = new Map(), flashT = 0, downX = 0, downY = 0, downT = 0, moved = 0;
  const reveals = new Map(); // id -> startTime
  const hintSpan = () => document.querySelector('#shelf-hint span');

  function layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = canvas.clientWidth || 1;
    viewH = canvas.clientHeight || 1;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const box = canvas.getBoundingClientRect();
    const head = document.querySelector('#start.shelf .shelf-head') || document.querySelector('.shelf-head');
    const hint = document.getElementById('shelf-hint');
    const need = document.getElementById('shelf-need');
    const headBot = head ? Math.max(0, head.getBoundingClientRect().bottom - box.top) : 0;
    const needBot = need && !need.hidden ? Math.max(0, need.getBoundingClientRect().bottom - box.top) : 0;
    const topHUD = Math.max(headBot, needBot) + 4 || 80;
    const hintTop = hint ? hint.getBoundingClientRect().top - box.top : viewH - 56;
    const luxEl = document.getElementById('shelf-lux');
    const luxTop = luxEl && !luxEl.hidden ? luxEl.getBoundingClientRect().top - box.top : hintTop;
    const botHUD = Math.max(0, viewH - Math.min(hintTop, luxTop)) + 4;
    const bandH = Math.max(140, viewH - topHUD - botHUD);
    bandY = topHUD;
    scale = bandH / cabinetMeta.height;
    cabW = cabinetMeta.width * scale;
    cabH = cabinetMeta.height * scale;
    maxCam = Math.max(0, cabW - viewW);
    camX = Math.max(0, Math.min(maxCam, camX));
  }

  function fillSoaps() {
    const { items, caption, pick: pk } = pack(getItems);
    pick = pk && pk.need && pk.need.length ? { need: new Set(pk.need), bars: pk.bars || {}, label: pk.label || '' } : null;
    chosen = new Set(); wrong.clear(); clearTimeout(completing); completing = 0;
    updatePickHint();
    isVorrat = /Vorrat/i.test(caption || '');
    if (msg) {
      msg.textContent = caption || '';
      msg.hidden = !caption;
    }
    const list = items.filter((it) => it && it.soap && (it.pieces == null || it.pieces > 0));
    // Spaltenweise von links oben, damit die ersten sichtbaren Spalten voll sind.
    const order = [];
    for (let c = 0; c < COLS; c++)
      for (let r = 0; r < ROWS; r++)
        order.push(CELLS[r * COLS + c]);
    placed = [];
    for (let i = 0; i < list.length && i < order.length; i++) {
      const cell = order[i];
      const soap = list[i].soap;
      const pieces = list[i].pieces == null ? 2 : list[i].pieces;
      const rnd = mulberry(soap.id * 997 + 13);
      const stars = [];
      const n = 5;
      for (let k = 0; k < n; k++) {
        stars.push({
          lx: 0.18 + rnd() * 0.64,
          ly: 0.16 + rnd() * 0.52,
          r: 3.2 + rnd() * 2.6,
          ph: rnd() * Math.PI * 2,
          sp: 1.4 + rnd() * 1.6,
        });
      }
      placed.push({ soap, pieces, cell, stars });
    }
    placeLabels();
    // Vorrat: nur beim Einsammeln poppt kurz eine Zahl hoch (wie früher), keine Dauer-Anzeige.
    const next = new Map();
    for (const p of placed) next.set(p.soap.id, p.pieces);
    if (isVorrat) {
      let k = 0;
      for (const p of placed) {
        const d = p.pieces - (seen.get(p.soap.id) || 0);
        if (d > 0) popNumber(p.cell, d, 350 + (k++) * 160);
      }
      seen = next;
    } else seen = new Map();
  }

  function popNumber(cell, n, delay) {
    setTimeout(() => {
      if (!running || !labelsEl) return;
      const el = document.createElement('div');
      el.className = 'shelf-pop';
      el.innerHTML = `<span class="popup">+${n}</span>`;
      labelsEl.appendChild(el);
      const rec = { el, cell, until: performance.now() + 1200 };
      pops.push(rec);
      syncLabels();
    }, delay);
  }

  function placeLabels() {
    if (!labelsEl) return;
    labelsEl.innerHTML = '';
    pills = [];
    for (const p of placed) {
      const el = document.createElement('div');
      el.className = 'shelf-pill' + (isSortUnlocked(p.soap.key) ? '' : ' locked');
      el.textContent = p.soap.name;
      labelsEl.appendChild(el);
      pills.push({ el, cell: p.cell, id: p.soap.id, key: p.soap.key });
    }
    syncLabels();
  }

  function syncLabels() {
    for (const { el, cell } of pills) {
      const x = cell.cx * scale - camX;
      const y = bandY + cell.labelY * scale - 2;
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      const pad = 20;
      el.style.visibility = (x < -pad || x > viewW + pad) ? 'hidden' : 'visible';
    }
    if (pick) for (const pl of pills) { pl.el.classList.toggle('need', pick.need.has(pl.id)); pl.el.classList.toggle('sel', chosen.has(pl.id)); }
    else for (const pl of pills) pl.el.classList.remove('need', 'sel');
    for (const pl of pills) pl.el.classList.toggle('locked', !isSortUnlocked(pl.key));
    const now = performance.now();
    pops = pops.filter((q) => { if (now > q.until) { q.el.remove(); return false; } return true; });
    for (const q of pops) {
      const x = q.cell.cx * scale - camX;
      const y = q.kind === 'unlock'
        ? bandY + ((q.cell.openTop + q.cell.floorY) / 2) * scale
        : bandY + q.cell.openTop * scale + 18;
      q.el.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  function soapCss(s) {
    if (s && s.swatch) return s.swatch;
    const b = s && s.base;
    if (Array.isArray(b)) return `rgb(${b.map((c) => Math.round(c <= 1 ? c * 255 : c)).join(',')})`;
    if (typeof b === 'string') return b;
    return '#d9c6b0';
  }

  function renderNeed() {
    const el = document.getElementById('shelf-need');
    if (!el) return;
    if (!pick) { el.hidden = true; el.innerHTML = ''; return; }
    const ids = [...pick.need];
    const soaps = ids.map((id) => {
      const fromPlaced = placed.find((p) => p.soap.id === id);
      return (fromPlaced && fromPlaced.soap) || SHELF_SOAP_BY_ID[id] || LUX_BY_ID[id] || SOAP_LIST.find((s) => s.id === id);
    }).filter(Boolean);
    el.hidden = false;
    el.innerHTML = '<div class="sn-bar"><span class="sn-lab">Gesucht</span><div class="sn-row">'
      + soaps.map((s) => {
        const got = chosen.has(s.id);
        return `<span class="sn-chip${got ? ' got' : ''}"><i class="sn-sw" style="background:${soapCss(s)}"></i>${rich(s.name)}${got ? ICON.check : ''}</span>`;
      }).join('')
      + '</div></div>';
    el.setAttribute('aria-label', 'Gesucht: ' + soaps.map((s) => s.name + (chosen.has(s.id) ? ' gefunden' : '')).join(', '));
  }

  function updatePickHint(msgText) {
    const sp = hintSpan();
    if (sp) {
      if (!sp.dataset.base) sp.dataset.base = sp.textContent;
      if (msgText) sp.textContent = msgText;
      else sp.textContent = pick ? `Tippe die gesuchten Seifen · ${chosen.size}/${pick.need.size}` : sp.dataset.base;
    }
    renderNeed();
    renderLux();
  }

  function maybeComplete() {
    if (!pick) return;
    if (chosen.size === pick.need.size) {
      completing = setTimeout(() => { completing = 0; if (running && pick && hooks.onPicked) hooks.onPicked([...chosen]); }, 900);
    } else {
      clearTimeout(completing); completing = 0;
    }
  }

  function renderLux() {
    const el = document.getElementById('shelf-lux');
    if (!el) return;
    const lvl = progressInfo().level;
    if (!luxVisible(lvl)) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const need = pick ? pick.need : null;
    el.innerHTML = '<div class="lx-bar"><span class="lx-lab">Luxus</span><div class="lx-row">'
      + LUXURY_SOAPS.map((s) => {
        const open = isLuxUnlocked(s.key);
        const gated = !open && !luxBuyable(s, lvl);
        const cls = [!open ? 'locked' : '', need && need.has(s.id) ? 'need' : '', chosen.has(s.id) ? 'sel' : ''].filter(Boolean).join(' ');
        const sub = open ? s.name : (gated ? 'Stufe ' + s.minLevel : s.cost + ' 🪙');
        // SS-36: Proben-Vorrat aus dem Labor als kleines Abzeichen
        const n = open ? labStock(s.key) : 0;
        const badge = open ? `<em class="lx-n${n ? '' : ' zero'}" aria-label="${n} Proben im Vorrat">${n}</em>` : '';
        return `<button type="button" class="lx-chip ${cls}" data-key="${s.key}"><img src="${luxuryThumb(s, 72, 116)}" alt=""><b>${sub}</b>${badge}</button>`;
      }).join('')
      + '</div></div>';
    for (const b of el.querySelectorAll('.lx-chip')) {
      b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); onLuxTap(b.dataset.key); };
    }
  }

  function onLuxTap(key) {
    if (completing) return;
    const s = LUXURY_SOAPS.find((x) => x.key === key);
    if (!s) return;
    if (!isLuxUnlocked(s.key)) {
      if (hooks.onLuxLocked) hooks.onLuxLocked(s);
      else if (hooks.onLocked) hooks.onLocked(s);
      else sndWood(0, 0.45);
      haptic(8);
      return;
    }
    if (!pick) {
      const n = labStock(s.key);
      updatePickHint(n ? `${s.name}: ${n} ${n === 1 ? 'Probe' : 'Proben'} im Vorrat · Anteile nimmst du für Aufträge` : `Proben von ${s.name} stellst du im Labor her`);
      clearTimeout(flashT); flashT = setTimeout(() => updatePickHint(), 2400);
      return;
    }
    const id = s.id;
    if (pick.need.has(id)) {
      if (chosen.has(id)) { chosen.delete(id); sndWood(0, 0.5); haptic(6); updatePickHint(); maybeComplete(); return; }
      chosen.add(id);
      sndDrawer(); haptic(12);
      updatePickHint();
      maybeComplete();
    } else {
      sndBuzz(); haptic([12, 40, 16]);
      updatePickHint('Die brauchst du nicht');
      clearTimeout(flashT); flashT = setTimeout(() => updatePickHint(), 1500);
      renderLux();
    }
  }

  function cellAt(px, py) {
    for (const p of placed) {
      const c = p.cell;
      const x0 = c.x0 * scale - camX, x1 = c.x1 * scale - camX;
      const y0 = bandY + c.y0 * scale, y1 = bandY + c.y1 * scale;
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) return p;
    }
    return null;
  }

  function onTap(px, py) {
    if (completing) return;
    const p = cellAt(px, py);
    if (!p) return;
    if (!isSortUnlocked(p.soap.key)) {
      if (hooks.onLocked) hooks.onLocked(p.soap);
      else sndWood(0, 0.45);
      haptic(8);
      return;
    }
    if (!pick) return;
    const id = p.soap.id;
    if (pick.need.has(id)) {
      if (chosen.has(id)) { chosen.delete(id); sndWood(0, 0.5); haptic(6); updatePickHint(); return; }
      chosen.add(id);
      sndDrawer(); haptic(12);
      popNumber(p.cell, pick.bars[id] || 1, 0);
      updatePickHint();
      maybeComplete();
    } else {
      // sanft ablehnen: Seife wackelt kurz, Hinweis erscheint, nichts wird genommen
      wrong.set(id, performance.now());
      sndBuzz(); haptic([12, 40, 16]);
      updatePickHint('Die brauchst du nicht');
      clearTimeout(flashT); flashT = setTimeout(() => updatePickHint(), 1500);
    }
  }

  function drawLock(c, x, y, s) {
    c.save();
    c.translate(x, y);
    c.lineJoin = 'round'; c.lineCap = 'round';
    // Bügel klar über dem Körper, damit es nicht wie eine Tasche wirkt
    const bowR = s * 0.26, bowY = -s * 0.06;
    c.strokeStyle = '#3c2246';
    c.lineWidth = Math.max(3.2, s * 0.16);
    c.beginPath(); c.arc(0, bowY, bowR, Math.PI, 0, false); c.stroke();
    c.strokeStyle = '#f4eaff';
    c.lineWidth = Math.max(2, s * 0.09);
    c.beginPath(); c.arc(0, bowY, bowR, Math.PI, 0, false); c.stroke();
    const bw = s * 0.78, bh = s * 0.58, br = s * 0.13;
    c.fillStyle = '#6b3fa0';
    c.strokeStyle = '#3c2246';
    c.lineWidth = Math.max(2.4, s * 0.1);
    c.beginPath(); c.roundRect(-bw / 2, s * 0.02, bw, bh, br); c.fill(); c.stroke();
    c.fillStyle = '#fff6d8';
    c.beginPath(); c.arc(0, s * 0.26, s * 0.09, 0, Math.PI * 2); c.fill();
    c.fillRect(-s * 0.04, s * 0.26, s * 0.08, s * 0.16);
    c.restore();
  }

  function drawLockBadge(c, cx, cy, price, level) {
    const label = String(price);
    c.save();
    c.font = '700 11px ui-rounded, system-ui, sans-serif';
    const tw = c.measureText(label).width;
    const w = Math.max(36, tw + 22), h = 18;
    const x = cx - w / 2, y = cy;
    c.fillStyle = 'rgba(40, 16, 50, 0.72)';
    c.strokeStyle = '#3c2246'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(x, y, w, h, 9); c.fill(); c.stroke();
    // tiny coin
    c.beginPath(); c.arc(x + 10, y + h / 2, 5, 0, Math.PI * 2);
    c.fillStyle = '#f6c74b'; c.fill();
    c.strokeStyle = '#8a5a00'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#fff8ee';
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(label, x + 18, y + h / 2 + 0.5);
    c.restore();
  }

  function drawReveal(c, cx, cy, w, h, age, t) {
    const k = Math.max(0, 1 - age / 1.45);
    if (k <= 0) return;
    const r = Math.max(w, h) * (0.7 + 0.35 * (1 - k));
    c.save();
    const g = c.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, `rgba(255, 240, 150, ${0.7 * k})`);
    g.addColorStop(0.45, `rgba(255, 210, 80, ${0.35 * k})`);
    g.addColorStop(1, 'rgba(255, 210, 80, 0)');
    c.fillStyle = g;
    c.fillRect(cx - r, cy - r, r * 2, r * 2);
    for (let i = 0; i < 10; i++) {
      const ang = t * 1.8 + i * 0.7, rad = r * (0.25 + 0.7 * ((i * 0.37 + age) % 1));
      const sx = cx + Math.cos(ang) * rad, sy = cy + Math.sin(ang) * rad * 0.86;
      const tw = (0.4 + 0.6 * k) * (4 + (i % 3));
      c.save();
      c.translate(sx, sy);
      c.rotate(ang);
      c.fillStyle = `rgba(255, 255, 230, ${0.9 * k})`;
      c.beginPath();
      c.moveTo(0, -tw); c.lineTo(tw * 0.28, 0); c.lineTo(0, tw); c.lineTo(-tw * 0.28, 0);
      c.closePath(); c.fill();
      c.restore();
    }
    c.restore();
  }

  function drawPickMark(c, cx, cy, w, h, id, t) {
    const on = chosen.has(id), need = pick.need.has(id);
    if (!need) return;
    const r = Math.max(w, h) * (on ? 0.62 : 0.56);
    const pulse = on ? 0.55 : 0.28 + 0.12 * Math.sin(t * 3 + id);
    const g = c.createRadialGradient(cx, cy, r * 0.25, cx, cy, r);
    const col = on ? '120,225,150' : '255,226,120';
    g.addColorStop(0, `rgba(${col},${pulse})`);
    g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g;
    c.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  function drawPickBadge(c, bx, by) {
    {
      const br = 15;
      c.save();
      c.fillStyle = '#4fcf7a'; c.strokeStyle = '#3c2246'; c.lineWidth = 3;
      c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill(); c.stroke();
      c.strokeStyle = '#fff'; c.lineWidth = 3.4; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(bx - 6, by + 0.5); c.lineTo(bx - 1.5, by + 5); c.lineTo(bx + 6.5, by - 4.5); c.stroke();
      c.restore();
    }
  }

  function draw(now) {
    const t = (now || 0) * 0.001;
    ctx.fillStyle = '#ffd9ea';
    ctx.fillRect(0, 0, viewW, viewH);
    if (!cabinetImg) return;

    const x0 = -camX;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cabinetImg, x0, bandY, cabW, cabH);

    for (const p of placed) {
      const cell = p.cell;
      const img = soapImgs.get(soapKey(p.soap));
      const cellW = (cell.x1 - cell.x0) * scale;
      const soapW = cellW * 0.84;
      if (img && img.width) {
        const soapH = (img.height / img.width) * soapW;
        let sx = cell.cx * scale - camX - soapW / 2;
        let sy = bandY + cell.floorY * scale - soapH - 10;
        {
          const box = canvas.getBoundingClientRect();
          soapRects.set(p.soap.key, {
            left: box.left + sx, top: box.top + sy, width: soapW, height: soapH,
            right: box.left + sx + soapW, bottom: box.top + sy + soapH,
          });
        }
        if (pick) {
          const wt = wrong.get(p.soap.id);
          if (wt != null) { const a = (performance.now() - wt) / 420; if (a < 1) sx += Math.sin(a * 22) * 6 * (1 - a); else wrong.delete(p.soap.id); }
          if (chosen.has(p.soap.id)) sy -= 5;
          drawPickMark(ctx, sx + soapW / 2, sy + soapH / 2, soapW, soapH, p.soap.id, t);
        }
        const locked = !isSortUnlocked(p.soap.key);
        const revAt = reveals.get(p.soap.id);
        if (locked) {
          ctx.save();
          ctx.filter = 'brightness(0.68) saturate(0.7)';
          ctx.drawImage(img, sx, sy, soapW, soapH);
          ctx.restore();
          ctx.fillStyle = 'rgba(40, 16, 50, 0.2)';
          ctx.fillRect(sx - 2, sy - 2, soapW + 4, soapH + 4);
          const mx = sx + soapW / 2, my = sy + soapH * 0.38;
          drawLock(ctx, mx, my - 6, Math.max(22, soapW * 0.38));
          drawLockBadge(ctx, mx, sy + soapH * 0.72, sortPrice(p.soap.key), sortLevel(p.soap.key));
        } else {
          ctx.drawImage(img, sx, sy, soapW, soapH);
          if (revAt != null) {
            const age = (performance.now() - revAt) / 1000;
            if (age < 1.45) drawReveal(ctx, sx + soapW / 2, sy + soapH / 2, soapW, soapH, age, t);
            else reveals.delete(p.soap.id);
          }
        }
        if (pick && chosen.has(p.soap.id)) drawPickBadge(ctx, sx + soapW * 0.92, sy + soapH * 0.05);
      }
      // subtle gold sparkles around unlocked soaps
      if (isSortUnlocked(p.soap.key)) for (const st of p.stars) {
        const sx = (cell.x0 + st.lx * (cell.x1 - cell.x0)) * scale - camX;
        const sy = bandY + (cell.openTop + st.ly * (cell.floorY - cell.openTop)) * scale;
        const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * st.sp + st.ph));
        drawStar(ctx, sx, sy, st.r, 0.35 + 0.5 * tw, st.ph * 0.3);
      }
    }
    syncLabels();
  }

  function tick(now) {
    if (!running) return;
    if (!dragging) {
      if (Math.abs(vel) > 0.05) {
        camX += vel;
        vel *= 0.925;
      } else vel = 0;
      if (camX < 0) { camX += (0 - camX) * 0.35; vel *= 0.5; if (Math.abs(camX) < 0.4 && Math.abs(vel) < 0.2) { camX = 0; vel = 0; } }
      else if (camX > maxCam) { camX += (maxCam - camX) * 0.35; vel *= 0.5; if (Math.abs(camX - maxCam) < 0.4 && Math.abs(vel) < 0.2) { camX = maxCam; vel = 0; } }
    }
    draw(now);
    raf = requestAnimationFrame(tick);
  }

  function onDown(e) {
    downX = e.clientX; downY = e.clientY; downT = performance.now(); moved = 0;
    dragging = true;
    vel = 0;
    lastPX = e.clientX;
    lastPT = performance.now();
    canvas.setPointerCapture?.(e.pointerId);
  }
  function onMove(e) {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - lastPX;
    moved = Math.max(moved, Math.abs(e.clientX - downX), Math.abs(e.clientY - downY));
    camX -= dx;
    const dt = Math.max(8, now - lastPT);
    vel = -dx * (16 / dt);
    lastPX = e.clientX;
    lastPT = now;
    camX = Math.max(-40, Math.min(maxCam + 40, camX)); // slight rubber overscroll while dragging
  }
  function onUp(e) {
    if (!dragging) return;
    dragging = false;
    try { canvas.releasePointerCapture?.(e.pointerId); } catch (_) { /* ignore */ }
    if (e.type === 'pointerup' && moved < 10 && performance.now() - downT < 600) {
      vel = 0;
      const box = canvas.getBoundingClientRect();
      onTap(e.clientX - box.left, e.clientY - box.top);
    }
  }

  function onResize() { layout(); draw(performance.now()); }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onUp);
  window.addEventListener('resize', onResize);

  const api = {
    get running() { return running; },
    get camX() { return camX; },
    get camMin() { return 0; },
    get camMax() { return maxCam; },
    get cabinetX() { return 0; },
    jump(x) { camX = Math.max(0, Math.min(maxCam, +x || 0)); vel = 0; },
    screenOf(key) {
      const p = placed.find((x) => x.soap.key === key);
      if (!p) return null;
      const cell = p.cell;
      return {
        key,
        x: cell.cx * scale - camX,
        y: bandY + ((cell.openTop + cell.floorY) / 2) * scale,
        locked: !isSortUnlocked(key),
      };
    },
    screenRect(key) {
      const hit = soapRects.get(key);
      if (hit && hit.width > 2) return { ...hit };
      const p = placed.find((x) => x.soap.key === key);
      if (!p || !canvas) return null;
      const box = canvas.getBoundingClientRect();
      const cell = p.cell;
      const cellW = (cell.x1 - cell.x0) * scale;
      const soapW = cellW * 0.84;
      const soapH = soapW * 0.72;
      const sx = cell.cx * scale - camX - soapW / 2;
      const sy = bandY + cell.floorY * scale - soapH - 10;
      return {
        left: box.left + sx, top: box.top + sy, width: soapW, height: soapH,
        right: box.left + sx + soapW, bottom: box.top + sy + soapH,
      };
    },
    hasChosen(key) {
      const lux = LUXURY_SOAPS.find((x) => x.key === key);
      if (lux) return chosen.has(lux.id);
      const p = placed.find((x) => x.soap.key === key);
      return !!(p && chosen.has(p.soap.id));
    },
    get chosenIds() { return [...chosen]; },
    focus(key) {
      const p = placed.find((x) => x.soap.key === key);
      if (!p) return null;
      camX = Math.max(0, Math.min(maxCam, p.cell.cx * scale - viewW / 2));
      vel = 0;
      return this.screenOf(key);
    },
    tapKey(key) {
      if (!isDebug()) return false;
      if (LUXURY_SOAPS.some((x) => x.key === key)) { onLuxTap(key); return true; }
      this.focus(key);
      const s = this.screenOf(key);
      if (!s) return false;
      const box = canvas.getBoundingClientRect();
      onTap(s.left + s.width / 2 - box.left, s.top + s.height / 2 - box.top);
      return true;
    },
    reveal(key) {
      const p = placed.find((x) => x.soap.key === key);
      if (!p) return;
      reveals.set(p.soap.id, performance.now());
      const el = document.createElement('div');
      el.className = 'shelf-pop';
      el.innerHTML = `<div class="popup sort-new">+ ${p.soap.name}</div>`;
      if (labelsEl) labelsEl.appendChild(el);
      pops.push({ el, cell: p.cell, until: performance.now() + 2200, kind: 'unlock' });
      syncLabels();
    },
    async start() {
      running = true;
      await loadAssets();
      if (!running) return;
      ready = true;
      layout();
      fillSoaps();
      layout();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },
    stop() {
      running = false;
      for (const q of pops) q.el.remove();
      pops = [];
      clearTimeout(completing); completing = 0; clearTimeout(flashT);
      pick = null; chosen = new Set(); updatePickHint();
      dragging = false;
      vel = 0;
      cancelAnimationFrame(raf);
    },
    refresh() {
      if (!ready) return;
      layout();
      fillSoaps();
      layout();
    },
    resetCam() { camX = 0; vel = 0; },
    debugState() { return pick ? { need: [...pick.need], chosen: [...chosen], bars: pick.bars } : null; },
  };
  if (isDebug() && typeof window !== 'undefined') window.__apo = api;
  return api;
}
