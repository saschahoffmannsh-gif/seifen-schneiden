// SS-30: Metalldosen (rund / eckig) und Premium-Deckel (Schaufenster).
// Eigene Geometrie mit Bördelrand, Schraub- oder Pressdeckel; Materialien nutzen denselben
// Atlas wie die Pappschachteln, aber mit hohem Metallanteil und Umgebungsreflexion.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ATLAS_COLS } from './setting/packageTextures.js';

function ni(g) { return g.index ? g.toNonIndexed() : g; }

/** Abgerundetes Rechteck (Mitte im Ursprung, Y nach oben später durch Rotation). */
export function roundedRectShape(W, D, r) {
  const hw = W / 2, hd = D / 2, rr = Math.min(r, hw - 0.001, hd - 0.001);
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hd);
  s.lineTo(hw - rr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rr);
  s.lineTo(hw, hd - rr);
  s.quadraticCurveTo(hw, hd, hw - rr, hd);
  s.lineTo(-hw + rr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rr);
  s.lineTo(-hw, -hd + rr);
  s.quadraticCurveTo(-hw, -hd, -hw + rr, -hd);
  return s;
}

function rimTorus(R, y, tube = 0.011, segs = 160) {
  return new THREE.TorusGeometry(Math.max(0.05, R - tube * 0.15), tube, 10, segs).rotateX(Math.PI / 2).translate(0, y, 0);
}

/**
 * Runde Blechdose: Wand (innen sichtbar), Boden, Bördelrand oben.
 * Optional vorn eine niedrige Lippe (gestapelte Dosen, erste Seife sichtbar).
 * `front` ist das fehlende obere Vorderstück, das erst bei geschlossenem Deckel sitzt.
 */
export function tinRoundGeos({ R, H, wall = 0.022, lipH = 0, segs = 160 } = {}) {
  const openFront = lipH > 0 && lipH < H - 0.02;
  const arc = 1.15; // Rad, Vorderseite bei +Z
  const backStart = Math.PI / 2 + arc / 2;
  const backLen = Math.PI * 2 - arc;
  const parts = [
    new THREE.CylinderGeometry(R, R, H, segs, 1, true, openFront ? backStart : -Math.PI / 2, openFront ? backLen : Math.PI * 2).translate(0, H / 2, 0),
    new THREE.CircleGeometry(R * 0.995, segs).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
    rimTorus(R, H, 0.012, segs),
  ];
  if (openFront) {
    parts.push(new THREE.CylinderGeometry(R, R, lipH, Math.max(8, (segs * arc / (Math.PI * 2)) | 0), 1, true, Math.PI / 2 - arc / 2, arc).translate(0, lipH / 2, 0));
  }
  // Nicht-indexierte Zylinder behalten ihre geglätteten Normalen; computeVertexNormals()
  // würde jede Facette flach schattieren (sichtbare Kanten auf der Blechwand).
  const body = mergeGeometries(parts.map(ni), false);
  let front = null;
  if (openFront) {
    const gateH = Math.max(0.05, H - lipH);
    front = new THREE.CylinderGeometry(R, R, gateH, Math.max(16, (segs * arc / (Math.PI * 2)) | 0), 1, true, Math.PI / 2 - arc / 2, arc).translate(0, lipH + gateH / 2, 0);
  }
  return { body, front };
}

