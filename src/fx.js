// SS-26: leichtes Spielgefühl – Staub, Wackeln, Funkeln, fliegende Münzen, Wisch-Spur.
// Kleine Pools, keine schwere Physik, respektiert prefers-reduced-motion.
import * as THREE from 'three';

const MAX_DUST = 96;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion();
const _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);

const reduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let layer = null, scene = null, camera = null;
let dust = null;
let shakeA = 0, shakeT = 0, shakeDur = 0;
const punches = []; // { obj, t, dur, amt, sx, sy, sz }

function ensureLayer() {
  if (layer) return layer;
  layer = document.getElementById('fx-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  return layer;
}

function initDust(sc) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_DUST);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MAX_DUST; i++) { mesh.setMatrixAt(i, _zero); mesh.setColorAt(i, _c.setRGB(1, 1, 1)); }
  mesh.count = MAX_DUST;
  sc.add(mesh);
  dust = {
    mesh,
    p: new Float32Array(MAX_DUST * 3),
    v: new Float32Array(MAX_DUST * 3),
    life: new Float32Array(MAX_DUST),
    max: new Float32Array(MAX_DUST),
    size: new Float32Array(MAX_DUST),
    next: 0,
    alive: 0,
  };
}

export const fx = {
  init(sc, cam) {
    scene = sc; camera = cam;
    initDust(sc);
    ensureLayer();
  },

  /** Feiner Seifenstaub an einer Weltposition (Farbe als [r,g,b] 0..1). */
  dust(x, y, z, rgb = [1, 0.55, 0.7], n = 16) {
    if (!dust || reduce()) return;
    const count = Math.min(n, 36);
    for (let k = 0; k < count; k++) {
      const i = dust.next;
      dust.next = (dust.next + 1) % MAX_DUST;
      if (dust.life[i] <= 0) dust.alive++;
      const o = i * 3;
      dust.p[o] = x + (Math.random() - 0.5) * 0.08;
      dust.p[o + 1] = y + (Math.random() - 0.5) * 0.05;
      dust.p[o + 2] = z + (Math.random() - 0.5) * 0.08;
      dust.v[o] = (Math.random() - 0.5) * 0.7;
      dust.v[o + 1] = 0.25 + Math.random() * 0.7;
      dust.v[o + 2] = (Math.random() - 0.5) * 0.55;
      dust.max[i] = 0.35 + Math.random() * 0.28;
      dust.life[i] = dust.max[i];
      dust.size[i] = 0.018 + Math.random() * 0.028;
      const j = 0.75 + Math.random() * 0.35;
      dust.mesh.setColorAt(i, _c.setRGB(rgb[0] * j, rgb[1] * j, rgb[2] * j));
    }
    dust.mesh.instanceColor.needsUpdate = true;
  },

  /** Kurzes Kamerawackeln (Amplitude in Welt-Einheiten, Dauer in s). */
  shake(amp = 0.02, dur = 0.1) {
    if (reduce()) return;
    shakeA = Math.max(shakeA, amp);
    shakeT = 0;
    shakeDur = Math.max(shakeDur, dur);
  },

  /** Squash/Stretch an einem 3D-Objekt, das seine Skalierung selbst setzt: nur kurz überlagern. */
  punch(obj, amt = 0.08, dur = 0.22) {
    if (!obj || reduce()) return;
    punches.push({ obj, t: 0, dur, amt, sx: obj.scale.x, sy: obj.scale.y, sz: obj.scale.z });
  },

  /** Wisch-Streifen auf dem Bildschirm (dir: -1 links / +1 rechts). */
  whoosh(dir = 1) {
    if (reduce()) return;
    const root = ensureLayer();
    for (let i = 0; i < 10; i++) {
      const s = document.createElement('i');
      s.className = 'fx-streak';
      const y = 20 + Math.random() * 58;
      s.style.top = y + 'vh';
      s.style.setProperty('--dir', dir >= 0 ? '1' : '-1');
      s.style.setProperty('--d', (i * 0.05).toFixed(2) + 's');
      s.style.width = 24 + Math.random() * 36 + 'vw';
      s.style.opacity = String(0.5 + Math.random() * 0.45);
      root.appendChild(s);
      setTimeout(() => s.remove(), 1400);
    }
  },

  /** Kleine 2D-Konfetti/Funkeln um ein Element oder die Bildmitte (Level-up, Sterne). */
  sparkle(el, n = 18) {
    if (reduce()) return;
    const root = ensureLayer();
    let cx = innerWidth / 2, cy = innerHeight * 0.42;
    if (el && el.getBoundingClientRect) {
      const r = el.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    }
    const colors = ['#ff6f91', '#ffc75f', '#6fd3ff', '#8ce99a', '#c39bff', '#fff3a6'];
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      s.className = 'fx-spark';
      const a = Math.random() * Math.PI * 2, sp = 28 + Math.random() * 70;
      s.style.left = cx + 'px';
      s.style.top = cy + 'px';
      s.style.setProperty('--dx', Math.cos(a) * sp + 'px');
      s.style.setProperty('--dy', Math.sin(a) * sp - 20 + 'px');
      s.style.background = colors[i % colors.length];
      s.style.setProperty('--d', (Math.random() * 0.12).toFixed(2) + 's');
      root.appendChild(s);
      setTimeout(() => s.remove(), 800);
    }
  },

  /**
   * Münzen fliegen von (sx,sy) – oder der Bildmitte – zum Münzzähler und lassen ihn hochzählen.
   * onArrive wird einmal am Ende aufgerufen (z. B. setCoins).
   */
  coinFly(sx, sy, count = 6, onArrive) {
    const dest = document.getElementById('coins');
    if (!dest) { onArrive && onArrive(); return; }
    if (reduce()) { onArrive && onArrive(); return; }
    const root = ensureLayer();
    const to = dest.getBoundingClientRect();
    const tx = to.left + to.width * 0.3, ty = to.top + to.height / 2;
    const x0 = sx == null ? innerWidth / 2 : sx;
    const y0 = sy == null ? innerHeight * 0.48 : sy;
    const n = Math.max(1, Math.min(10, count | 0));
    let left = n;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = 'fx-coin coin';
      el.style.left = x0 + (Math.random() - 0.5) * 24 + 'px';
      el.style.top = y0 + (Math.random() - 0.5) * 16 + 'px';
      el.style.setProperty('--tx', (tx - x0) + 'px');
      el.style.setProperty('--ty', (ty - y0) + 'px');
      el.style.setProperty('--d', (0.04 * i).toFixed(2) + 's');
      root.appendChild(el);
      setTimeout(() => {
        el.remove();
        dest.classList.add('bump');
        setTimeout(() => dest.classList.remove('bump'), 220);
        if (--left === 0 && onArrive) onArrive();
      }, 520 + i * 40);
    }
  },

  update(dt, cam) {
    if (dust && dust.alive) {
      for (let i = 0; i < MAX_DUST; i++) {
        if (dust.life[i] <= 0) continue;
        const o = i * 3;
        dust.life[i] -= dt;
        if (dust.life[i] <= 0) { dust.mesh.setMatrixAt(i, _zero); dust.alive--; continue; }
        dust.v[o + 1] -= 4.2 * dt;
        dust.v[o] *= 1 - 1.8 * dt; dust.v[o + 2] *= 1 - 1.8 * dt;
        dust.p[o] += dust.v[o] * dt;
        dust.p[o + 1] += dust.v[o + 1] * dt;
        dust.p[o + 2] += dust.v[o + 2] * dt;
        const u = Math.max(0, dust.life[i] / dust.max[i]);
        const s = dust.size[i] * (0.4 + 0.6 * Math.min(1, u * 2));
        _p.set(dust.p[o], dust.p[o + 1], dust.p[o + 2]);
        _q.setFromEuler(_e.set(0, i * 0.7, 0));
        _s.set(s, s, s);
        dust.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      }
      dust.mesh.instanceMatrix.needsUpdate = true;
    }

    if (shakeDur > 0 && cam && !reduce()) {
      shakeT += dt;
      if (shakeT >= shakeDur) { shakeDur = 0; shakeA = 0; }
      else {
        const fall = 1 - shakeT / shakeDur;
        const a = shakeA * fall * fall;
        cam.position.x += (Math.random() * 2 - 1) * a;
        cam.position.y += (Math.random() * 2 - 1) * a * 0.6;
      }
    }

    for (let i = punches.length - 1; i >= 0; i--) {
      const p = punches[i];
      p.t += dt;
      const t = Math.min(1, p.t / p.dur);
      // squash: kurz breiter/flacher, dann zurück
      const wave = Math.sin(t * Math.PI);
      const sx = p.sx * (1 + p.amt * wave), sy = p.sy * (1 - p.amt * 0.7 * wave), sz = p.sz * (1 + p.amt * 0.5 * wave);
      p.obj.scale.set(sx, sy, sz);
      if (t >= 1) { p.obj.scale.set(p.sx, p.sy, p.sz); punches.splice(i, 1); }
    }
  },
};
