// Gemaltes Seifenregal (SS-20): 2D-Panorama, Schrank fest in der Welt,
// Kamera fährt beim Wischen mit Schwung und Endanschlag.
import { SOAP_LIST, SHELF_SOAP_LIST } from './soaps.js';
import cabinetUrl from './assets/shelf/cabinet-12col.webp';
import cabinetMeta from './assets/shelf/cabinet-12col.json';

const soapUrlByKey = import.meta.glob('./assets/shelf/soap-*.webp', { eager: true, import: 'default' });
const soapUrl = (key) => soapUrlByKey[`./assets/shelf/soap-${key}.webp`];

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
  if (raw && Array.isArray(raw.items)) return { items: raw.items, caption: raw.caption || '' };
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

export function mountApothecary(canvas, getItems) {
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const labelsEl = document.getElementById('shelf-labels');
  const msg = document.getElementById('shelf-msg');

  let running = false, raf = 0, ready = false;
  let camX = 0, vel = 0, dragging = false, lastPX = 0, lastPT = 0;
  let scale = 1, bandY = 0, cabW = 0, cabH = 0, viewW = 0, viewH = 0, maxCam = 0;
  let placed = []; // { soap, pieces, cell, stars: [{lx,ly,r,ph}] }
  let pills = [];
  let seen = new Map(), pops = [], isVorrat = false;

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
    const topHUD = head ? Math.max(0, head.getBoundingClientRect().bottom - box.top) + 4 : 80;
    const hintTop = hint ? hint.getBoundingClientRect().top - box.top : viewH - 56;
    const botHUD = Math.max(0, viewH - hintTop) + 4;
    const bandH = Math.max(140, viewH - topHUD - botHUD);
    bandY = topHUD;
    scale = bandH / cabinetMeta.height;
    cabW = cabinetMeta.width * scale;
    cabH = cabinetMeta.height * scale;
    maxCam = Math.max(0, cabW - viewW);
    camX = Math.max(0, Math.min(maxCam, camX));
  }

  function fillSoaps() {
    const { items, caption } = pack(getItems);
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
      el.className = 'shelf-pill';
      el.textContent = p.soap.name;
      labelsEl.appendChild(el);
      pills.push({ el, cell: p.cell });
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
    const now = performance.now();
    pops = pops.filter((q) => { if (now > q.until) { q.el.remove(); return false; } return true; });
    for (const q of pops) {
      const x = q.cell.cx * scale - camX, y = bandY + q.cell.openTop * scale + 18;
      q.el.style.transform = `translate(${x}px, ${y}px)`;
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
        const sx = cell.cx * scale - camX - soapW / 2;
        const sy = bandY + cell.floorY * scale - soapH - 10;
        ctx.drawImage(img, sx, sy, soapW, soapH);
      }
      // subtle gold sparkles around the soap
      for (const st of p.stars) {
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
  }

  function onResize() { layout(); draw(performance.now()); }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onUp);
  window.addEventListener('resize', onResize);

  return {
    get running() { return running; },
    get camX() { return camX; },
    get camMin() { return 0; },
    get camMax() { return maxCam; },
    get cabinetX() { return 0; },
    jump(x) { camX = Math.max(0, Math.min(maxCam, +x || 0)); vel = 0; },
    async start() {
      running = true;
      await loadAssets();
      if (!running) return;
      ready = true;
      layout();
      fillSoaps();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },
    stop() {
      running = false;
      for (const q of pops) q.el.remove();
      pops = [];
      dragging = false;
      vel = 0;
      cancelAnimationFrame(raf);
    },
    refresh() {
      if (!ready) return;
      layout();
      fillSoaps();
    },
    resetCam() { camX = 0; vel = 0; },
  };
}
