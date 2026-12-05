// SS-36: Labor (Vorschlag 1, warm-alchemistisch). Eigene kleine Three.js-Szene im Menü-Overlay.
// Gleiche Holzwand, Bretter, Lichterkette, lila Wandschrank, honigfarbene Arbeitsplatte, gleiches Licht
// und gleicher Blickwinkel wie Küche und Theke (siehe scene.js / setting/wall.js), dazu:
//   Kupferkessel mit Seifenmasse auf Messingständer, Holzform, Messingwaage, Holzlöffel und
//   auf dem mittleren Brett sieben beschriftete Gläser mit den Luxus-Zusätzen.
// Herstellen-Animation: Glas fliegt zum Kessel und rieselt den Zusatz hinein, die Masse färbt sich,
// der Kessel gießt in die Holzform, die fertige Luxusseife springt heraus.
// Billig gehalten: Texturen einmalig per Canvas, keine Shadow-Maps, Rendern nur solange das Labor offen ist.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WALL_Z, TABLE_Y, CABINET } from './setting/wall.js';
import { makeWoodTexture, makeBoardTexture, makeShadeTexture, makeBlobTexture, makeEnvTexture, rng } from './setting/textures.js';
import { LUXURY_SOAPS } from './luxury.js';
import { paintLuxFace } from './luxuryLooks.js';

const WALL_W = 24, WALL_H = 7;
const SHELVES = [{ y: 0.6, w: 14.0, x: -0.4 }, { y: 1.6, w: 14.0, x: -0.4 }, { y: 2.5, w: 14.0, x: -0.4 }];
const SHELF_D = 0.36, SHELF_T = 0.07;
const SHELF_FRONT_Z = WALL_Z + SHELF_D + 0.005;
const Z_MID = WALL_Z + SHELF_D * 0.5;

// Platz der Dinge auf der Arbeitsplatte
const KETTLE = { x: -0.25, z: -0.62, stand: 0.24 };
const MOLD = { x: 1.12, z: -0.38, w: 0.66, d: 0.44, h: 0.15, wall: 0.06 };
const SCALE = { x: -1.2, z: -0.18 };
const JAR = { r: 0.15, h: 0.33, gap: 0.46 };
const CREAM = new THREE.Color('#f1e4cc');

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _c = new THREE.Color(), _dir = new THREE.Vector3();

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - (1 - x) * (1 - x);
const backOut = (x) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const hex = (rgb) => new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);

