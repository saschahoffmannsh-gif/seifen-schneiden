// Lose Würfel: ein vorab reservierter Pool in EINEM InstancedMesh (ein Draw Call).
// SS-25: leichte Eigenphysik ohne Engine – Pop nach außen/oben, Tumble, Rutschen über
// die Restseife (auch nach links/rechts), dann Schale (milde Sprünge, Reibung, Schlaf).
// Liegende Würfel werden eingefroren. Keine Allokationen im Frame.
import * as THREE from 'three';
import { BOWL, CUBE, PHYS, MOULD_CUBES } from './config.js';

const MAX = PHYS.maxCubes;
const HALF = CUBE / 2;

// Höhenfeld über dem Schalenboden: so stapeln sich gelandete Würfel, ohne Würfel-Würfel-Kollision
const GRID = Math.ceil((BOWL.rimR * 2) / CUBE) + 2;
const GRID_OFF = (GRID * CUBE) / 2;

// Schüttgut-Verhalten des Haufens
const PILE = {
  repose: 0.45,     // etwas steiler, Haufen bleibt mittiger
  slideSpeed: 0.52,
  outward: 0.06,    // kaum nach außen, damit der Haufen in der Mitte bleibt
  maxHops: 70,
};
const ACTIVE_CAP = 700;  // weiches Limit: langsame Würfel in der Schale früher einschlafen
const NB_X = [1, -1, 0, 0, 1, 1, -1, -1];
const NB_Z = [0, 0, 1, -1, 1, -1, 1, -1];
const NB_W = [1, 1, 1, 1, Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2];

// Klinge unter der Scheibe: hebt gerade gelöste Würfel leicht von der Schnittfläche ab
export const BLADE = {
  lift: CUBE * 0.35,      // kurzer, kleiner Impuls von der Klinge, dann sofort der Pop
  ramp: CUBE * 1.0,
  height: 0.17,
  push: CUBE * 0.07,
  stick: [0, 0.04],       // kaum liegen bleiben – die Schicht bricht sofort
};

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(CUBE * 0.94, CUBE * 0.94, CUBE * 0.94);
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);