/** Planare Deckel-UVs von oben (XZ): der Atlas-Druck liegt flach auf dem Spiegel, ohne Tortenstücke. */
export function tinLidPlanarUV(geo, R) {
  const p = geo.attributes.position;
  let uv = geo.attributes.uv;
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  const span = Math.max(0.08, R * 2);
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, p.getX(i) / span + 0.5, p.getZ(i) / span + 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Schraub-/Pressdeckel einer runden Dose: Schürze + leicht gewölbter Spiegel + Prägering. */
export function tinRoundLid(R, lidH, segs = 160) {
  const skirt = R + 0.02;
  // flacher Keksdosen-Deckel (leichte Wölbung, kurze Schürze) – kein Kegel
  const prof = [
    [skirt, 0],
    [skirt, lidH * 0.55],
    [R * 0.99, lidH * 0.62],
    [R * 0.55, lidH * 0.78],
    [0, lidH * 0.8],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(prof, segs);
  g.computeVertexNormals();
  return tinLidPlanarUV(g, skirt);
}

/**
 * Eckige Blechdose: dünne Wände, Bördel als schmale Leiste, optional vordere Lippe wie die Sammel-Schachtel.
 */
export function tinBoxGeos({ W, H, D, wall = 0.022, lipH = 0, r = 0.045 } = {}) {
  const t = wall;
  const openFront = lipH > 0 && lipH < H - 0.02;
  const hFront = openFront ? lipH : H;
  const rb = (w, h, d, x, y, z) => new RoundedBoxGeometry(w, h, d, 2, Math.min(0.012, r * 0.4)).translate(x, y, z);
  const parts = [
    rb(W, t, D, 0, t / 2, 0),
    rb(W, hFront, t, 0, hFront / 2, D / 2 - t / 2),
    rb(W, H, t, 0, H / 2, -D / 2 + t / 2),
    rb(t, H, D - 2 * t, W / 2 - t / 2, H / 2, 0),
    rb(t, H, D - 2 * t, -W / 2 + t / 2, H / 2, 0),
    // Bördel oben (hinten + Seiten; vorn nur wenn volle Wand)
    rb(W + 0.01, 0.016, 0.016, 0, H, -D / 2),
    rb(0.016, 0.016, D + 0.01, W / 2, H, 0),
    rb(0.016, 0.016, D + 0.01, -W / 2, H, 0),
  ];
  if (!openFront) parts.push(rb(W + 0.01, 0.016, 0.016, 0, H, D / 2));
  const body = mergeGeometries(parts, true);
  body.computeVertexNormals();
  let front = null;
  if (openFront) {
    const gateH = Math.max(0.05, H - lipH);
    front = mergeGeometries([
      rb(W, gateH, t, 0, lipH + gateH / 2, D / 2 - t / 2),
      rb(W + 0.01, 0.016, 0.016, 0, H, D / 2),
    ], true);
    front.computeVertexNormals();
  }
  return { body, front };
}

export function tinBoxLid(W, D, lidH, pad = 0.02) {
  const g = new RoundedBoxGeometry(W + 2 * pad, lidH, D + 2 * pad, 2, 0.03).translate(0, lidH / 2, 0);
  // kurze Schürze
  const skirt = 0.03;
  const frame = new RoundedBoxGeometry(W + 2 * pad, skirt, D + 2 * pad, 2, 0.02).translate(0, -skirt * 0.15, 0);
  // Loch unten in der Schürze: als dünner Rahmen – optisch reicht die überstehende Platte.
  const lid = mergeGeometries([g, frame], true);
  lid.computeVertexNormals();
  return lid;
}

/** Stadium / Kapsel für 3–4 Seifen in einer „runden“ Sammeldose. */
export function tinStadiumGeos({ W, H, D, wall = 0.022, lipH = 0 } = {}) {
  const r = Math.min(W, D) * 0.48;
  const outer = roundedRectShape(W, D, r);
  const inner = roundedRectShape(Math.max(0.1, W - 2 * wall), Math.max(0.1, D - 2 * wall), Math.max(0.02, r - wall));
  const sh = outer.clone();
  sh.holes.push(new THREE.Path(inner.getPoints().reverse()));
  const hBody = lipH > 0 && lipH < H - 0.02 ? lipH : H;
  // volle Wand hinten durch Extrude der ganzen Kontur, vorn später Lippe:
  // für Einfachheit: volle Höhe überall bei Reihen-Dosen (lipH=H bzw. 0).
  const wallG = new THREE.ExtrudeGeometry(sh, { depth: (lipH > 0 && lipH < H - 0.02) ? H : H, bevelEnabled: false, curveSegments: 24 });
  wallG.rotateX(-Math.PI / 2);
  const floor = new THREE.ShapeGeometry(inner);
  floor.rotateX(-Math.PI / 2);
  floor.translate(0, 0.004, 0);
  const body = mergeGeometries([ni(wallG), ni(floor)], true);
  body.computeVertexNormals();
  return { body, front: null };
}

export function tinStadiumLid(W, D, lidH, pad = 0.02) {
  const r = Math.min(W, D) * 0.48 + pad;
  const sh = roundedRectShape(W + 2 * pad, D + 2 * pad, r);
  const g = new THREE.ExtrudeGeometry(sh, { depth: lidH, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 24 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.008, 0);
  g.computeVertexNormals();
  return g;
}

/**
 * Schaufenster-Deckel: Rahmen mit Öffnung + Glasscheibe (separates Mesh).
 * `glass` ist eine ebene Scheibe in Deckel-Lokalkoordinaten (y ≈ lidH * 0.35).
 */
export function windowLidGeos({ W, D, lidH, pad = 0.025, inset = 0.16 } = {}) {
  const oW = W + 2 * pad, oD = D + 2 * pad;
  const t = 0.028;
  const holeW = Math.max(0.18, oW - 2 * inset), holeD = Math.max(0.14, oD - 2 * inset);
  const rb = (w, h, d, x, y, z) => new RoundedBoxGeometry(w, h, d, 2, 0.012).translate(x, y, z);
  const top = rb(oW, t, oD, 0, lidH - t / 2, 0);
  // Rahmen als vier Stege um das Fenster (in der Deckelplatte, ausgespart durch nur-Stege)
  const frameH = t;
  const parts = [
    rb(oW, frameH, (oD - holeD) / 2, 0, lidH - frameH / 2, (oD + holeD) / 4),
    rb(oW, frameH, (oD - holeD) / 2, 0, lidH - frameH / 2, -(oD + holeD) / 4),
    rb((oW - holeW) / 2, frameH, holeD, (oW + holeW) / 4, lidH - frameH / 2, 0),
    rb((oW - holeW) / 2, frameH, holeD, -(oW + holeW) / 4, lidH - frameH / 2, 0),
    // Schürze
    rb(oW, lidH * 0.45, t, 0, lidH * 0.2, oD / 2 - t / 2),
    rb(oW, lidH * 0.45, t, 0, lidH * 0.2, -oD / 2 + t / 2),
    rb(t, lidH * 0.45, oD - 2 * t, oW / 2 - t / 2, lidH * 0.2, 0),
    rb(t, lidH * 0.45, oD - 2 * t, -oW / 2 + t / 2, lidH * 0.2, 0),
  ];
  const lid = mergeGeometries(parts, true);
  lid.computeVertexNormals();
  const glass = new THREE.PlaneGeometry(holeW * 0.98, holeD * 0.98);
  glass.rotateX(-Math.PI / 2);
  glass.translate(0, lidH - t * 0.6, 0);
  return { lid, glass };
}

export function windowGlassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xe8f4ff,
    roughness: 0.08,
    metalness: 0,
    transmission: 0.72,
    thickness: 0.02,
    transparent: true,
    opacity: 0.55,
    envMapIntensity: 1.2,
    side: THREE.DoubleSide,
  });
}

