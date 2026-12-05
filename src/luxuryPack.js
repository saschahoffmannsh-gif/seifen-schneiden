// Probe an der Geschenktheke: nach dem Küchen-Schnitt bleibt ein kleines
// Würfelhäufchen in der offenen Schachtel (folgt dem Päckchen beim Wegwischen).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CUBE } from './config.js';
import { PKG } from './packages.js';
import { TABLE_Y } from './setting/wall.js';
import { paintLuxFace, LUX_TILE_W, LUX_TILE_H, luxMetal, luxRough } from './luxuryLooks.js';

const N_SLICES = 2;
const CUBES_PER = 4;
const CUBE_S = CUBE * 1.7;
const BAR = { w: 0.20, h: 0.42, d: 0.13 };

function faceTexture(soap) {
  const c = document.createElement('canvas');
  c.width = LUX_TILE_W; c.height = LUX_TILE_H;
  const g = c.getContext('2d', { willReadFrequently: true });
  paintLuxFace(g, soap, 0, 0, LUX_TILE_W, LUX_TILE_H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function matFor(soap, map = null) {
  const col = new THREE.Color().setRGB(soap.base[0], soap.base[1], soap.base[2], THREE.SRGBColorSpace);
  return new THREE.MeshStandardMaterial({
    color: col,
    map: map || null,
    roughness: Math.min(0.42, luxRough(soap)),
    metalness: Math.min(0.38, Math.max(0.18, luxMetal(soap))),
    emissive: col,
    emissiveIntensity: 0.2,
    envMapIntensity: 0.7,
  });
}

export class LuxuryPack {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.bar = null;
    this.cubes = [];
    this.from = [];
    this.to = [];
    this.fly = [];
    this.t = 0;
    this.lux = null;
    this.follow = new THREE.Vector3();
    this._maps = [];
    this.slices = 0;
    this.cubeCount = 0;
    this.cutFrac = 0;
    this.mode = null; // 'cut' | 'pile'
    this.barH = BAR.h;
  }

  get rich() { return this.slices >= N_SLICES; }
  get ready() { return this.slices >= 1; }
  get done() { return this.slices >= N_SLICES; }
  get cutting() { return this.mode === 'cut'; }

  _clearMeshes() {
    for (const o of [this.bar, ...this.cubes]) {
      if (!o) continue;
      this.group.remove(o);
      if (o.geometry && o !== this.bar) { /* shared cube geo disposed below */ }
    }
    if (this.bar && this.bar.geometry) this.bar.geometry.dispose();
    if (this._cubeGeo) { this._cubeGeo.dispose(); this._cubeGeo = null; }
    if (this._bodyMat) { this._bodyMat.dispose(); this._bodyMat = null; }
    for (const t of this._maps) t.dispose();
    this._maps = [];
    this.bar = null;
    this.cubes = [];
    this.from = [];
    this.to = [];
    this.fly = [];
  }

  /** Platz des Mini-Stücks: klar rechts neben der Schachtel, etwas zum Spieler.
   *  So kann das Messer quer über dem Stück liegen, ohne die Kundenseife zu überdecken. */
  barOrigin(origin = this.follow) {
    return new THREE.Vector3(origin.x + PKG.w * 0.86, TABLE_Y, origin.z + PKG.d * 0.18);
  }

  /** Kompaktes 2×2×2-Häufchen in der Schachtelmitte, auf der gepackten Seife, klar innerhalb der Wände.
   *  SOAP_TOP: Standard-Schachtel, liegende Seife (Höhe 0,36, Skala 0,85, fit.s 1) plus Bodenwand. */
  pileTargets(origin) {
    const SOAP_TOP = PKG.wall + 0.18 * 0.85 * 2;
    const ox = origin.x;
    const oy = origin.y + SOAP_TOP + CUBE_S * 0.48;
    const oz = origin.z;
    const gap = CUBE_S * 1.05;
    const out = [];
    const spots = [
      [-0.5, 0, -0.5], [0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5],
      [-0.5, 1, -0.5], [0.5, 1, -0.5], [-0.5, 1, 0.5], [0.5, 1, 0.5],
    ];
    for (const [cx, cy, cz] of spots) {
      out.push(new THREE.Vector3(
        ox + cx * gap,
        oy + cy * CUBE_S * 0.98,
        oz + cz * gap,
      ));
    }
    return out;
  }

  /**
   * Startet das Handschnitt-Stück. origin = Paket-Position (Tisch).
   */
  begin(soap, origin) {
    this.clear();
    this.lux = soap;
    this.follow.copy(origin);
    this.slices = 0;
    this.cubeCount = 0;
    this.cutFrac = 0;
    this.mode = 'cut';
    this.barH = BAR.h;
    const map = faceTexture(soap);
    this._maps.push(map);
    this._bodyMat = matFor(soap, map);
    const p = this.barOrigin(origin);
    this.bar = new THREE.Mesh(new RoundedBoxGeometry(BAR.w, this.barH, BAR.d, 3, 0.028), this._bodyMat);
    this.bar.position.set(p.x, p.y + this.barH / 2, p.z);
    this.bar.rotation.y = -0.18;
    this.group.add(this.bar);
    this._cubeGeo = new RoundedBoxGeometry(CUBE_S, CUBE_S, CUBE_S, 2, 0.01);
    this.group.visible = true;
  }

  /** Oberkante / Unterkante des noch stehenden Stücks (Welt). */
  barTop() { return this.bar ? this.bar.position.y + this.barH * this.bar.scale.y / 2 : TABLE_Y + this.barH; }
  barBottom() { return this.bar ? this.bar.position.y - this.barH * this.bar.scale.y / 2 : TABLE_Y; }

  /** Pose für das Küchenmesser quer über dem Mini-Stück. frac 0 = oben, 1 = durch. */
  knifePose(frac) {
    const p = this.barOrigin();
    // Klinge steht sichtbar über dem Stück (nicht hinter der Goldkante versteckt).
    const top = this.barTop() + 0.05;
    const bot = this.barBottom() + 0.012;
    const y = top + (bot - top) * Math.max(0, Math.min(1, frac));
    // Vor der Vorderseite des Stücks, Klingenfläche zur Kamera, quer über die Breite.
    // scale 0,34 bleibt rechts der Schachtel (bar bei 0,86·PKG.w).
    return { x: p.x, y, z: p.z + 0.11, rx: 0, ry: -0.18, rz: -0.08, scale: 0.34 };
  }

  /** Schneidefortschritt setzen (0..1). Bei 1 ist die Scheibe durch. */
  setCut(frac) {
    if (this.mode !== 'cut' || this.done) return false;
    this.cutFrac = Math.max(0, Math.min(1, frac));
    return this.cutFrac >= 0.985;
  }

  /** Eine durchgeschnittene Scheibe in Würfel verwandeln, die in die Schachtel fallen. */
  finishSlice() {
    if (this.mode !== 'cut' || this.done) return false;
    if (this.cutFrac < 0.85) return false;
    const origin = this.follow;
    const start = new THREE.Vector3();
    if (this.bar) this.bar.getWorldPosition(start);
    start.y = this.barTop() - 0.04;
    const all = this.pileTargets(origin);
    const mat = this._bodyMat || (this.bar && this.bar.material);
    for (let i = 0; i < CUBES_PER; i++) {
      const destI = this.cubeCount + i;
      if (destI >= all.length) break;
      const m = new THREE.Mesh(this._cubeGeo, mat);
      const jitter = (i - 1.5) * 0.03;
      m.position.set(start.x + jitter, start.y, start.z + 0.02);
      this.group.add(m);
      this.cubes.push(m);
      this.from.push(m.position.clone());
      this.to.push(all[destI]);
      this.fly.push(0);
    }
    this.cubeCount += CUBES_PER;
    this.slices += 1;
    this.cutFrac = 0;
    // Stück wird kürzer, bleibt auf dem Tisch stehen
    const left = Math.max(0.28, 1 - this.slices / N_SLICES * 0.48);
    this.bar.scale.set(1, left, 1);
    this.bar.position.y = this.barOrigin().y + (this.barH * left) / 2;
    if (this.done) {
      // Reststück nach kurzem Moment ausblenden
      this._hideBarIn = 0.28;
    }
    return true;
  }

  /** Küchen-Schnitt über der Schachtel: kein Mini-Stück, nur Zähler und später das Häufchen. */
  beginKitchen(soap, origin) {
    this.clear();
    this.lux = soap;
    this.follow.copy(origin);
    this.slices = 0;
    this.cubeCount = 0;
    this.cutFrac = 0;
    this.mode = 'cut';
    this.group.visible = true;
  }

  /** Eine fertige Küchen-Scheibe zählen (Würfel kommen aus der Physik). */
  noteSlice() {
    if (this.done) return false;
    this.slices += 1;
    this.cutFrac = 0;
    return true;
  }

  /** Lose Würfel als dauerhaftes Häufchen übernehmen (folgt dem Päckchen). */
  adopt(list, origin, dy = 0) {
    if (origin) this.follow.copy(origin);
    if (!this._cubeGeo) this._cubeGeo = new RoundedBoxGeometry(CUBE, CUBE, CUBE, 2, 0.008);
    if (!this._bodyMat && this.lux) this._bodyMat = matFor(this.lux);
    const mat = this._bodyMat;
    const src = list && list.length ? list : null;
    if (src) {
      for (const c of src) {
        const m = new THREE.Mesh(this._cubeGeo, mat);
        m.position.set(c.x, c.y + dy, c.z);
        this.group.add(m);
        this.cubes.push(m);
        this.from.push(m.position.clone());
        this.to.push(m.position.clone());
        this.fly.push(1);
      }
    } else {
      const all = this.pileTargets(this.follow);
      for (const dest of all) {
        const m = new THREE.Mesh(this._cubeGeo, mat);
        m.position.copy(dest);
        m.position.y += dy;
        this.group.add(m);
        this.cubes.push(m);
        this.from.push(m.position.clone());
        this.to.push(m.position.clone());
        this.fly.push(1);
      }
    }
    this.cubeCount = this.cubes.length;
    this.mode = 'pile';
    if (this.bar) this.bar.visible = false;
    this.group.visible = true;
  }

  /** Nach dem Schneiden: Reststück weg, Würfel bleiben als Häufchen. */
  finish() {
    if (this.bar) this.bar.visible = false;
    this.mode = 'pile';
    this.cutFrac = 0;
    // bereits fliegende Würfel landen, restliche sitzen
    for (let i = 0; i < this.cubes.length; i++) {
      if (this.fly[i] < 1 && this.to[i]) {
        // weiterfliegen lassen
      }
    }
  }

  /** Paket bewegt sich (Wisch/Versand): Würfel und Mini-Stück folgen dem Offset. */
  setOrigin(pos) {
    if (!this.group.visible || !this.lux) return;
    const dx = pos.x - this.follow.x, dz = pos.z - this.follow.z;
    if (!dx && !dz) return;
    this.follow.copy(pos);
    if (this.bar) { this.bar.position.x += dx; this.bar.position.z += dz; }
    for (const c of this.cubes) { c.position.x += dx; c.position.z += dz; }
    for (const p of this.to) { p.x += dx; p.z += dz; }
    for (const p of this.from) { p.x += dx; p.z += dz; }
  }

  update(dt) {
    if (!this.group.visible) return;
    if (this._hideBarIn != null) {
      this._hideBarIn -= dt;
      if (this.bar) {
        const k = Math.max(0, this._hideBarIn / 0.28);
        this.bar.scale.x = k;
        this.bar.scale.z = k;
        if (k <= 0) { this.bar.visible = false; this._hideBarIn = null; this.mode = 'pile'; }
      }
    }
    for (let i = 0; i < this.cubes.length; i++) {
      if (this.fly[i] >= 1) continue;
      this.fly[i] = Math.min(1, this.fly[i] + dt / 0.55);
      const e = this.fly[i];
      const s = e * e * (3 - 2 * e);
      const a = this.from[i], b = this.to[i];
      if (!a || !b) continue;
      const lift = Math.sin(Math.min(1, e) * Math.PI) * 0.28;
      const m = this.cubes[i];
      m.position.set(
        a.x + (b.x - a.x) * s,
        a.y + (b.y - a.y) * s + lift,
        a.z + (b.z - a.z) * s,
      );
      m.rotation.x = e * 0.22 + (i % 3) * 0.07;
      m.rotation.y = e * 0.35 + i * 0.4;
      m.rotation.z = e * 0.1;
    }
  }

  has() { return this.group.visible && !!this.lux; }

  stop(hide = true) {
    this.mode = null;
    if (hide) this.clear();
  }

  clear() {
    this.mode = null;
    this.lux = null;
    this.slices = 0;
    this.cubeCount = 0;
    this.cutFrac = 0;
    this._hideBarIn = null;
    this.group.visible = false;
    this._clearMeshes();
  }
}

export const SAMPLE_SLICES = N_SLICES;
export const SAMPLE_CUBES_PER = CUBES_PER;