export class LooseCubes {
  constructor(scene, geometry, material) {
    this.mesh = new THREE.InstancedMesh(geometry, material, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const col = new THREE.Color(1, 1, 1);
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, _zero); this.mesh.setColorAt(i, col); }
    this.mesh.count = 0; // es werden nur so viele gezeichnet, wie schon benutzt wurden
    scene.add(this.mesh);

    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.rot = new Float32Array(MAX * 3);   // Euler-Winkel
    this.spin = new Float32Array(MAX * 3);  // Winkelgeschwindigkeit
    this.state = new Uint8Array(MAX);       // 0 frei, 1 fliegt, 2 liegt (eingefroren)
    this.type = new Int8Array(MAX).fill(-1);
    this.cell = new Int16Array(MAX).fill(-1); // Höhenfeld-Zelle, auf der der Würfel liegt
    this.hops = new Uint8Array(MAX);
    this.hit = new Uint8Array(MAX);         // 1 = erster Aufprall schon hörbar gemacht
    this.stick = new Float32Array(MAX);     // Restzeit „liegt auf der Klinge“ (s)
    this.lastCell = new Int16Array(MAX).fill(-1); // Zelle, auf der das Gefälle zuletzt geprüft wurde
    this.sliding = new Uint8Array(MAX);           // 1 = rutscht gerade zur nächsten Zelle          // wie oft der Würfel schon hangabwärts weitergerutscht ist
    this.heights = new Float32Array(GRID * GRID);
    this.next = 0;
    this.used = 0;
    this.activeCount = 0;
    this.typeCounts = new Int32Array(80);  // Würfel je Sorte in der Schale (60 Regal-Sorten + Luxus-IDs 60–66)
    this.blockTop = -1;                   // Oberkante des Seifenblocks (Kollision)
    this.blockHalfX = 0; this.blockHalfZ = 0;
    this.onLand = null;                   // Callback für Klick-Geräusch
    // Schräg gekippte Seife (Schneiden): Schnittfläche als Rutsche, in Block-Koordinaten.
    // m = Block->Welt, inv = Welt->Block (Elemente einer Matrix4), Flächen-z abhängig von der Höhe.
    this.slope = { on: false, m: new Float32Array(16), inv: new Float32Array(16), halfX: 0, topY: 0, bottomY: 0,
      cutZ: 0, frontZ: 0, uncutTop: 0, colTop: new Float32Array(64), nCols: 0, lipFrontZ: 0, lipBottomY: 0, backZ: 0,
      bladeOn: false, bladeZ: 0, bladeY: 0, bladeVy: 0, bladeX0: 0, bladeTan: 0 };   // Klinge: Ebene z, Höhe der Schneide, Geschwindigkeit (Block-y/s)
    this.dirtyMin = MAX; this.dirtyMax = -1;
    this.colMin = MAX; this.colMax = -1;
    this.catchBox = null;             // Probe: Würfel fallen in die Schachtel statt in die Schale
  }

  /** Schachtel als Auffang (Boden + Wände). box = {x,z,hw,hd,floorY,rimY} oder null. */
  setCatchBox(box) {
    this.catchBox = box || null;
    this.heights.fill(box ? box.floorY : 0);
  }

  /** Liegende und noch fliegende Würfel als einfache Liste (für das Häufchen nach der Probe). */
  snapshot() {
    const out = [], col = new THREE.Color();
    for (let i = 0; i < this.used; i++) {
      if (!this.state[i]) continue;
      const o = i * 3;
      this.mesh.getColorAt(i, col);
      out.push({ x: this.pos[o], y: this.pos[o + 1], z: this.pos[o + 2], r: col.r, g: col.g, b: col.b });
    }
    return out;
  }

  /** Einen Würfel aus dem Pool holen. Ist der Pool voll, wird der älteste recycelt. */
  spawn(x, y, z, r, g, b, typeId, rotX = 0) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    if (this.used < MAX) { this.used++; this.mesh.count = this.used; }
    if (this.state[i] === 2) this.unsettle(i);
    if (this.state[i] !== 1) this.activeCount++;
    if (this.type[i] >= 0) this.typeCounts[this.type[i]]--;
    this.type[i] = typeId; this.typeCounts[typeId]++;
    this.state[i] = 1;
    this.hops[i] = 0; this.hit[i] = 0; this.lastCell[i] = -1; this.sliding[i] = 0;
    const o = i * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.rot[o] = rotX; this.rot[o + 1] = (Math.random() - 0.5) * 0.4; this.rot[o + 2] = (Math.random() - 0.5) * 0.4;
    // SS-25: Pop nach oben/außen, seitlich weg, Tumble um alle Achsen
    this.spin[o] = (Math.random() - 0.5) * 16;
    this.spin[o + 1] = (Math.random() - 0.5) * 14;
    this.spin[o + 2] = (Math.random() - 0.5) * 16;
    if (this.slope.on) {
      const sl = this.slope, e = sl.inv, m = sl.m;
      const lx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const pop = 0.28 + Math.random() * 0.42;                 // aus der Fläche / leicht nach oben
      const side = (lx >= 0 ? 1 : -1) * (0.04 + Math.random() * 0.12) + (Math.random() - 0.5) * 0.10;
      const along = -0.06 + Math.random() * 0.26;               // wenig nach vorne, manche leicht nach hinten (Schalenmitte/hinten)
      this.vel[o]     =  m[0] * side - m[4] * along + m[8] * pop;
      this.vel[o + 1] =  m[1] * side - m[5] * along + m[9] * pop;
      this.vel[o + 2] =  m[2] * side - m[6] * along + m[10] * pop;
      this.stick[i] = sl.bladeOn ? BLADE.stick[0] + Math.random() * (BLADE.stick[1] - BLADE.stick[0]) : 0;
      // Probe: extra Schwung nach vorne-unten, damit die Würfel sichtbar in den Karton fallen
      if (this.catchBox) {
        this.vel[o + 1] -= 1.35;
        this.vel[o + 2] += 0.4;
        this.stick[i] = 0;
      }
    } else {
      this.vel[o] = (Math.random() - 0.5) * 0.25;
      this.vel[o + 1] = 0.15 + Math.random() * 0.35;
      this.vel[o + 2] = (Math.random() - 0.5) * 0.25;
      this.stick[i] = 0;
    }
    this.mesh.setColorAt(i, _tmpColor.setRGB(r, g, b));
    if (i < this.colMin) this.colMin = i;
    if (i > this.colMax) this.colMax = i;
    this.writeMatrix(i);
  }

  unsettle(i) {
    const c = this.cell[i];
    if (c >= 0) this.heights[c] = Math.max(0, this.heights[c] - CUBE);
    this.cell[i] = -1;
  }

  /** Ein fester Physik-Schritt der Länge h für alle fliegenden Würfel. */
  step(h) {
    this.slideN = 0;                     // Würfel, die gerade über die Schräge rutschen (für das leise Rutschgeräusch)
    if (this.activeCount === 0) return;
    const P = this.pos, V = this.vel, R = this.rot, S = this.spin;
    const g = PHYS.gravity * h;
    const slope = (BOWL.rimR - BOWL.floorR) / BOWL.height;
    for (let i = 0; i < this.used; i++) {
      if (this.state[i] !== 1) continue;
      const o = i * 3;
      V[o + 1] -= g;
      let x = P[o] + V[o] * h, y = P[o + 1] + V[o + 1] * h, z = P[o + 2] + V[o + 2] * h;
      R[o] += S[o] * h; R[o + 1] += S[o + 1] * h; R[o + 2] += S[o + 2] * h;

      // 1) Oberseite des restlichen Seifenblocks: Würfel hüpfen ab und purzeln seitlich runter
      if (this.blockTop > 0 && V[o + 1] < 0 &&
          Math.abs(x) < this.blockHalfX && Math.abs(z) < this.blockHalfZ &&
          y - HALF < this.blockTop && y > this.blockTop - 0.12) {
        y = this.blockTop + HALF;
        V[o + 1] = -V[o + 1] * 0.35;
        V[o] += (x >= 0 ? 1 : -1) * 0.5;
        V[o + 2] += 0.3;
      }

      // 1b) schräge Seife: auf der Schnittfläche rutschen, an der Stufe der angeschnittenen Scheibe
      //     und an der Brett-Leiste kippen/purzeln, unten frei in die Schale fallen.
      //     Probe: unterhalb des Kartonrands ist die Seife vorbei — frei in die Schachtel fallen.
      const fallingIn = this.catchBox && y < this.catchBox.rimY + 0.25;
      if (this.slope.on && !fallingIn) {
        const sl = this.slope, e = sl.inv;
        const lx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const ly = e[1] * x + e[5] * y + e[9] * z + e[13];
        const lz = e[2] * x + e[6] * y + e[10] * z + e[14];
        const sideLimit = sl.halfX + HALF * 0.12;
        if (lx > -sideLimit && lx < sideLimit && ly > sl.lipBottomY - HALF * 0.5 && ly < sl.topY + HALF && lz > sl.backZ) {
          let f = Math.max(this.surfZ(ly - HALF * 0.8, lx), this.surfZ(ly + HALF * 0.8, lx));
          // Klinge: zwischen Schneide und Rücken liegt die Klingenflanke etwas vor der Schnittfläche;
          // direkt hinter der Schneide wächst das Anheben (Keil) -> Reihe für Reihe heben sich die Würfel ab
          let onBlade = false;
          const by = sl.bladeY + (lx - sl.bladeX0) * sl.bladeTan;   // schräge Schneide: Höhe hier
          if (sl.bladeOn && ly > by && ly < by + BLADE.height + HALF && lz > sl.bladeZ - 0.02) {
            const t = Math.min(1, (ly - by) / BLADE.ramp), bf = sl.bladeZ + BLADE.lift * t * t * (3 - 2 * t);
            if (bf > f) { f = bf; onBlade = true; }
          }
          if (f > -1e8 && lz < f + HALF && lz > f - 0.3) {
            const m = sl.m;
            this.slideN++;
            // Normale (Block +z) und Rutschrichtung (Block -y) in Weltkoordinaten
            const nx = m[8], ny = m[9], nz = m[10];
            let pen = f + HALF - lz;
            // von der Klinge nur sanft angehoben (begrenzter Weg pro Schritt), an Stufen wie bisher
            if (onBlade && pen > BLADE.push) pen = BLADE.push;
            x += nx * pen; y += ny * pen; z += nz * pen;
            const vn = V[o] * nx + V[o + 1] * ny + V[o + 2] * nz;
            if (vn < 0) {
              const k = onBlade ? 1 : 1 + (pen > HALF * 0.5 ? 0.45 : 0.12);    // über eine Stufe gehoben: kleiner Hüpfer
              V[o] -= k * vn * nx; V[o + 1] -= k * vn * ny; V[o + 2] -= k * vn * nz;
            }
            const r01 = ((i * 0.6180339) % 1);
            const ux = -m[4], uy = -m[5], uz = -m[6];             // hangabwärts
            const vt = V[o] * ux + V[o + 1] * uy + V[o + 2] * uz;
            let nv;
            if (onBlade && this.stick[i] > 0) {
              // liegt auf der Klinge: geht mit, wenn sie weiter nach unten fährt, sonst ruht er; wackelt minimal
              this.stick[i] -= h;
              const target = Math.max(0, -sl.bladeVy);
              nv = vt + (target - vt) * 0.35;
              S[o] = S[o] * 0.85 + (Math.random() - 0.5) * 1.4;
              S[o + 1] *= 0.8; S[o + 2] = S[o + 2] * 0.85 + (Math.random() - 0.5) * 1.0;
            } else {
              // wenig Reibung, damit sie seitlich wegwandern und nicht als Säule rutschen
              const mu = onBlade ? 0.06 + 0.1 * r01 : 0.04 + 0.12 * r01;
              const fr = mu * PHYS.gravity * h * Math.abs(ny);
              nv = vt > 0 ? Math.max(0, vt - fr) : Math.min(0, vt + fr);
              const roll = r01 > 0.3 ? -nv / CUBE * (0.45 + 0.7 * r01) : 0;
              S[o] += (roll - S[o]) * 0.12;
              S[o + 1] *= 0.96; S[o + 2] *= 0.96;
              if (pen > HALF * 0.5) S[o] -= 8 + 10 * r01;
            }
            V[o] += (nv - vt) * ux; V[o + 1] += (nv - vt) * uy; V[o + 2] += (nv - vt) * uz;
            // Kanten links/rechts: nach außen schieben, dann frei fallen
            const edgeAmt = Math.max(0, (Math.abs(lx) - (sl.halfX - CUBE)) / (CUBE + HALF * 0.12));
            if (edgeAmt > 0) {
              const sgn = lx >= 0 ? 1 : -1;
              const push = (0.5 + 0.7 * edgeAmt) * h;          // nur leicht über die Kante, nicht seitlich davonfliegen
              V[o] += m[0] * sgn * push; V[o + 1] += m[1] * sgn * push; V[o + 2] += m[2] * sgn * push;
            }
          }
        }
      }

      // 2) Schachtel (Probe) oder Schalenwand (Küche)
      const box = this.catchBox;
      if (box) {
        if (y < box.rimY + 0.25) {
          const minX = box.x - box.hw, maxX = box.x + box.hw;
          const minZ = box.z - box.hd, maxZ = box.z + box.hd;
          if (x < minX) { x = minX; if (V[o] < 0) V[o] *= -0.18; }
          else if (x > maxX) { x = maxX; if (V[o] > 0) V[o] *= -0.18; }
          if (z < minZ) { z = minZ; if (V[o + 2] < 0) V[o + 2] *= -0.18; }
          else if (z > maxZ) { z = maxZ; if (V[o + 2] > 0) V[o + 2] *= -0.18; }
        }
      } else {
      const maxR = BOWL.floorR + Math.min(Math.max(y, 0), BOWL.height) * slope - HALF;
      const rr = x * x + z * z;
      if (rr > maxR * maxR) {
        const r = Math.sqrt(rr) || 1, invL = 1 / Math.sqrt(1 + slope * slope);
        const onx = (x / r) * invL, ony = -slope * invL, onz = (z / r) * invL;
        const penW = r - maxR;
        x -= onx * penW; y -= ony * penW; z -= onz * penW;
        const vn = V[o] * onx + V[o + 1] * ony + V[o + 2] * onz;
        if (vn > 0) {
          const e = vn > 1.2 ? 1.22 : 1.12;   // leichter Bounce, bei Tempo etwas mehr
          V[o] -= e * vn * onx; V[o + 1] -= e * vn * ony; V[o + 2] -= e * vn * onz;
        }
        // hangabwärts an der Innenwand (nach innen und unten)
        const tr = -slope * invL, ty = -invL;
        const boost = 2.4 * h;
        V[o] += (x / r) * tr * boost; V[o + 1] += ty * boost; V[o + 2] += (z / r) * tr * boost;
        V[o] *= 0.98; V[o + 2] *= 0.98;
      }
      }

      // 3) Boden bzw. Höhenfeld der schon liegenden Würfel
      const c = this.cellAt(x, z);
      const ground = this.heights[c];
      if (y - HALF <= ground && V[o + 1] <= 0) {
        y = ground + HALF;
        V[o + 1] = -V[o + 1] * (V[o + 1] < -0.6 ? 0.32 : 0.16);
        // Geräusch genau beim ersten Aufprall (nicht erst beim Liegenbleiben nach dem Rutschen)
        if (!this.hit[i]) {
          this.hit[i] = 1;
          V[o] *= 0.55; V[o + 2] *= 0.55;   // erster Aufprall: Seitwärts-Tempo weg, bleibt mittiger
          if (this.onLand) this.onLand();
        }
        // Schüttgut: Ist ein Nachbar deutlich tiefer, rollt/rutscht der Würfel dorthin (animiert,
        // über die normale Physik), statt hier liegen zu bleiben. So entsteht ein flacher Hügel.
        // Gefälle nur prüfen, wenn der Würfel eine neue Zelle erreicht (nicht in jedem Schritt)
        let dn = -1;
        if (c !== this.lastCell[i]) {
          this.lastCell[i] = c;
          dn = this.hops[i] < PILE.maxHops ? this.downhill(c, ground) : -1;
          this.sliding[i] = dn >= 0 ? 1 : 0;
        }
        if (dn >= 0) {
          this.hops[i]++;
          const tx = ((dn % GRID) + 0.5) * CUBE - GRID_OFF, tz = (((dn / GRID) | 0) + 0.5) * CUBE - GRID_OFF;
          let dx = tx - x, dz = tz - z;
          const dl = Math.sqrt(dx * dx + dz * dz) || 1;
          dx /= dl; dz /= dl;
          // leicht nach außen rollen (weg von der Mitte), damit sich die Schale füllt
          const ox = box ? x - box.x : x, oz = box ? z - box.z : z;
          const rl = Math.sqrt(ox * ox + oz * oz);
          if (rl > 1e-3) { dx += (ox / rl) * PILE.outward; dz += (oz / rl) * PILE.outward; }
          const sp = PILE.slideSpeed + Math.random() * 0.25;
          V[o] = V[o] * 0.3 + dx * sp; V[o + 2] = V[o + 2] * 0.3 + dz * sp;
          S[o] = dz * 9; S[o + 2] = -dx * 9;      // kippt in Rutschrichtung
        } else if (!this.sliding[i]) {
          // Boden: bei Tempo gleiten, bei langsamer Fahrt stärker bremsen (0,5–1 s)
          const spd2pre = V[o] * V[o] + V[o + 2] * V[o + 2];
          const damp = spd2pre > 0.20 ? 0.93 : spd2pre > 0.06 ? 0.87 : 0.78;
          V[o] *= damp; V[o + 2] *= damp;
          S[o] *= 0.82; S[o + 1] *= 0.82; S[o + 2] *= 0.82;
          if (box) {
            const bx = x - box.x, bz = z - box.z;
            const rl = Math.sqrt(bx * bx + bz * bz);
            if (rl > 0.06) {
              const pull = rl * 5.5 * h;
              V[o] -= (bx / rl) * pull; V[o + 2] -= (bz / rl) * pull;
            }
          } else {
          const rl = Math.sqrt(x * x + z * z);
          if (rl > 0.42) {
            const pull = (rl - 0.32) * 6.0 * h;
            V[o] -= (x / rl) * pull; V[o + 2] -= (z / rl) * pull;
          }
          if (Math.abs(x) > 0.52) V[o] -= Math.sign(x) * (Math.abs(x) - 0.48) * 10 * h;
          // zu weit vorn in der Schale: etwas nach hinten zur Mitte ziehen
          if (z > 0.22) V[o + 2] -= (z - 0.12) * 1.8 * h;
          }
          const spd2 = V[o] * V[o] + V[o + 2] * V[o + 2];
          if (this.activeCount > ACTIVE_CAP && y < 0.5 && spd2 < 0.55) {
            P[o] = x; P[o + 1] = y; P[o + 2] = z; this.settle(i); continue;
          }
          if (V[o + 1] < 0.28 && spd2 < 0.03) {
            // vor dem Einfrieren nochmal prüfen: inzwischen können hier andere Würfel liegen
            if (this.hops[i] < PILE.maxHops && this.downhill(c, ground) >= 0) { this.lastCell[i] = -1; P[o] = x; P[o + 1] = y; P[o + 2] = z; this.writeMatrix(i); continue; }
            P[o] = x; P[o + 1] = y; P[o + 2] = z;
            this.settle(i);
            continue;
          }
        } else {
          // rutscht gerade: kaum Reibung, bis die nächste Zelle erreicht ist (Notbremse, falls er hängt)
          V[o] *= 0.995; V[o + 2] *= 0.995;
          if (V[o] * V[o] + V[o + 2] * V[o + 2] < 0.01) this.sliding[i] = 0;
        }
      }
      P[o] = x; P[o + 1] = y; P[o + 2] = z;
      this.writeMatrix(i);
    }
  }

  /** Flächen-z der Schräge auf Höhe ly (Block-Koordinaten); -1e9 = keine Fläche. */
  surfZ(ly, lx) {
    const sl = this.slope;
    if (ly > sl.topY) return -1e9;
    // schräge Klinge: je Würfelspalte unterschiedlich tief geschnitten
    let ut = sl.uncutTop;
    if (sl.nCols > 0 && lx !== undefined) { let c = Math.floor((lx + sl.halfX) / (2 * sl.halfX) * sl.nCols); c = c < 0 ? 0 : c >= sl.nCols ? sl.nCols - 1 : c; ut = sl.colTop[c]; }
    if (ly >= ut) return sl.cutZ;                // schon geschnitten: Fläche hinter der Scheibe
    if (ly >= sl.bottomY) return sl.frontZ;               // noch stehender Rest der Scheibe (Stufe)
    if (ly >= sl.lipBottomY) return sl.lipFrontZ;         // Leiste des Bretts
    return -1e9;
  }

  cellAt(x, z) {
    let cx = Math.floor((x + GRID_OFF) / CUBE), cz = Math.floor((z + GRID_OFF) / CUBE);
    cx = cx < 0 ? 0 : cx >= GRID ? GRID - 1 : cx;
    cz = cz < 0 ? 0 : cz >= GRID ? GRID - 1 : cz;
    return cz * GRID + cx;
  }

  /** Tiefste Nachbarzelle (8er-Nachbarschaft), die mehr als PILE.repose tiefer liegt, sonst -1. */
  downhill(c, h) {
    const cx = c % GRID, cz = (c / GRID) | 0;
    const limR = BOWL.floorR - HALF;
    let best = -1, bestDrop = PILE.repose * CUBE;
    const d0 = (Math.random() * 8) | 0;             // zufällige Reihenfolge bei Gleichstand
    for (let dd = 0; dd < 8; dd++) {
      const d = (d0 + dd) & 7;
      const nx = cx + NB_X[d], nz = cz + NB_Z[d];
      if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
      const wx = (nx + 0.5) * CUBE - GRID_OFF, wz = (nz + 0.5) * CUBE - GRID_OFF;
      if (!this.catchBox && wx * wx + wz * wz > limR * limR) continue;
      const drop = (h - this.heights[nz * GRID + nx]) * NB_W[d]; // diagonal weiter weg -> Gefälle kleiner
      if (drop > bestDrop) { bestDrop = drop; best = nz * GRID + nx; }
    }
    return best;
  }

  /** Würfel zur Ruhe bringen: auf seiner aktuellen Zelle einfrieren (kein Springen). */
  settle(i) {
    const o = i * 3, P = this.pos;
    const c = this.cellAt(P[o], P[o + 2]);
    P[o + 1] = this.heights[c] + HALF;
    this.heights[c] += CUBE * 0.92;
    this.cell[i] = c;
    // Lage leicht schief, aber flach -> sieht nach echtem Haufen aus
    this.rot[o] = (Math.random() - 0.5) * 0.3;
    this.rot[o + 2] = (Math.random() - 0.5) * 0.3;
    this.state[i] = 2;
    this.activeCount--;
    this.writeMatrix(i);
  }

  writeMatrix(i) {
    const o = i * 3;
    _p.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]);
    _q.setFromEuler(_e.set(this.rot[o], this.rot[o + 1], this.rot[o + 2]));
    _m.compose(_p, _q, _s);
    this.mesh.setMatrixAt(i, _m);
    if (i < this.dirtyMin) this.dirtyMin = i;
    if (i > this.dirtyMax) this.dirtyMax = i;
  }

  /** Einmal pro Frame: nur den geänderten Bereich zur GPU hochladen. */
  flush() {
    if (this.colMax >= 0) {
      const c = this.mesh.instanceColor;
      c.clearUpdateRanges();
      c.addUpdateRange(this.colMin * 3, (this.colMax - this.colMin + 1) * 3);
      c.needsUpdate = true;
      this.colMin = MAX; this.colMax = -1;
    }
    if (this.dirtyMax < 0) return;
    const attr = this.mesh.instanceMatrix;
    attr.clearUpdateRanges();
    attr.addUpdateRange(this.dirtyMin * 16, (this.dirtyMax - this.dirtyMin + 1) * 16);
    attr.needsUpdate = true;
    this.dirtyMin = MAX; this.dirtyMax = -1;
  }

  /** Schmelz-Animation: alle Würfel flacher und tiefer machen (t = 0..1). Nur im Ofen-Schritt. */
  melt(t) {
    const k = 1 - t;
    _s.set(CUBE * 0.94 * (1 + t * 0.5), CUBE * 0.94 * Math.max(0.02, k), CUBE * 0.94 * (1 + t * 0.5));
    for (let i = 0; i < this.used; i++) {
      if (this.state[i] !== 2) continue;
      const o = i * 3;
      _p.set(this.pos[o], this.pos[o + 1] * k, this.pos[o + 2]);
      _q.setFromEuler(_e.set(this.rot[o] * k, this.rot[o + 1], this.rot[o + 2] * k));
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.needsUpdate = true;
    _s.set(CUBE * 0.94, CUBE * 0.94, CUBE * 0.94);
  }

  /** Durchschnittliche Füllhöhe in der Schale (für die geschmolzene Seife). */
  fillHeight() {
    let n = 0; for (let i = 0; i < this.used; i++) if (this.state[i]) n++;
    // Füllhöhe wie vor Runde 17 (feine Würfel, 0.45 Volumen je ganze Seife): die geschmolzene Seife bleibt gleich hoch
    const vol = n / MOULD_CUBES * 0.45;
    return vol / (Math.PI * BOWL.floorR * BOWL.floorR);
  }

  /** Schale leeren (nach dem Herausnehmen der fertigen Seife). */
  clear() {
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, _zero); }
    this.state.fill(0); this.type.fill(-1); this.cell.fill(-1); this.heights.fill(0); this.hops.fill(0); this.lastCell.fill(-1); this.sliding.fill(0);
    this.typeCounts.fill(0);
    this.next = 0; this.used = 0; this.activeCount = 0; this.mesh.count = 0;
    if (this.catchBox) this.heights.fill(this.catchBox.floorY);
    this.dirtyMin = 0; this.dirtyMax = MAX - 1;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const _tmpColor = new THREE.Color();
