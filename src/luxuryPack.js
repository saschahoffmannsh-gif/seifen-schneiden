// Kurze Probe-Animation an der Geschenktheke: ein Mini-Stück der Luxusseife
// erscheint über der offenen Schachtel, ein paar Würfel lösen sich und fallen
// hinein. Kein eigener Bildschirm, läuft im bestehenden Pack-Schritt.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CUBE } from './config.js';
import { TABLE_SPOT, PKG } from './packages.js';
import { paintLuxFace, LUX_TILE_W, LUX_TILE_H, luxMetal, luxRough } from './luxuryLooks.js';

const N_CUBES = 5;
const BAR_S = 0.22;
const CUBE_S = CUBE * 1.2;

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
  return new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : new THREE.Color().setRGB(soap.base[0], soap.base[1], soap.base[2], THREE.SRGBColorSpace),
    map: map || null,
    roughness: luxRough(soap),
    metalness: luxMetal(soap),
    envMapIntensity: 1.15,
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
    this.t = 0;
    this.playing = false;
    this.lux = null;
    this.follow = new THREE.Vector3();
    this._onDone = null;
    this._maps = [];
  }

  _clearMeshes() {
    for (const o of [this.bar, ...this.cubes]) {
      if (!o) continue;
      this.group.remove(o);
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m !== this.bar) { /* dispose below */ }
    }
    for (const t of this._maps) t.dispose();
    this._maps = [];
    this.bar = null;
    this.cubes = [];
  }

  /** Würfelziele: vordere rechte Ecke der offenen Schachtel, leicht versetzt. */
  targets(origin) {
    // Häufchen vorn oben auf der gepackten Seife, nicht am Boden der Schachtel
    const ox = origin.x + 0.08;
    const oy = origin.y + PKG.h * 0.58;
    const oz = origin.z + PKG.d * 0.08;
    const out = [];
    for (let i = 0; i < N_CUBES; i++) {
      const col = i % 3, row = Math.floor(i / 3);
      out.push(new THREE.Vector3(
        ox + col * CUBE_S * 1.25,
        oy + row * CUBE_S * 1.15,
        oz + ((i % 3) - 1) * CUBE_S * 0.7,
      ));
    }
    return out;
  }

  /**
   * Startet den Schnitt. origin = Paket-Position (Tisch).
   * onDone nach ~0.85 s. Bereits liegende Proben bleiben, bis clear().
   */
  play(soap, origin, onDone) {
    this.stop(false);
    this.lux = soap;
    this.follow.copy(origin);
    const map = faceTexture(soap);
    this._maps.push(map);
    const bodyMat = matFor(soap, map);
    const bw = 0.42 * BAR_S / 0.22, bh = 0.70 * BAR_S / 0.22, bd = 0.22 * BAR_S / 0.22;
    const barGeo = new RoundedBoxGeometry(bw, bh, bd, 3, 0.03);
    this.bar = new THREE.Mesh(barGeo, bodyMat);
    const start = new THREE.Vector3(origin.x + 0.15, origin.y + 0.55, origin.z + 0.08);
    this.bar.position.copy(start);
    this.bar.rotation.z = -0.12;
    this.group.add(this.bar);

    const cubeGeo = new RoundedBoxGeometry(CUBE_S, CUBE_S, CUBE_S, 2, 0.008);
    this.from = [];
    this.to = this.targets(origin);
    this.cubes = [];
    for (let i = 0; i < N_CUBES; i++) {
      const m = new THREE.Mesh(cubeGeo, bodyMat);
      const fx = start.x + (i - 2) * 0.018;
      const fy = start.y - bh * 0.15;
      const fz = start.z + 0.02;
      m.position.set(fx, fy, fz);
      m.visible = false;
      this.group.add(m);
      this.cubes.push(m);
      this.from.push(new THREE.Vector3(fx, fy, fz));
    }
    this.group.visible = true;
    this.t = 0;
    this.playing = true;
    this._onDone = onDone || null;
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
    if (!this.playing) return;
    this.t += dt;
    const T_BAR = 0.18, T_CUT = 0.72;
    if (this.bar) {
      const k = Math.min(1, this.t / T_BAR);
      const s = k * k * (3 - 2 * k);
      this.bar.scale.setScalar(s);
      if (this.t > 0.35) {
        const fade = Math.min(1, (this.t - 0.35) / 0.4);
        this.bar.position.y += dt * 0.15;
        this.bar.material && (this.bar.scale.setScalar(Math.max(0.01, 1 - fade)));
        if (fade >= 1) this.bar.visible = false;
      }
    }
    for (let i = 0; i < this.cubes.length; i++) {
      const delay = 0.12 + i * 0.07;
      const u = (this.t - delay) / (T_CUT - 0.1);
      const m = this.cubes[i];
      if (u < 0) { m.visible = false; continue; }
      m.visible = true;
      const e = Math.min(1, u);
      const s = e * e * (3 - 2 * e);
      const a = this.from[i], b = this.to[i];
      const lift = Math.sin(Math.min(1, e) * Math.PI) * 0.22;
      m.position.set(
        a.x + (b.x - a.x) * s,
        a.y + (b.y - a.y) * s + lift,
        a.z + (b.z - a.z) * s,
      );
      m.rotation.x = e * 1.4;
      m.rotation.y = e * 0.8 + i * 0.4;
    }
    if (this.t >= T_CUT + 0.12) {
      this.playing = false;
      if (this.bar) this.bar.visible = false;
      const cb = this._onDone;
      this._onDone = null;
      if (cb) cb();
    }
  }

  /** Proben bleiben in der Schachtel sichtbar (nach der Animation). */
  has() { return this.group.visible && !!this.lux; }

  stop(hide = true) {
    this.playing = false;
    this._onDone = null;
    if (hide) this.clear();
  }

  clear() {
    this.playing = false;
    this.lux = null;
    this.group.visible = false;
    this._clearMeshes();
  }
}