/** Strohhalm-Büschel für die Holzkiste (in der offenen Schachtel). */
export function makeStrawMesh() {
  const parts = [];
  const r = (s) => {
    let a = s, x = Math.sin(a * 12.9898) * 43758.5453; return x - Math.floor(x);
  };
  for (let i = 0; i < 48; i++) {
    const u = r(i * 19.1), v = r(i * 31.7), w = r(i * 7.3);
    const len = 0.16 + w * 0.2;
    const geo = new THREE.CylinderGeometry(0.006 + u * 0.004, 0.005, len, 3);
    geo.rotateZ((u - 0.5) * 0.9);
    geo.rotateX(Math.PI / 2 + (v - 0.5) * 0.5);
    geo.translate((u - 0.5) * 0.55, 0.02 + w * 0.03, (v - 0.5) * 0.35);
    parts.push(geo);
  }
  const g = mergeGeometries(parts, false);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xe6c86a, roughness: 0.82, metalness: 0, envMapIntensity: 0.25,
  });
  // second tone via vertex colors would be nice; a single warm straw is fine
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = false;
  mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/**
 * Atlas-Material für Metalldosen: Grundmetall, R-Kanal der Effektmaske = blankes Metall
 * (Gold/Silber/Kupfer), G-Kanal = Lack/Emaille (wenig Metall, etwas glatter).
 */
export function tinAtlasMaterial(map, rows, lid, repx = 1, extra = {}, fxMap = null, wrapY = false) {
  const mat = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 3.1,
    ...extra,
  });
  mat.defines = { PKG_LID: lid ? '1.0' : '0.0', PKG_ROWS: rows.toFixed(1), PKG_COLS: ATLAS_COLS.toFixed(1), PKG_REPX: repx.toFixed(1), PKG_WRAPY: wrapY ? '1.0' : '0.0' };
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile;\nvarying vec2 vTileUv; varying vec2 vCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vTileUv = vec2(uv.x * PKG_REPX, uv.y);
        vCell = vec2(mod(aTile, PKG_COLS), floor(aTile / PKG_COLS) * 2.0 + (1.0 - PKG_LID));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTileUv; varying vec2 vCell; uniform sampler2D fxMap;')
      .replace('#include <map_fragment>', `
        vec2 tuv = vec2(fract(vTileUv.x), PKG_WRAPY > 0.5 ? fract(vTileUv.y) : clamp(vTileUv.y, 0.0, 1.0));
        vec2 auv = vec2((vCell.x + 0.03 + 0.94 * tuv.x) / PKG_COLS, 1.0 - (vCell.y + 1.0 - (0.03 + 0.94 * tuv.y)) / PKG_ROWS);
        diffuseColor *= texture2D(map, auv);
        vec4 pkgFx = texture2D(fxMap, auv);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.14, pkgFx.r); roughnessFactor = mix(roughnessFactor, 0.45, pkgFx.g);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 1.0, pkgFx.r); metalnessFactor = mix(metalnessFactor, 0.12, pkgFx.g);')
      .replace('#include <opaque_fragment>', `
        {
          vec3 tinN = normalize(normal);
          vec3 tinV = normalize(vViewPosition);
          vec3 tinL = normalize(vec3(0.42, 0.94, 0.52));
          float tinRim = pow(clamp(1.0 - max(dot(tinN, tinV), 0.0), 0.0, 1.0), 2.2);
          float tinFill = 0.2 + 0.3 * max(dot(tinN, tinL), 0.0);
          outgoingLight += diffuseColor.rgb * (tinFill + tinRim * 0.5);
          float tinSpec = pow(max(dot(tinN, normalize(tinL + tinV)), 0.0), 40.0);
          outgoingLight += vec3(1.0, 0.97, 0.92) * tinSpec * (0.22 + 0.16 * pkgFx.r);
        }
        #include <opaque_fragment>`);
    sh.uniforms.fxMap = { value: fxMap };
  };
  mat.customProgramCacheKey = () => 'tinA' + lid + repx + wrapY;
  return mat;
}

export const MULTI_SHAPES = new Set(['box', 'tin', 'tinbox', 'window']);
export const TIN_SHAPES = new Set(['tin', 'tinbox']);