function batch(geo, mat) {
  const items = [];
  return {
    add(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) { items.push([x, y, z, sx, sy, sz, rx, ry, rz]); },
    build(parent) {
      if (!items.length) return null;
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach(([x, y, z, sx, sy, sz, rx, ry, rz], i) => {
        _q.setFromEuler(_e.set(rx, ry, rz));
        mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      parent.add(mesh);
      return mesh;
    },
  };
}

function glowTexture(inner = 'rgba(255,214,140,0.85)', mid = 'rgba(255,190,110,0.32)') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, inner); rg.addColorStop(0.35, mid); rg.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sparkTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 14);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,250,225,0.95)'; g.lineCap = 'round';
  for (const [len, w, a] of [[30, 3, 0], [30, 3, Math.PI / 2], [16, 2, Math.PI / 4], [16, 2, -Math.PI / 4]]) {
    g.lineWidth = w; g.beginPath();
    g.moveTo(32 - Math.cos(a) * len, 32 - Math.sin(a) * len); g.lineTo(32 + Math.cos(a) * len, 32 + Math.sin(a) * len); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const css = (rgb, k = 1) => `rgb(${Math.round(Math.min(1, rgb[0] * k) * 255)},${Math.round(Math.min(1, rgb[1] * k) * 255)},${Math.round(Math.min(1, rgb[2] * k) * 255)})`;

/** Füllung eines Zusatz-Glases: Grundton mit Flocken, Perlen, Fasern oder Glitzer je Sorte. */
function fillTexture(s) {
  const W = 128, H = 96;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const r = rng(s.id * 7 + 3);
  g.fillStyle = css(s.base); g.fillRect(0, 0, W, H);
  const light = css(s.light), acc = css(s.accent), base2 = css(s.base, 0.82);
  if (s.key === 'aloevera') {
    // Gel mit Blattstückchen
    for (let i = 0; i < 26; i++) { g.fillStyle = i % 3 ? acc : light; g.globalAlpha = 0.55; g.beginPath(); g.ellipse(r() * W, r() * H, 4 + r() * 6, 2 + r() * 3, r() * 3, 0, 7); g.fill(); }
  } else if (s.key === 'perle') {
    for (let i = 0; i < 120; i++) {
      const x = r() * W, y = r() * H, rr = 3 + r() * 3.5;
      const gr = g.createRadialGradient(x - rr * 0.35, y - rr * 0.35, 0.5, x, y, rr);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, i % 4 ? '#f3ece2' : '#efe2f0'); gr.addColorStop(1, '#bfae98');
      g.globalAlpha = 1; g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
    }
  } else if (s.key === 'seide') {
    g.lineWidth = 1.3;
    for (let i = 0; i < 70; i++) { g.strokeStyle = i % 2 ? light : acc; g.globalAlpha = 0.6; g.beginPath(); const x = r() * W, y = r() * H; g.moveTo(x, y); g.quadraticCurveTo(x + 10 - r() * 20, y + 8, x + 14 - r() * 28, y + 12 - r() * 6); g.stroke(); }
  } else {
    // Metall- und Diamantflocken: viele kleine helle/dunkle Plättchen
    const n = s.key === 'diamant' ? 160 : 190;
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * H, a = 2 + r() * 5, b = 1.5 + r() * 3.5;
      g.globalAlpha = 0.85; g.fillStyle = i % 3 === 0 ? acc : i % 3 === 1 ? light : base2;
      g.save(); g.translate(x, y); g.rotate(r() * 3); g.fillRect(-a / 2, -b / 2, a, b); g.restore();
    }
    g.globalAlpha = 1; g.fillStyle = '#ffffff';
    for (let i = 0; i < (s.key === 'diamant' ? 40 : 18); i++) { g.beginPath(); g.arc(r() * W, r() * H, 0.9 + r() * 1.2, 0, 7); g.fill(); }
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Papier-Etikett mit Sortennamen (wie auf dem Entwurf). */
function labelTexture(text, sub) {
  const W = 256, H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#f6ecd6'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#a98758'; g.lineWidth = 6; g.strokeRect(8, 8, W - 16, H - 16);
  g.fillStyle = '#4a2f1d'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 54;
  g.font = `italic 600 ${fs}px Georgia, 'Times New Roman', serif`;
  while (g.measureText(text).width > W - 34 && fs > 26) { fs -= 2; g.font = `italic 600 ${fs}px Georgia, 'Times New Roman', serif`; }
  g.fillText(text, W / 2, sub ? H * 0.4 : H * 0.53);
  if (sub) { g.font = `600 30px Georgia, serif`; g.fillStyle = '#7a5a3a'; g.fillText(sub, W / 2, H * 0.76); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createLab(canvas, { onJarTap } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#d8c3a6');
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envSrc = makeEnvTexture();
  const env = pmrem.fromEquirectangular(envSrc).texture;
  envSrc.dispose(); pmrem.dispose();
  scene.environment = env; scene.environmentIntensity = 0.4;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // Licht wie in der Küche
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0xa8744c, 1.25));
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.4);
  sun.position.set(1.5, 4, 2.5); scene.add(sun);
  const fireLight = new THREE.PointLight(0xff8a3d, 0.5, 2.6, 1.6);
  fireLight.position.set(KETTLE.x, TABLE_Y + 0.2, KETTLE.z + 0.45); scene.add(fireLight);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
  const viewDir = new THREE.Vector3(0.18, 0.68, 1).normalize();

  // ---------- Arbeitsplatte, Wand, Bretter (wie Küche) ----------
  const TABLE_FRONT = 7, TABLE_W = 20, tableDepth = TABLE_FRONT - WALL_Z;
  const tableTex = makeWoodTexture({ w: 512, h: 1024, planks: 4, seed: 7, aniso, tones: ['#c88e52', '#d0985a', '#bf864b', '#d4a063', '#c58d55'] });
  tableTex.repeat.set(TABLE_W / 1.8, tableDepth / 3.6);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(TABLE_W, tableDepth), new THREE.MeshLambertMaterial({ map: tableTex }));
  table.rotation.x = -Math.PI / 2; table.position.set(0, TABLE_Y, (TABLE_FRONT + WALL_Z) / 2);
  scene.add(table);

  const room = new THREE.Group(); scene.add(room);
  const wallTex = makeWoodTexture({ w: 512, h: 1024, planks: 4, seed: 9, tones: ['#a06a42', '#a9744a', '#98633d', '#ad794d', '#9c6840'], aniso });
  wallTex.repeat.set(WALL_W / 1.2, WALL_H / 2.4);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(WALL_W, WALL_H), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.82, metalness: 0, envMap: env, envMapIntensity: 0.3, color: 0xfff1e4 }));
  wall.position.set(0, TABLE_Y + WALL_H / 2, WALL_Z); room.add(wall);

  const shadeMat = new THREE.MeshBasicMaterial({ map: makeShadeTexture(), transparent: true, depthWrite: false });
  const blobMat = new THREE.MeshBasicMaterial({ map: makeBlobTexture(), transparent: true, depthWrite: false });
  const plane = new THREE.PlaneGeometry(1, 1);
  const shades = batch(plane, shadeMat), blobs = batch(plane, blobMat);
  shades.add(0, TABLE_Y + 0.22, WALL_Z + 0.003, WALL_W, 0.45, 1, 0, 0, Math.PI);
  shades.add(0, TABLE_Y + 0.002, WALL_Z + 0.16, WALL_W, 0.32, 1, -Math.PI / 2, 0, 0);
  for (const sh of SHELVES) shades.add(sh.x, sh.y - SHELF_T - 0.2, WALL_Z + 0.003, sh.w + 0.3, 0.42, 1);
  const floorBlob = (x, z, sx, sz) => { blobs.add(x, TABLE_Y + 0.002, z, sx, sz, 1, -Math.PI / 2, 0, 0); blobs.add(x, TABLE_Y + 0.003, z, sx * 0.55, sz * 0.5, 1, -Math.PI / 2, 0, 0); };
  const shelfBlob = (x, y, sx, sz) => { blobs.add(x, y + 0.002, Z_MID, sx, sz, 1, -Math.PI / 2, 0, 0); blobs.add(x, y + 0.003, Z_MID, sx * 0.55, sz * 0.5, 1, -Math.PI / 2, 0, 0); };

  const boardMat = new THREE.MeshStandardMaterial({ map: makeBoardTexture({ aniso, tone: '#c18a4c' }), roughness: 0.72, metalness: 0, envMap: env, envMapIntensity: 0.35 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2d2622, metalness: 0.6, roughness: 0.55, envMap: env, envMapIntensity: 0.6 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const brackets = batch(box, iron);
  for (const sh of SHELVES) {
    const g = new RoundedBoxGeometry(sh.w, SHELF_T, SHELF_D, 2, 0.015);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * sh.w / 2.4);
    const b = new THREE.Mesh(g, boardMat);
    b.position.set(sh.x, sh.y - SHELF_T / 2, WALL_Z + SHELF_D / 2 + 0.005);
    room.add(b);
    for (const bx of [sh.x - sh.w / 2 + 0.6, sh.x - 4.1, sh.x - 1.2, sh.x + 1.9, sh.x + 4.8, sh.x + sh.w / 2 - 0.6]) {
      brackets.add(bx, sh.y - SHELF_T - 0.13, WALL_Z + 0.015, 0.035, 0.26, 0.03);
      brackets.add(bx, sh.y - SHELF_T - 0.012, WALL_Z + SHELF_D * 0.42, 0.035, 0.024, SHELF_D * 0.8);
      brackets.add(bx, sh.y - SHELF_T - 0.09, WALL_Z + 0.1, 0.03, 0.022, 0.24, Math.PI / 4, 0, 0);
    }
  }

  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a04a, metalness: 0.85, roughness: 0.32, envMap: env, envMapIntensity: 1.0 });
  // lila Wandschrank wie in der Küche
  {
    const C = CABINET, cz = WALL_Z + C.d / 2;
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x8466b0, roughness: 0.62, envMap: env, envMapIntensity: 0.35 });
    const doorWood = new THREE.MeshStandardMaterial({ color: 0xa78bd2, roughness: 0.58, envMap: env, envMapIntensity: 0.35 });
    const body = new THREE.Mesh(box, darkWood); body.scale.set(C.w, C.h, C.d); body.position.set(C.x, C.bottom + C.h / 2, cz); room.add(body);
    const ledge = new THREE.Mesh(new RoundedBoxGeometry(C.w + 0.1, 0.08, C.d + 0.06, 2, 0.02), darkWood);
    ledge.position.set(C.x, C.bottom + 0.02, cz + 0.02); room.add(ledge);
    const doors = batch(box, doorWood), panels = batch(box, darkWood), knobs = batch(new THREE.SphereGeometry(1, 16, 12), brass);
    const dw = C.w / 2 - 0.07, dh = C.h - 0.14, dz = WALL_Z + C.d + 0.022;
    for (const s of [-1, 1]) {
      const dx = C.x + s * (dw / 2 + 0.015);
      doors.add(dx, C.bottom + 0.07 + dh / 2, dz, dw, dh, 0.04);
      panels.add(dx, C.bottom + 0.07 + dh / 2 + 0.06, dz + 0.022, dw - 0.2, dh - 0.32, 0.012);
      knobs.add(C.x + s * 0.09, C.bottom + 0.26, dz + 0.045, 0.035, 0.035, 0.03);
      knobs.add(C.x + s * 0.09, C.bottom + 0.26, dz + 0.025, 0.016, 0.016, 0.03);
    }
    for (const b of [doors, panels, knobs]) b.build(room);
    shades.add(C.x, C.bottom - 0.12, WALL_Z + 0.003, C.w + 0.3, 0.34, 1);
  }
  // Lichterkette an der Vorderkante des oberen Bretts
  const glowTex = glowTexture();
  {
    const top = SHELVES[2], zf = SHELF_FRONT_Z + 0.02, pts = [];
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.024, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe6a8 }), 60);
    const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 60);
    const SAG = 0.9, y0 = top.y - SHELF_T * 0.4;
    const yAt = (x) => y0 - 0.04 * Math.sin(Math.PI * (((x + 9) / SAG) % 1));
    for (let x = -4.4; x <= 4.4; x += 0.05) pts.push(new THREE.Vector3(x, yAt(x), zf));
    room.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x4a3a2a })));
    let n = 0;
    for (let x = -4.35; x <= 4.35 && n < 60; x += 0.15, n++) { _m.makeTranslation(x, yAt(x) - 0.022, zf + 0.004); bulbs.setMatrixAt(n, _m); glows.setMatrixAt(n, _m); }
    bulbs.count = glows.count = n;
    room.add(bulbs, glows);
  }

  // ---------- oberes Brett: Vorratsdosen und Tücher (ruhig, kein Shop-Deko) ----------
  const r = rng(57);
  const cork = new THREE.MeshStandardMaterial({ color: 0xb08355, roughness: 0.85, envMap: env, envMapIntensity: 0.3 });
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 28);
  {
    const top = SHELVES[2];
    const tinMat = new THREE.MeshStandardMaterial({ color: 0xd9b46a, metalness: 0.8, roughness: 0.35, envMap: env, envMapIntensity: 1.0 });
    const tins = batch(cyl, tinMat), lids = batch(cyl, brass);
    for (const [x, rr, hh] of [[-1.95, 0.16, 0.24], [-1.6, 0.12, 0.3], [1.5, 0.14, 0.22], [1.85, 0.12, 0.28]]) {
      tins.add(x, top.y + hh / 2, Z_MID, rr, hh, rr); lids.add(x, top.y + hh + 0.012, Z_MID, rr * 1.04, 0.024, rr * 1.04);
      shelfBlob(x, top.y, rr * 3, rr * 2.4);
    }
    tins.build(room); lids.build(room);
  }

  // ---------- unteres Brett: Labor-Kleinzeug (Braunglasflaschen, Mörser, Formen-Stapel) ----------
  {
    const low = SHELVES[0];
    const amber = new THREE.MeshStandardMaterial({ color: 0x7a3e12, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88, envMap: env, envMapIntensity: 1.2 });
    const bottleGeo = new THREE.LatheGeometry([[0, 0], [0.08, 0], [0.085, 0.01], [0.085, 0.17], [0.05, 0.22], [0.03, 0.24], [0.03, 0.28], [0, 0.28]].map(([a, b]) => new THREE.Vector2(a, b)), 24);
    const bottles = batch(bottleGeo, amber), stoppers = batch(cyl, cork);
    for (const [x, k] of [[-2.0, 1.1], [-1.78, 0.9], [-1.58, 1.0], [1.7, 1.05], [1.92, 0.85]]) {
      bottles.add(x, low.y, Z_MID, k, k, k); stoppers.add(x, low.y + 0.29 * k, Z_MID, 0.032 * k, 0.04 * k, 0.032 * k);
      shelfBlob(x, low.y, 0.26 * k, 0.2 * k);
    }
    bottles.build(room); stoppers.build(room);
    const stone = new THREE.MeshStandardMaterial({ color: 0xe9e1d6, roughness: 0.55, envMap: env, envMapIntensity: 0.5 });
    const mortar = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.09, 0], [0.13, 0.04], [0.14, 0.12], [0.12, 0.12], [0.1, 0.05], [0, 0.04]].map(([a, b]) => new THREE.Vector2(a, b)), 32), stone);
    mortar.position.set(1.28, low.y, Z_MID); room.add(mortar);
    const pestle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.035, 0.24, 16), stone);
    pestle.position.set(1.31, low.y + 0.15, Z_MID); pestle.rotation.z = -0.5; room.add(pestle);
    shelfBlob(1.28, low.y, 0.42, 0.32);
    const woodMold = new THREE.MeshStandardMaterial({ map: makeBoardTexture({ aniso, tone: '#a8743f' }), roughness: 0.75, envMap: env, envMapIntensity: 0.3 });
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.07, 0.26, 2, 0.012), woodMold);
      m.position.set(-1.25 + (k % 2) * 0.02, low.y + 0.036 + k * 0.072, Z_MID); m.rotation.y = (k - 1) * 0.06; room.add(m);
    }
    shelfBlob(-1.25, low.y, 0.6, 0.4);
  }

  // ---------- mittleres Brett: sieben Zusatz-Gläser ----------
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.26, depthWrite: false, envMap: env, envMapIntensity: 1.3 });
  const jarGeo = new THREE.LatheGeometry([[0, 0], [JAR.r * 0.94, 0], [JAR.r, 0.02], [JAR.r, JAR.h * 0.8], [JAR.r * 0.86, JAR.h * 0.92], [JAR.r * 0.74, JAR.h * 0.94], [JAR.r * 0.74, JAR.h]].map(([a, b]) => new THREE.Vector2(a, b)), 36);
  const fillGeo = new THREE.CylinderGeometry(JAR.r * 0.9, JAR.r * 0.9, 1, 32, 1);
  const lidGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.2);
  const knobGeo = new THREE.SphereGeometry(1, 16, 12);
  const labelGeo = new THREE.PlaneGeometry(0.25, 0.125);
  const greyFill = new THREE.Color('#b7aab4');
  const mid = SHELVES[1];
  const jars = LUXURY_SOAPS.map((s, i) => {
    const g = new THREE.Group();
    const home = new THREE.Vector3(-1.38 + i * JAR.gap, mid.y, Z_MID + 0.01);
    g.position.copy(home);
    const fillMat = new THREE.MeshStandardMaterial({ map: fillTexture(s), roughness: s.key === 'aloevera' ? 0.3 : 0.38, metalness: ['gold', 'rosengold', 'platin'].includes(s.key) ? 0.55 : 0.05, envMap: env, envMapIntensity: 0.9 });
    const fillH = JAR.h * 0.62;
    const fill = new THREE.Mesh(fillGeo, fillMat); fill.scale.set(1, fillH, 1); fill.position.y = fillH / 2 + 0.012; g.add(fill);
    const glass = new THREE.Mesh(jarGeo, glassMat); glass.renderOrder = 2; g.add(glass);
    const lid = new THREE.Mesh(lidGeo, cork); lid.scale.set(JAR.r * 1.75, 0.06, JAR.r * 1.75); lid.position.y = JAR.h + 0.02; g.add(lid);
    const knob = new THREE.Mesh(knobGeo, cork); knob.scale.set(0.04, 0.03, 0.04); knob.position.y = JAR.h + 0.065; g.add(knob);
    const labelMat = new THREE.MeshStandardMaterial({ map: labelTexture(s.name), roughness: 0.9, envMap: env, envMapIntensity: 0.2 });
    const label = new THREE.Mesh(labelGeo, labelMat); label.position.set(0, JAR.h * 0.44, JAR.r + 0.004); label.renderOrder = 3; g.add(label);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    glow.position.set(0, JAR.h * 0.5, -JAR.r - 0.02); g.add(glow);
    room.add(g);
    shelfBlob(home.x, mid.y, JAR.r * 3.2, JAR.r * 2.4);
    for (const m of [fill, glass, lid, knob, label]) m.userData.key = s.key;
    return { s, g, home, fill, fillMat, label, labelMat, glow, glowK: 0, state: '' };
  });

  // ---------- Arbeitsplatte: Kessel auf Messingständer mit Flämmchen ----------
  const copper = new THREE.MeshStandardMaterial({ color: 0xc97b4a, metalness: 0.88, roughness: 0.3, envMap: env, envMapIntensity: 1.15, side: THREE.DoubleSide });
  const stand = new THREE.Group(); stand.position.set(KETTLE.x, TABLE_Y, KETTLE.z); scene.add(stand);
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.026, 10, 48), brass); ring.rotation.x = Math.PI / 2; ring.position.y = KETTLE.stand; stand.add(ring);
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2 + 0.5;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, KETTLE.stand + 0.02, 10), brass);
      leg.position.set(Math.cos(a) * 0.46, KETTLE.stand / 2, Math.sin(a) * 0.46); leg.rotation.z = Math.cos(a) * 0.12; leg.rotation.x = -Math.sin(a) * 0.12; stand.add(leg);
      const foot = new THREE.Mesh(knobGeo, brass); foot.scale.set(0.035, 0.018, 0.035); foot.position.set(Math.cos(a) * 0.48, 0.01, Math.sin(a) * 0.48); stand.add(foot);
    }
    const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 24), brass); burner.position.y = 0.03; stand.add(burner);
    floorBlob(KETTLE.x, KETTLE.z, 1.5, 1.2);
  }
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = [];
  for (let k = 0; k < 3; k++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.11, 10), flameMat);
    f.position.set(KETTLE.x + (k - 1) * 0.045, TABLE_Y + 0.11, KETTLE.z); scene.add(f); flames.push(f);
  }
  const flameGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
  flameGlow.position.set(KETTLE.x, TABLE_Y + 0.12, KETTLE.z + 0.15); scene.add(flameGlow);

  const kettle = new THREE.Group(); scene.add(kettle);
  const kBase = new THREE.Vector3(KETTLE.x, TABLE_Y + KETTLE.stand - 0.1, KETTLE.z);
  kettle.position.copy(kBase);
  const K_RIM = 0.47, K_TOP = 0.66;
  {
    const prof = [[0, 0], [0.22, 0.0], [0.36, 0.05], [0.46, 0.15], [0.51, 0.3], [0.5, 0.44], [0.46, 0.55], [0.44, 0.6], [0.46, 0.63], [K_RIM, K_TOP], [0.43, K_TOP], [0.415, 0.6], [0.43, 0.52], [0.46, 0.4], [0.45, 0.25], [0.36, 0.1], [0, 0.06]];
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 56), copper);
    kettle.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.018, 8, 56), brass); rim.rotation.x = Math.PI / 2; rim.position.y = K_TOP; kettle.add(rim);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.505, 0.012, 8, 56), brass); band.rotation.x = Math.PI / 2; band.position.y = 0.36; kettle.add(band);
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.017, 8, 20), brass);
      h.position.set(0, 0.5, 0); h.rotation.y = Math.PI / 2; h.position.x = s * 0.52; kettle.add(h);
    }
  }
  // Seifenmasse (Oberfläche) im Kessel
  const massMat = new THREE.MeshStandardMaterial({ color: CREAM.clone(), roughness: 0.22, metalness: 0.0, envMap: env, envMapIntensity: 0.9, emissive: new THREE.Color('#3a1a00'), emissiveIntensity: 0.15 });
  const MASS_Y = 0.56;
  const mass = new THREE.Mesh(new THREE.CircleGeometry(0.43, 48), massMat);
  mass.rotation.x = -Math.PI / 2; mass.position.y = MASS_Y;
  // eigene Gruppe: Oberfläche bleibt beim Kippen waagerecht (Gegenrotation zum Kessel) und schrumpft zum Rand hin
  const massG = new THREE.Group(); massG.add(mass); kettle.add(massG);
  const lipMarker = new THREE.Object3D(); lipMarker.position.set(K_RIM + 0.01, K_TOP, 0); kettle.add(lipMarker);

  // Blasen auf der Masse
  const bubbleMat = new THREE.MeshStandardMaterial({ color: CREAM.clone(), roughness: 0.12, metalness: 0, envMap: env, envMapIntensity: 1.2 });
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), bubbleMat, 10);
  bubbles.frustumCulled = false; kettle.add(bubbles);
  const bubbleState = Array.from({ length: 10 }, (_, k) => ({ x: 0, z: 0, t: -k * 0.37, life: 1.1 + (k % 3) * 0.3, r: 0.02 + (k % 4) * 0.008 }));
  // Dampf
  const steamTex = glowTexture('rgba(255,250,240,0.55)', 'rgba(255,245,235,0.18)');
  const steam = Array.from({ length: 6 }, (_, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 }));
    m.userData = { t: k / 6 }; scene.add(m); return m;
  });

  // ---------- Holzform ----------
  const moldWood = new THREE.MeshStandardMaterial({ map: makeBoardTexture({ aniso, tone: '#b98450' }), roughness: 0.7, envMap: env, envMapIntensity: 0.35 });
  const mold = new THREE.Group(); mold.position.set(MOLD.x, TABLE_Y, MOLD.z); scene.add(mold);
  {
    const { w, d, h, wall: t } = MOLD;
    const base = new THREE.Mesh(new RoundedBoxGeometry(w, 0.04, d, 2, 0.01), moldWood); base.position.y = 0.02; mold.add(base);
    for (const [x, z, sx, sz] of [[0, -(d - t) / 2, w, t], [0, (d - t) / 2, w, t], [-(w - t) / 2, 0, t, d - 2 * t], [(w - t) / 2, 0, t, d - 2 * t]]) {
      const b = new THREE.Mesh(new RoundedBoxGeometry(sx, h, sz, 2, 0.012), moldWood); b.position.set(x, h / 2, z); mold.add(b);
    }
    // Griffe an den Schmalseiten wie auf dem Entwurf
    for (const s of [-1, 1]) {
      const hdl = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.05, 0.16, 2, 0.02), moldWood); hdl.position.set(s * (w / 2 + 0.06), 0.03, 0); mold.add(hdl);
    }
    floorBlob(MOLD.x, MOLD.z, 1.1, 0.75);
  }
  const IN_W = MOLD.w - MOLD.wall * 2 - 0.01, IN_D = MOLD.d - MOLD.wall * 2 - 0.01, IN_H = 0.1;
  const moldFillMat = new THREE.MeshStandardMaterial({ color: CREAM.clone(), roughness: 0.25, envMap: env, envMapIntensity: 0.8 });
  const moldFill = new THREE.Mesh(new THREE.BoxGeometry(IN_W, 1, IN_D), moldFillMat);
  moldFill.visible = false; mold.add(moldFill);
  // fertige Luxusseife (Oberseite mit dem echten Luxus-Muster)
  const barGeo = new RoundedBoxGeometry(IN_W - 0.01, IN_H + 0.01, IN_D - 0.01, 3, 0.03);
  const barSide = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.15, envMap: env, envMapIntensity: 1.0 });
  const barTop = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.2, envMap: env, envMapIntensity: 1.0 });
  const bar = new THREE.Mesh(barGeo, [barSide, barSide, barTop, barSide, barTop, barSide]);
  bar.visible = false; scene.add(bar);
  const faceCache = new Map();
  function faceTex(s) {
    if (faceCache.has(s.key)) return faceCache.get(s.key);
    const c = document.createElement('canvas'); c.width = 192; c.height = 128;
    paintLuxFace(c.getContext('2d', { willReadFrequently: true }), s, 0, 0, 192, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    faceCache.set(s.key, t); return t;
  }

  // ---------- Messingwaage mit Häufchen des gewählten Zusatzes ----------
  const scaleG = new THREE.Group(); scaleG.position.set(SCALE.x, TABLE_Y, SCALE.z); scene.add(scaleG);
  const heapMat = new THREE.MeshStandardMaterial({ color: 0xe8c65a, roughness: 0.4, metalness: 0.4, envMap: env, envMapIntensity: 0.9 });
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.05, 32), brass); base.position.y = 0.025; scaleG.add(base);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.5, 12), brass); col.position.y = 0.3; scaleG.add(col);
    const finial = new THREE.Mesh(knobGeo, brass); finial.scale.setScalar(0.03); finial.position.y = 0.58; scaleG.add(finial);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.018, 0.022), brass); beam.position.y = 0.53; scaleG.add(beam);
    const chainMat = new THREE.LineBasicMaterial({ color: 0x8a6a2a });
    for (const s of [-1, 1]) {
      const px = s * 0.25, py = 0.26;
      const pan = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.1, 0.0], [0.13, 0.03], [0.125, 0.032], [0.095, 0.006], [0, 0.006]].map(([a, b]) => new THREE.Vector2(a, b)), 32), brass);
      pan.position.set(px, py, 0); scaleG.add(pan);
      const pts = [];
      for (const a of [0, 2.1, 4.2]) { pts.push(new THREE.Vector3(px, 0.53, 0), new THREE.Vector3(px + Math.cos(a) * 0.12, py + 0.03, Math.sin(a) * 0.12)); }
      scaleG.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), chainMat));
      if (s < 0) {
        const heap = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.06, 20), heapMat); heap.position.set(px, py + 0.035, 0); scaleG.add(heap);
      } else {
        const wgt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.06, 16), brass); wgt.position.set(px, py + 0.036, 0); scaleG.add(wgt);
        const wk = new THREE.Mesh(knobGeo, brass); wk.scale.setScalar(0.018); wk.position.set(px, py + 0.075, 0); scaleG.add(wk);
      }
    }
    floorBlob(SCALE.x, SCALE.z, 0.7, 0.4);
  }
  // Holzlöffel vorne
  {
    const spoonWood = new THREE.MeshStandardMaterial({ color: 0xc9925a, roughness: 0.7, envMap: env, envMapIntensity: 0.3 });
    const spoon = new THREE.Group(); spoon.position.set(0.55, TABLE_Y + 0.02, 0.05); spoon.rotation.y = -0.5; scene.add(spoon);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.5, 10), spoonWood); stick.rotation.z = Math.PI / 2; stick.position.x = -0.15; spoon.add(stick);
    const bowlS = new THREE.Mesh(knobGeo, spoonWood); bowlS.scale.set(0.08, 0.025, 0.06); bowlS.position.x = 0.14; spoon.add(bowlS);
    floorBlob(0.55, 0.05, 0.6, 0.25);
  }

  // ---------- Partikel: Zusatz-Flocken, Glitzer ----------
  const FLAKES = 48;
  const flakeMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4, envMap: env, envMapIntensity: 1.0 });
  const flakes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.35, 1), flakeMat, FLAKES);
  flakes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FLAKES * 3), 3);
  flakes.frustumCulled = false; flakes.count = 0; scene.add(flakes);
  const flakeState = Array.from({ length: FLAKES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t0: 0, alive: false, rot: 0, s: 0.02 }));
  const sparkMat = new THREE.MeshBasicMaterial({ map: sparkTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sparks = Array.from({ length: 18 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), sparkMat.clone()); m.visible = false; scene.add(m); return { m, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1 }; });
  // Gießstrahl
  const streamMat = new THREE.MeshStandardMaterial({ color: CREAM.clone(), roughness: 0.2, envMap: env, envMapIntensity: 0.9 });
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), streamMat);
  stream.visible = false; scene.add(stream);

  // ---------- Kamera / Layout ----------
  let W = 1, H = 1, padTop = 90, padBot = 250;
  function layout(top = padTop, bot = padBot) {
    padTop = top; padBot = bot;
    W = canvas.clientWidth || window.innerWidth; H = canvas.clientHeight || window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    const land = camera.aspect > 1.15;
    const bandH = Math.max(120, H - padTop - padBot);
    const FIT_W = land ? 4.6 : 3.85, FIT_H = 2.75;
    const look = new THREE.Vector3(0.22, 0.92, -0.75);
    const vf = THREE.MathUtils.degToRad(camera.fov);
    const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    const dist = Math.max(FIT_W / 2 / Math.tan(hf / 2), (FIT_H / 2) / Math.tan(vf / 2) * (H / bandH));
    camera.position.copy(look).addScaledVector(viewDir, dist);
    camera.lookAt(look);
    // Blickziel in die Mitte des freien Streifens zwischen Kopfzeile und Leiste schieben
    const cy = padTop + bandH / 2;
    camera.setViewOffset(W, H, 0, Math.round(H / 2 - cy), W, H);
    camera.updateProjectionMatrix();
  }

  // ---------- Zustand ----------
  let selected = null;
  const heapColor = new THREE.Color('#e8c65a');
  function setJars(states) {
    for (const j of jars) {
      const st = states[j.s.key] || {};
      const key = st.locked ? (st.gated ? 'g' : 'l') : 'o';
      if (j.state === key) continue;
      j.state = key;
      j.fillMat.color.copy(key === 'o' ? new THREE.Color(0xffffff) : greyFill);
      if (j.labelMat.map) j.labelMat.map.dispose();
      j.labelMat.map = labelTexture(j.s.name, key === 'g' ? `ab Stufe ${j.s.minLevel}` : key === 'l' ? 'verschlossen' : '');
      j.labelMat.needsUpdate = true;
    }
  }
  function select(key) {
    selected = key;
    const s = LUXURY_SOAPS.find((x) => x.key === key);
    if (s && !anim) { heapColor.copy(hex(s.base)); heapMat.color.copy(heapColor); heapMat.metalness = ['gold', 'rosengold', 'platin'].includes(s.key) ? 0.7 : 0.15; }
  }

  // ---------- Herstellen-Animation ----------
  const T_END = 5.6;
  let anim = null; // { s, t, done, from:Color, to:Color, flakesOut, burst }
  function make(s) {
    if (anim) return Promise.resolve(false);
    return new Promise((resolve) => {
      const j = jars.find((x) => x.s.key === s.key);
      anim = { s, j, t: 0, resolve, from: massMat.color.clone(), to: hex(s.base), flakeN: 0, burst: false, popped: false, poured: false };
      heapMat.color.copy(hex(s.base));
      barTop.map = faceTex(s); barTop.color.copy(hex(s.base)).lerp(new THREE.Color(0xffffff), 0.55); barTop.needsUpdate = true;
      barSide.color.copy(hex(s.base)); barSide.metalness = ['gold', 'rosengold', 'platin'].includes(s.key) ? 0.45 : 0.12;
      moldFillMat.color.copy(anim.to); streamMat.color.copy(anim.to);
    });
  }
  function spawnFlake(origin, s, k) {
    const f = flakeState.find((x) => !x.alive);
    if (!f) return;
    f.alive = true; f.p.copy(origin); f.p.x += (Math.random() - 0.5) * 0.06; f.p.z += (Math.random() - 0.5) * 0.06;
    f.v.set((Math.random() - 0.5) * 0.25, -0.2 - Math.random() * 0.3, (Math.random() - 0.5) * 0.25);
    f.rot = Math.random() * 6; f.s = s.key === 'perle' ? 0.026 : 0.018 + Math.random() * 0.016;
    const i = flakeState.indexOf(f);
    flakes.setColorAt(i, _c.copy(hex(k % 3 === 0 ? s.accent : k % 3 === 1 ? s.light : s.base)));
    flakes.instanceColor.needsUpdate = true;
  }
  function burstSparks(at, n = 14, up = 0.9) {
    let k = 0;
    for (const sp of sparks) {
      if (k >= n) break;
      if (sp.m.visible) continue;
      sp.m.visible = true; sp.t = 0; sp.life = 0.7 + Math.random() * 0.5;
      sp.p.copy(at).add(_v.set((Math.random() - 0.5) * 0.4, Math.random() * 0.1, (Math.random() - 0.5) * 0.2));
      sp.v.set((Math.random() - 0.5) * 0.9, up * (0.4 + Math.random() * 0.8), (Math.random() - 0.5) * 0.3);
      k++;
    }
  }

  const jarAbove = new THREE.Vector3(KETTLE.x + 0.12, 1.32, KETTLE.z + 0.05);
  function stepAnim(dt) {
    const a = anim;
    a.t += dt;
    const t = a.t, j = a.j;
    // 1) Glas fliegt vom Brett über den Kessel, kippt, rieselt, fliegt zurück
    const go = ease(seg(t, 0, 0.75)), back = ease(seg(t, 1.75, 2.35));
    const k = go * (1 - back);
    j.g.position.lerpVectors(j.home, jarAbove, k);
    j.g.position.y += Math.sin(Math.PI * k) * 0.22 * (back > 0 ? 1 : 1);
    j.g.position.z += Math.sin(Math.PI * k) * 0.25;
    j.g.rotation.z = -2.0 * ease(seg(t, 0.55, 0.95)) * (1 - ease(seg(t, 1.6, 2.0)));
    if (t > 0.85 && t < 1.7) {
      const want = Math.floor((t - 0.85) / 0.85 * FLAKES * 0.9);
      j.g.updateMatrixWorld();
      _w.set(0, JAR.h, 0); j.g.localToWorld(_w);
      while (a.flakeN < want) { spawnFlake(_w, a.s, a.flakeN); a.flakeN++; }
    }
    // 2) Masse färbt sich (mit leichtem Glühen), blubbert
    const col = ease(seg(t, 1.0, 2.5));
    massMat.color.copy(a.from).lerp(a.to, col);
    bubbleMat.color.copy(massMat.color);
    massMat.emissiveIntensity = 0.15 + 0.35 * Math.sin(Math.PI * seg(t, 0.9, 2.8));
    if (!a.burst && t > 2.4) { a.burst = true; kettle.updateMatrixWorld(); _w.set(0, MASS_Y + 0.05, 0); kettle.localToWorld(_w); burstSparks(_w, 7, 0.7); }
    // 3) Kessel hebt sich, kippt zur Form und gießt
    const lift = ease(seg(t, 2.55, 3.15)) * (1 - ease(seg(t, 4.0, 4.55)));
    const tilt = ease(seg(t, 2.85, 3.3)) * (1 - ease(seg(t, 3.85, 4.3)));
    kettle.position.set(kBase.x + 0.47 * lift, kBase.y + 0.3 * lift, kBase.z + 0.18 * lift);
    kettle.rotation.z = -0.82 * tilt;
    mass.position.y = MASS_Y - 0.12 * seg(t, 3.15, 3.85);
    massG.quaternion.copy(kettle.quaternion).invert();
    massG.scale.setScalar(1 - 0.3 * tilt);
    massG.position.set(-0.05 * tilt, -0.09 * tilt, 0);
    const pour = seg(t, 3.12, 3.82);
    stream.visible = pour > 0 && pour < 1 && tilt > 0.6;
    const fillK = ease(seg(t, 3.2, 3.85));
    moldFill.visible = fillK > 0 && t < 3.95;
    moldFill.scale.y = Math.max(0.001, IN_H * fillK);
    moldFill.position.y = 0.04 + moldFill.scale.y / 2;
    if (stream.visible) {
      kettle.updateMatrixWorld();
      const p0 = lipMarker.getWorldPosition(_v);
      const p1 = _w.set(MOLD.x - 0.04, TABLE_Y + 0.04 + moldFill.scale.y, MOLD.z);
      const mid3 = _p.addVectors(p0, p1).multiplyScalar(0.5);
      const len = p0.distanceTo(p1);
      stream.position.copy(mid3);
      stream.quaternion.setFromUnitVectors(_s.set(0, 1, 0), _dir.subVectors(p0, p1).normalize());
      const wob = 0.022 + 0.004 * Math.sin(t * 40);
      stream.scale.set(wob * (pour < 0.12 ? pour / 0.12 : pour > 0.88 ? (1 - pour) / 0.12 : 1) + 0.003, len, wob);
    }
    // 4) fertige Seife springt aus der Form
    if (t >= 3.95) {
      if (!a.popped) { a.popped = true; bar.visible = true; moldFill.visible = false; }
      const up = backOut(seg(t, 3.95, 4.6));
      const out = ease(seg(t, 5.05, 5.5));
      bar.position.set(MOLD.x, TABLE_Y + 0.04 + IN_H / 2 + 0.32 * up, MOLD.z + 0.12 * up);
      bar.rotation.set(0.55 * up, -0.18 * up + Math.sin(t * 3) * 0.05 * up, 0);
      const sc = (1 - out) * (0.85 + 0.15 * up);
      bar.scale.setScalar(Math.max(0.001, sc));
      if (!a.burst2 && t > 4.25) { a.burst2 = true; burstSparks(bar.position, 14, 1.0); }
    }
    if (t >= T_END) {
      bar.visible = false; stream.visible = false; moldFill.visible = false;
      kettle.position.copy(kBase); kettle.rotation.set(0, 0, 0); mass.position.y = MASS_Y; massG.quaternion.identity(); massG.scale.setScalar(1); massG.position.set(0, 0, 0);
      j.g.position.copy(j.home); j.g.rotation.set(0, 0, 0);
      const res = a.resolve; anim = null;
      res(true);
    }
  }

  // ---------- Loop ----------
  let running = false, raf = 0, last = 0, time = 0;
  function update(dt) {
    time += dt;
    if (anim) stepAnim(dt);
    // Masse kehrt langsam zu Creme zurück, wenn nichts passiert
    else massMat.color.lerp(CREAM, Math.min(1, dt * 0.35));
    // Flämmchen
    const heat = anim ? 1 + 0.6 * Math.sin(Math.PI * seg(anim.t, 0.6, 3.2)) : 1;
    flames.forEach((f, k) => { const s = 0.85 + 0.25 * Math.sin(time * 13 + k * 2.1) * Math.sin(time * 7.3 + k); f.scale.set(1, s * heat, 1); f.position.y = TABLE_Y + 0.1 + 0.055 * s * heat * 0.5; });
    flameMat.opacity = 0.75 + 0.15 * Math.sin(time * 17);
    fireLight.intensity = (0.45 + 0.08 * Math.sin(time * 11)) * heat;
    flameGlow.material.opacity = 0.55 * heat;
    flameGlow.quaternion.copy(camera.quaternion);
    // Blasen
    const boil = anim ? 1 : 0.45;
    bubbleState.forEach((b, i) => {
      b.t += dt * boil;
      if (b.t > b.life) { b.t = 0; const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * 0.33; b.x = Math.cos(a) * d; b.z = Math.sin(a) * d; }
      const k = b.t < 0 ? 0 : Math.sin(Math.PI * Math.min(1, b.t / b.life));
      _m.compose(_p.set(b.x, mass.position.y + 0.002, b.z), _q.identity(), _s.setScalar(Math.max(0.0001, b.r * k)));
      bubbles.setMatrixAt(i, _m);
    });
    bubbles.instanceMatrix.needsUpdate = true;
    bubbles.visible = !(anim && anim.t > 2.9 && anim.t < 4.4);
    // Dampf
    kettle.updateMatrixWorld();
    steam.forEach((m) => {
      m.userData.t = (m.userData.t + dt * (anim ? 0.55 : 0.3)) % 1;
      const u = m.userData.t;
      _w.set(Math.sin(u * 9 + m.id) * 0.12, MASS_Y + 0.08 + u * 0.75, 0); kettle.localToWorld(_w);
      m.position.copy(_w); m.quaternion.copy(camera.quaternion);
      m.scale.setScalar(0.5 + u * 0.9);
      m.material.opacity = (anim ? 0.42 : 0.24) * Math.sin(Math.PI * u) * (anim && anim.t > 2.6 && anim.t < 4.4 ? 0.3 : 1);
    });
    // Flocken
    let alive = 0;
    flakeState.forEach((f, i) => {
      if (!f.alive) { _m.makeScale(0, 0, 0); flakes.setMatrixAt(i, _m); return; }
      f.v.y -= 3.2 * dt; f.p.addScaledVector(f.v, dt); f.rot += dt * 6;
      _w.set(0, MASS_Y, 0); kettle.localToWorld(_w);
      if (f.p.y < _w.y + 0.01) { f.alive = false; _m.makeScale(0, 0, 0); flakes.setMatrixAt(i, _m); return; }
      alive++;
      _q.setFromEuler(_e.set(f.rot, f.rot * 0.7, 0));
      flakes.setMatrixAt(i, _m.compose(f.p, _q, _s.setScalar(f.s)));
    });
    flakes.count = FLAKES;
    flakes.instanceMatrix.needsUpdate = true;
    flakes.visible = alive > 0;
    flakeMat.metalness = anim && ['gold', 'rosengold', 'platin', 'diamant'].includes(anim.s.key) ? 0.75 : 0.2;
    // Glitzer
    for (const sp of sparks) {
      if (!sp.m.visible) continue;
      sp.t += dt; sp.v.y -= 1.2 * dt; sp.p.addScaledVector(sp.v, dt);
      sp.m.position.copy(sp.p); sp.m.quaternion.copy(camera.quaternion);
      const u = sp.t / sp.life;
      sp.m.material.opacity = Math.sin(Math.PI * Math.min(1, u));
      sp.m.scale.setScalar(0.6 + 0.8 * Math.sin(Math.PI * Math.min(1, u)));
      if (u >= 1) sp.m.visible = false;
    }
    // Auswahl-Leuchten hinter dem Glas
    for (const j of jars) {
      const want = j.s.key === selected ? 1 : 0;
      j.glowK += (want - j.glowK) * Math.min(1, dt * 8);
      j.glow.material.opacity = 0.75 * j.glowK * (0.85 + 0.15 * Math.sin(time * 3));
      if (!anim || anim.j !== j) j.g.position.y = j.home.y + 0.03 * j.glowK;
    }
  }
  function render() { renderer.render(scene, camera); }
  function tick(now) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.05) dt = 0.05; if (dt < 0) dt = 0;
    update(dt); render();
  }

  // Tippen auf ein Glas wählt die Sorte
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let downAt = null;
  canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!downAt || anim) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y); downAt = null;
    if (moved > 12) return;
    const b = canvas.getBoundingClientRect();
    ndc.set((e.clientX - b.left) / b.width * 2 - 1, -((e.clientY - b.top) / b.height * 2 - 1));
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(jars.map((j) => j.g), true).find((h) => h.object.userData.key);
    if (hit && onJarTap) onJarTap(hit.object.userData.key);
  });

  const api = {
    start() { if (running) return; running = true; last = performance.now(); layout(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); },
    stop() { running = false; cancelAnimationFrame(raf); },
    layout, setJars, select, make,
    get busy() { return !!anim; },
    get running() { return running; },
    /** Tests: Zeit weiterdrehen und rendern (headless RAF ist langsam). */
    step(dt = 1 / 30, n = 1) { for (let i = 0; i < n; i++) update(dt); render(); return anim ? +anim.t.toFixed(2) : null; },
    /** Bildschirmposition eines Glases (Tests). */
    jarScreen(key) {
      const j = jars.find((x) => x.s.key === key); if (!j) return null;
      j.g.updateMatrixWorld(); _w.set(0, JAR.h * 0.5, 0); j.g.localToWorld(_w); _w.project(camera);
      return { x: Math.round((_w.x + 1) / 2 * W), y: Math.round((1 - _w.y) / 2 * H) };
    },
    renderer, scene, camera,
  };
  return api;
}
