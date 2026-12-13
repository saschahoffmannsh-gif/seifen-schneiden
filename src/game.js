// Spielablauf (Zustandsmaschine):
//   choose  -> keine Bestellung: Zettel am mittleren Brett antippen, groß lesen, annehmen
//   shelf   -> Bestellung aktiv: Wandschrank antippen -> Vollbild-Schrank, passende Schublade finden
//   cabinet -> Schrank ist offen
//   flying  -> Seife fliegt vom Regal über die Schale
//   cutting -> Seife hin und her wischend in die Schale schneiden
//   oven    -> Würfel schmelzen (Timer mit Fortschrittsbalken)
//   reveal  -> fertige marmorierte Seife aus der Form nehmen
//   unmolded -> "Verkaufen": Schale verschwindet, Seife legt sich auf den Tisch
//   pickPkg -> Päckchen im Regal antippen -> fliegt auf den Tisch, Deckel geht ab
//   pickSoap -> Seife antippen -> fliegt ins Päckchen, Deckel drauf
//   packed  -> Päckchen zur Seite wischen -> verschickt, Geld gutgeschrieben, neue Bestellung
import * as THREE from 'three';
import { BLOCK, BOWL, CUBE, CUT, OVEN_SECONDS, BLOCK_BASE_Y, SLICES, MOULD_CUBES, PCT_PER_SLICE } from './config.js';
import { SOAP_BY_ID } from './soaps.js';
import { LUXURY_SOAPS, applyLuxuryUnlocks, luxVisible, luxBuyable, luxuryUnlockedBetween, recordSample, rememberLastLux, isLuxury, LUX_SAVE_PREFIX, LUX_BY_KEY, labStock, takeLabSample, addLabSamples, labRoom, LAB_BATCH } from './luxury.js';
import { luxuryThumb, luxMetal, luxRough } from './luxuryLooks.js';
import { LuxuryPack } from './luxuryPack.js';
import { makeMarbleTexture } from './marble.js';
import { sndCut, sndPaper, sndDrawer, sndStack, sndWood, sndThump, sndGlass, sndCeramic, sndCardboard, sndLid, sndMetalLid, sndMetalTick, sndFabric, sndCoins, sndCreak, sndSlide, sndWhoosh, sndBuzz, sndPerfect, sndPop, sndCombo, sndZen, haptic } from './audio.js';
import { fx } from './fx.js';
import { moodHtml } from './ui.js';
import { SHELF_SCALE } from './shelfSoaps.js';
import { PKG, TABLE_SPOT, PKG_SHELF_SCALE, SHADOW_SOAP, SHADOW_LID, MULTI, multiPose } from './packages.js';
import { TABLE_Y, CABINET, SHELF_FRONT_Z, MIDDLE_SHELF, SHELF_Z, DECO_SPOTS, DECO_Y, SHELF_VIEW_X } from './setting/wall.js';
import { OrderNotes, NOTE_COUNT } from './orderNotes.js';
import * as shop from './shop.js';
import { barsNeeded, makeOrder, orderSorts, setItem, slicesNeeded, soapCountFor } from './orders.js';
import { ADDITIVES, ADD_CATS, MAX_ADDITIVES, additiveThumb } from './additives.js';
import { isDebug } from './debug.js';
import { save, applyUnlocks, BAR_SLICES, BAR_PRICE, STOCK_MAX } from './save.js';
import { grantOrderXp, sortPrice, sortLevel, isSortUnlocked, progressInfo } from './progress.js';
import { mixTolerance, mixAccuracy, starsFromAccuracy, priceFactor, patienceTiming, patienceFromTime, finalRating } from './challenge.js';
import { rollSpecial, bulkSoapCount, patienceScale, giftSatisfied, GIFT_NEED, isPremiumPack, isTinPack, awardFriendship, friendTipBonus, friendState } from './customers.js';
import { noteShipment } from './daily.js';
import { soapSpriteUrl } from './apothecary.js';
import { SOAP_SHAPES, DEFAULT_SHAPE, giftShapes, shapeGeometry, shapeEmboss, shapeIconURL, insideShape, shapeTopY } from './shapes.js';
import { PKG_CATS, PACKAGE_TYPES, packagesUnlockedBetween, packageAvailable } from './decor.js';
import { Deco } from './deco.js';
import { Showcase } from './showcase.js';
import { CutRig } from './cutRig.js';
import { DECO_ITEMS, DECO_GROUPS, phaseOf, groupOf } from './decoItems.js';
import { KNIFE_X, SKEW_RISE, poseKnife, syncSlope } from './cutGeom.js';
// Schneide-Kamera im Spiel (SS-14). Der Startbildschirm behält ZOOM_FIT_*/CLOSE_DIR aus cutGeom.js.
const STATION_CAM = { dir: [0, 0.58, 1], fitW: 2.4, fitH: 2.95, ly: 0.78, lz: -0.18 };   // schlankeres Dock: Schachtel und Wandregal größer im Bild
// SS-24: näher ran beim Schneiden (~1,5× so groß auf dem Bild); das Wandregal darf aus dem Rahmen.
const CUT_CAM = { dir: new THREE.Vector3(0.2, 1.15, 1).normalize(), fitW: 2.13, fitH: 2.6, lookDy: 0.3 };
// Probe: gleiche Blickrichtung, etwas höherer Ausschnitt, damit Seife oben und Karton unten passen
const SAMPLE_CAM = { dir: CUT_CAM.dir, fitW: 2.3, fitH: 3.35, lookDy: -0.12 };
const SAMPLE_BOX_LIFT = 0.16;
const SAMPLE_CUBES_DI = 1.1;   // 3 Spalten um die Mitte
const SAMPLE_CUBES_DJ = 1.6;   // 4 Reihen um die Mitte  -> 12 Würfel je Scheibe

const FILL_CAP = 40, FILL_MAX_KINDS = 4;     // Teile pro Füllungs-Sorte, verschiedene Füllungen
const DRAG_LIFT = 55;                        // px: Deko schwebt so weit über dem Finger
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TABLE_Y + 0.75));
const _dragPos = new THREE.Vector3(), _dragTarget = new THREE.Vector3();

const TAKE_MAX = 9;                                 // Stücke je Sorte, die ins Regal passen (Zähler einstellig)
const BAR_TABLE_SCALE = 0.85;                       // Seife auf dem Tisch / im Päckchen
const BAR_HALF_H = 0.18 * BAR_TABLE_SCALE;          // halbe Höhe der liegenden Seife
const ZOOM_TIME = 0.85;                             // s für die Kamerafahrt zur Seife und zurück
const PRESENT_LIFT = 0.32;                          // Präsentation: Seife steigt über die Wunschkarte
const easeInOut = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3();

const _m4 = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _qq2 = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0), _side = new THREE.Vector3(1, 0, 0);
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hit = new THREE.Vector3();
const _plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(BLOCK.nz * CUBE / 2 + 0.05));
const _invM = new THREE.Matrix4(), _camDir = new THREE.Vector3();
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);

const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export class Game {
  constructor({ renderer, scene, camera, camBase, ovenLight, bg, bowl, bowlShadow }, ui, input, block, loose, knife, confetti, shelf, packages) {
    Object.assign(this, { renderer, scene, camera, camBase, ovenLight, bg, bowl, bowlShadow, ui, input, block, loose, knife, confetti, shelf, packages });
    this.anims = [];             // laufende Animationen (werden nur bei Ereignissen angelegt)
    this.pkgSlot = -1;
    this.swipe = { active: false, x0: 0, y0: 0, t0: 0, dx: 0 };
    // Seife im Regal antippen: Raycast NUR beim Tippen, nicht pro Frame
    this.tapNdc = new THREE.Vector2();
    const canvas = renderer.domElement;
    this.isAvailable = (x) => this.slicesLeft(x.id) > 0;   // nur Sorten mit Seife im Regal antippbar
    const endSwitchTap = (e) => {
      const t = this.switchTap; this.switchTap = null;
      if (!t || e.pointerId !== t.id || this.state !== 'cutting' || e.type !== 'pointerup') return;
      if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 12 && performance.now() - t.t < 600) this.switchSoap(t.i);
    };
    canvas.addEventListener('pointerup', endSwitchTap);
    canvas.addEventListener('pointercancel', endSwitchTap);
    canvas.addEventListener('pointerdown', (e) => {
      const st = this.state;
      const r = canvas.getBoundingClientRect();
      this.tapNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      if (this.inStation) {
        if (!this.stIdle()) return;
        if (this.stStep === 'table') {
          const i = this.hitStationSoap();
          if (i >= 0) { this.selectStationSoap(i); this.ui.popup('Erst die Schachtel wählen'); return; }
        }
        if (this.stStep === 'box') {
          const i = this.hitStationSoap();
          if (i >= 0) { this.placeSoap(i); return; }
        }
        if (this.stStep === 'lid') {
          if (this.sampleCutting) return; // Input treibt das Küchen-Schneiden; kein Deckel
          if (this.hitBox()) { this.putLid(); return; }
        }
        if (st === 'packed') this.swipeStart(e);
        return;
      }
      if (st === 'unmolded') { this.showcase.down(e); return; }
      if (st === 'decorFill' || st === 'packed') {
        if (this.drag || this.deco.busy) return;
        // Deko-Regal antippen > gewählte Deko ziehen > (zu) Päckchen wegwischen
        const gr = this.pickDecoShelf();
        if (gr && st === 'decorFill' && groupOf(gr).phase === 'lid') { this.lidFirst(); return; }
        if (gr) { this.openDecoSheet(gr); return; }
        // Deckel antippen = Deckel drauf (nur so geht er zu)
        if (st === 'decorFill' && this.hitLid(e)) { this.closeLid(); return; }
        if (this.armed) { this.startDrag(this.armed, e); return; }
        if (st === 'packed') this.swipeStart(e);
        return;
      }
      // Während des Schneidens: andere Seife im Wandregal antippen (nur kurzer Tipp, kein Wisch)
      if (st === 'cutting') {
        const i = this.shelf.pick(this.tapNdc, this.camera, this.isAvailable);
        if (i >= 0) {
          this.switchTap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), i };
          this.cutHeld = 'stale';
        }
        return;
      }
      if (st !== 'choose' && st !== 'shelf' && st !== 'pickPkg' && st !== 'pickSoap') return;
      // Seife im Wandregal tippen = als Nächste schneiden
      if (st === 'shelf' && this.stocked) {
        const i = this.shelf.pick(this.tapNdc, this.camera, this.isAvailable);
        if (i >= 0) { this.pickSoap(i); return; }
      }
      const n = this.notes.pick(this.tapNdc, this.camera);
      if (n >= 0) { this.openNote(n); return; }
      if (st === 'choose' || st === 'shelf') {
        if (this.hitCabinet()) this.openCabinet();
      } else if (st === 'pickPkg') {
        if (this.packages.pick(this.tapNdc, this.camera) >= 0) this.openPicker();
      } else if (this.hitBar()) this.soapIntoPackage();
    });
    window.addEventListener('pointermove', (e) => { if (this.showcase.move(e)) return; if (this.drag) this.dragMove(e); else if (this.sampleCutting) return; else this.swipeMove(e); });
    window.addEventListener('pointerup', (e) => { if (this.showcase.up(e)) return; if (this.drag) this.dragEnd(e); else if (this.sampleCutting) return; else this.swipeEnd(e); });
    window.addEventListener('pointercancel', (e) => { if (this.showcase.up(e)) return; if (this.drag) this.dragEnd(e, true); else if (this.sampleCutting) return; else this.swipeEnd(e, true); });
    // Deko: freigeschaltete aus dem Spielstand, 3D-Teile am Päckchen
    applyUnlocks(DECO_ITEMS, 'deco:');
    applyUnlocks(SOAP_SHAPES, 'shape:');
    this.deco = new Deco(scene, packages);
    this.drag = null; this.armed = null;
    applyUnlocks(PACKAGE_TYPES, 'pkg:');
    applyUnlocks(ADDITIVES, 'add:');
    applyLuxuryUnlocks();
    this.luxPack = new LuxuryPack(scene);
    this.packSample = null;
    this.sampleCutting = false;
    this.sampleCutPtr = null;
    this.additives = [];          // Zusätze in der aktuellen Seifenmasse
    this.pcts = {};               // aktuelle Anteile in der Form (Prozent je Sorten-id), ohne Allokation pro Frame
    this.stockOf = (id) => save.stock(id);
    this.coins = save.coins;     // Münzen bleiben gespeichert (localStorage)
    ui.setCoins(this.coins);
    this.state = 'shelf';
    this.cutIds = new Set();      // welche Sorten schon in der Schale sind
    this.bgBase = bg.clone();
    this.bgHot = new THREE.Color('#ffd2b0');

    // Messer-Zustand
    this.knifeX = 0; this.knifeTargetY = 0; this.cutHeld = false; this.cutGrab = 0;
    this.knifeY = 2; this.knifeZ = 0; this.knifeTilt = 0;
    this.sliceProgress = 0; this.cutRaw = -1; this.returning = false; this.slicesCut = 0;
    knife.position.set(0, 2.2, BLOCK.nz * CUBE / 2 + 0.03);
    knife.visible = false;
    // Seife + Messer + Seifenbrett kippen gemeinsam (45° nach hinten beim Schneiden)
    this.rig = new CutRig(scene);
    this.rig.add(block.mesh);
    this.rig.add(knife);
    // Kamera: Grundstellung <-> Nahaufnahme der Seife beim Schneiden (weich überblendet)
    this.zoomT = 0; this.zoomE = 0; this.camVersion = -1;
    this.closePos = new THREE.Vector3(); this.closeLook = new THREE.Vector3();
    this.stPos = new THREE.Vector3(); this.stLook = new THREE.Vector3(); this.stT = 0; this.stE = 0;
    this.samplePos = new THREE.Vector3(); this.sampleLook = new THREE.Vector3();
    this.sampleBoxLift = 0; this._sampleCamActive = false; this._sampleFinishIn = null;

    // Fertige Seife (Geometrie + Material einmalig; nur die Textur wechselt pro Seife)
    this.barMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0 });
    // Oberseite mit Prägung (Bump je Seifenform), Seiten glatt; Geometrie wechselt mit der Form
    this.barTopMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0, bumpScale: 7 });
    this.shape = DEFAULT_SHAPE;
    this.bar = new THREE.Mesh(shapeGeometry(DEFAULT_SHAPE.id), [this.barTopMat, this.barMat]);
    this.keptMaps = new Set(); this.stSoaps = []; this.stN = 0;
    this.cutHomesReady = false; this.packHomesReady = false; this.cutShelfN = 0;
    this.bar.visible = false;
    scene.add(this.bar);
    // geschmolzene Seife in der Schale (Kegelstumpf, Höhe per Skalierung)
    this.liquid = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48), this.barMat);
    this.liquid.visible = false;
    scene.add(this.liquid);
    // eingebettete Perlen / Goldflocken auf der fertigen Seife (Kinder der Seife -> wandern mit ins Päckchen)
    this.pearlMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshPhysicalMaterial({ color: '#fbf6ee', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08,
      iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 520, sheen: 0.6, sheenColor: 0xfff2f6, envMapIntensity: 1.6 }), 48);
    this.flakeMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshStandardMaterial({ color: '#e5c25c', roughness: 0.28, metalness: 1 }), 48);
    for (const m of [this.pearlMesh, this.flakeMesh]) { m.count = 0; m.frustumCulled = false; this.bar.add(m); }
    this.showcase = new Showcase(scene);

    // Klick-Geräusch, wenn Würfel landen
    // gelöste Würfel: aus Block-Koordinaten in die Welt (gekippte Seife), mit gleicher Lage
    this.onCube = (x, y, z, r, g, b, id) => {
      if (this.sampleCutting) {
        const i = Math.round(x / CUBE + (BLOCK.nx - 1) / 2);
        const j = Math.round((y - BLOCK_BASE_Y) / CUBE - 0.5);
        const di = Math.abs(i - (BLOCK.nx - 1) / 2);
        const dj = Math.abs(j - (BLOCK.ny - 1) / 2);
        if (di > SAMPLE_CUBES_DI || dj > SAMPLE_CUBES_DJ) return;
      }
      this.rig.toWorld(_a.set(x, y, z), _b);
      loose.spawn(_b.x, _b.y, _b.z, r, g, b, id, this.rig.outer.rotation.x);
    };

    // Bestell-Zettel am mittleren Brett + Seifenschrank
    this.notes = new OrderNotes(scene);
    // Puzzle-Kurve: erster Auftrag ist der Lernauftrag (1 Seife); daneben hängt von Anfang an ein Auftrag mit 2 Seifen
    for (let i = 0; i < NOTE_COUNT; i++) this.notes.set(i, this.newOrder(i === 0 && save.done === 0, i === 1));
    this.activeNote = -1;
    this.order = null;
    // Seifenschrank-Zähler: take = Map soapId -> geholte Stücke, takeDrawer = soapId -> Schublade mit dem Zähler
    this.take = new Map(); this.stocked = false;
    // Seifen im Regal für diesen Auftrag: soapId -> { pieces: ganze+angeschnittene Stücke, cur: Scheiben im vordersten Stück }
    this.supply = new Map(); this.pending = 0;
    this.toChoose();
  }

  /** Neuer Auftrag nach der Stufen-Kurve (orders.soapCountFor). Ab Stufe 5 mindestens ein 2-Seifen-Zettel am Brett. */
  newOrder(first = false, forceMulti = false, opts = {}) {
    const level = progressInfo().level;
    const boardKinds = this.notes ? this.notes.orders.filter((o) => o && o !== this.order).map((o) => o.kind).filter(Boolean) : [];
    let kind = first ? null : ('kind' in opts ? opts.kind : rollSpecial({ level, done: save.done, boardKinds }));
    const multiOnBoard = this.notes && this.notes.orders.some((o) => o && o.items.length > 1 && o !== this.order);
    let soapCount = 0;
    if ('soapCount' in opts && opts.soapCount) soapCount = opts.soapCount;
    else if (kind === 'bulk') soapCount = bulkSoapCount(level);
    else if (!first) {
      soapCount = soapCountFor(level, save.done);
      if ((forceMulti || !multiOnBoard) && level >= 5 && soapCount < 2) soapCount = 2;
    }
    const made = makeOrder({
      first, done: save.done, soapCount, kind, level,
      customer: opts.customer,
      avoid: this.noteNames(), avoidRecipes: this.noteRecipes(),
      lux: opts.lux || null, luxPct: opts.luxPct || 0,
      keys: opts.keys, mix: opts.mix,
    });
    // SS-37: Schnittwunsch – ab Stufe 2 will etwa jede dritte Kundin N glatte Schnitte (ein Zug, ohne Absetzen)
    const inTut = typeof window !== 'undefined' && window.__tutorial && window.__tutorial.active;
    if (!first && !inTut && !opts.noCut && level >= 2 && kind !== 'rush' && Math.random() < 0.3) {
      let tot = 0; for (const v of slicesNeeded(made).values()) tot += v;
      const need = Math.max(3, Math.min(6, Math.round(tot * 0.45)));
      made.cut = { need, pay: 8 + need * 3 };
    }
    return made;
  }

  noteRecipes() { return this.notes ? this.notes.orders.filter(Boolean).map((o) => o.mix.map((m) => m.soap.id + ':' + m.pct).join('+')) : []; }
  noteNames() { return this.notes ? this.notes.orders.filter(Boolean).map((o) => o.customer) : []; }

  /** Keine Bestellung aktiv: Spieler wählt einen Zettel am Brett. */
  toChoose() {
    this.state = 'choose';
    this.order = null;
    this.cutIds.clear();
    this.ui.setOrder(null);
    this.ui.setPatience(null);
    this.ui.setCut(null);
    this.shelf.setSoaps([]);
    this.ui.hint('Die nächste Kundin wartet im Laden');
    this.ui.actions([{ label: '🏠 Zum Laden', onClick: () => this.onRoomDone && this.onRoomDone() }]);
  }

  /** Zettel i groß öffnen; annehmen nur, wenn gerade keine Bestellung läuft. */
  openNote(i) {
    const o = this.notes.orders[i];
    if (!o) return;
    haptic(6);
    this.ui.openNote(o, false, null, { lockText: 'Bestellungen nimmst du im Laden an' });
  }

  /** Darf im Menü eine Bestellung gewählt werden? (keine aktiv, oder die aktive ist noch nicht angefasst = Wechsel erlaubt) */
  get canPickOrder() { return (this.state === 'choose' && !this.order) || (!!this.order && !this.stocked && this.state === 'shelf'); }
  /** Aktive Bestellung wartet noch auf ihre Seifen aus dem Regal (Menü -> Seifenregal). */
  get needsSoaps() { return !!this.order && !this.stocked && this.state === 'shelf'; }

  acceptOrder(i) {
    if (!this.canPickOrder || !this.notes.orders[i]) return;
    this.orderClean = 0; this.cleanCombo = 0;
    if (this.order) {   // Wechsel: bisherige Bestellung zurück ans Brett
      this.resetOrderProgress();
      if (this.activeNote >= 0) this.notes.setActive(this.activeNote, false);
      this.activeNote = -1; this.order = null;
    }
    this.order = this.notes.orders[i];
    this.activeNote = i;
    this.notes.setActive(i, true);
    this.cutIds.clear();
    this.resetOrderProgress();
    this.ui.setOrder(this.order);
    this.refreshMix();
    this.ui.setPatience(this.patienceInfo());
    sndPaper();
    this.toShelf();
  }

  /** Auftrag (wieder) von vorn: Seife 1, nichts geholt, Schale leer, vorgemerkte Münzen weg. */
  resetOrderProgress() {
    this.dropFinished();
    setItem(this.order, 0);
    this.take.clear(); this.supply.clear(); this.stocked = false; this.pending = 0;
    this.cutHomesReady = false; this.packHomesReady = false; this.cutShelfN = 0;
    this.additives = []; this.warnedAdd = false;
    this.soapStars = [];   // Shop-Bewertung: Sterne je fertiger Seife dieses Auftrags
    this.patElapsed = 0; this.patStarted = false; this._patShown = -1; this._mixPerfect = false;
    this.cutIds.clear();
    this.loose.clear();
    this.shelf.setSoaps([]);
  }

  /** Antippen des Wandschranks: Tipp oberhalb seiner Unterkante, zwischen seinen Seiten (nur beim Tippen). */
  hitCabinet() {
    const C = CABINET;
    _a.set(C.x - C.w / 2, C.bottom, SHELF_FRONT_Z + 0.06).project(this.camera);
    _b.set(C.x + C.w / 2, C.bottom, SHELF_FRONT_Z + 0.06).project(this.camera);
    return this.tapNdc.y > Math.min(_a.y, _b.y) - 0.02 && this.tapNdc.x > _a.x && this.tapNdc.x < _b.x;
  }

  /** Anteile in der Form neu zählen (Prozent der Form je Sorte) und im Zettel anzeigen. */
  refreshMix() {
    if (!this.order) return;
    const c = this.loose.typeCounts;
    let fill = 0;
    for (const s of SOAP_BY_ID) { const p = c[s.id] * 100 / MOULD_CUBES; this.pcts[s.id] = p; fill += p; }
    for (const s of LUXURY_SOAPS) { const p = (c[s.id] || 0) * 100 / MOULD_CUBES; this.pcts[s.id] = p; fill += p; }
    this.fillPct = fill;
    const ev = mixAccuracy({ mix: this.order.mix, pcts: this.pcts, fill }, mixTolerance(progressInfo().level));
    this.ui.setMix(this.order, this.pcts, fill, this.additives, null, null, { soft: ev.soft, tight: ev.tight, perfect: ev.perfect });
    if (ev.perfect && !this._mixPerfect) {
      this._mixPerfect = true;
      sndPerfect();
      haptic(10);
      const card = document.getElementById('order');
      if (card) fx.sparkle(card, 16);
    } else if (!ev.perfect) this._mixPerfect = false;
  }

  /** Arbeitszeit zählt nur in Küche und an der Geschenktheke, nicht im Menü. */
  shouldTickPatience() {
    if (typeof window !== 'undefined' && window.__tutorial && window.__tutorial.active) return false;
    if (!this.order) return false;
    if (this.state === 'choose' || this.state === 'sending' || this.state === 'failed' || this.state === 'waiting') return false;
    if (typeof document !== 'undefined' && document.body.classList.contains('menu-open')) return false;
    const start = typeof document !== 'undefined' && document.getElementById('start');
    if (start && start.classList.contains('open') && !start.classList.contains('gone')) return false;
    if (this.inStation) return true;
    return this.state !== 'choose';
  }

  patienceInfo() {
    const o = this.order;
    const items = (o && o.items) || [];
    const timing = patienceTiming({
      soaps: items.length || 1,
      additive: items.some((it) => it.additive) || !!(o && o.additive),
      scale: patienceScale(o),
    });
    return patienceFromTime(this.patElapsed || 0, timing);
  }

  tickPatience(dt) {
    if (!this.shouldTickPatience() || !(dt > 0)) return;
    this.patStarted = true;
    this.patElapsed = (this.patElapsed || 0) + dt;
    const p = Math.round(this.patienceInfo().frac * 100);
    if (p === this._patShown) return;
    this._patShown = p;
    this.ui.setPatience(this.patienceInfo());
  }

  /** Test-Hook: Anteile setzen und Bewertung/Balken aktualisieren, ohne Würfel zu simulieren. */
  // ---------- SS-37: Feierabend-Schnitzblock (eigener Zustand 'zen', ohne Auftrag) ----------
  /** Ruhiger Tagesabschluss: ein ganzer Block ohne Zeitdruck schneiden. Nur ohne laufenden Auftrag. */
  startZen() {
    if (this.order || this.inStation || this.state === 'zen') return false;
    const pool = SOAP_BY_ID.filter((s) => ['lavendel', 'kamille', 'rose', 'vanille'].includes(s.key));
    const soap = pool[(Math.random() * pool.length) | 0] || SOAP_BY_ID[0];
    this.zen = { soap, slices: 0, clean: 0, note: 0 };
    this.state = 'zen';
    document.body.classList.add('zen-mode');
    this.bowl.visible = true; this.bowlShadow.visible = true;
    this.rig.reset();
    this.block.load(soap, SLICES);
    this.block.mesh.visible = true;
    this.loose.clear(); if (this.loose.flush) this.loose.flush();
    this.loose.mesh.visible = true;
    this.loose.blockHalfX = this.block.halfX; this.loose.blockHalfZ = this.block.halfZ;
    this.loose.blockTop = -1;
    this.knife.visible = true;
    this.knifeY = this.block.topY + 0.6; this.knifeZ = this.block.cutZ;
    this.knifeX = KNIFE_X; this.knifeTilt = 0;
    this.cutHeld = this.input.down ? 'stale' : false;
    this.sliceProgress = 0; this.cutRaw = -1; this.returning = false; this.slicesCut = 0; this._sliceLift = false;
    this.ui.hint(`Feierabend: ${soap.name} ganz in Ruhe schneiden`);
    this.ui.actions([{ label: 'Genug für heute', onClick: () => this.finishZen() }]);
    this.ui.setCoins && this.ui.setCoins(this.coins);
    return true;
  }

  zenSlice(done) {
    const z = this.zen; if (!z) return;
    const dur = this._cutClock - (this._sliceT0 ?? this._cutClock);
    const clean = !this._sliceLift && dur > 0.04 && dur <= 1.4;   // ohne Zeitdruck: großzügiger als im Laden
    this._sliceLift = false;
    z.slices++;
    if (clean) z.clean++;
    sndZen(z.note++);
    if (clean && z.clean % 3 === 0) this.ui.popup(['Schön ruhig', 'Wie Butter', 'Herrlich', 'Ganz glatt'][(z.clean / 3 - 1) % 4]);
    if (done || z.slices >= SLICES) { setTimeout(() => this.finishZen(), 900); this.returning = false; this.knife.visible = false; return; }
    this.returning = true;
  }

  finishZen() {
    const z = this.zen; if (!z || this._zenEnding) return;
    this._zenEnding = true;
    const coins = 5 + z.clean * 2, star = z.slices >= 6 ? 1 : 0;
    this.coins += coins; save.coins = this.coins;
    if (star) shop.addStars(1);
    shop.markZen();
    this.ui.setCoins(this.coins, true);
    this.ui.actions([]); this.ui.hint('');
    this.ui.popup(z.slices ? `Feierabend-Ruhe: +${coins} 🪙${star ? ' +1 ⭐' : ''}` : 'Bis morgen!');
    try { this.confetti.burst(0, 0.6, 0, 40); } catch { /* optional */ }
    setTimeout(() => {
      this.block.mesh.visible = false; this.knife.visible = false;
      this.loose.clear(); if (this.loose.flush) this.loose.flush(); this.loose.mesh.visible = false;
      document.body.classList.remove('zen-mode');
      this.zen = null; this._zenEnding = false;
      this.state = 'choose'; this.toChoose();
      if (window.__menu && window.__menu.show) window.__menu.show();
    }, 1700);
  }

  /** Test-Hook (nur ?debug oder window.__test): ein Schneidezug von oben bis unten in dur Sekunden Spielzeit. */
  debugCutStroke(dur = 0.35) {
    if (!(isDebug() || (typeof window !== 'undefined' && window.__test))) return false;
    if (!this.block || !this.block.active || this.returning || this._autoCut) return false;
    this._autoCut = { t: 0, dur };
    return true;
  }

  debugSetMix(pctsById, fill) {
    if (!isDebug()) return null;
    this.pcts = { ...(this.pcts || {}) };
    for (const s of SOAP_BY_ID) this.pcts[s.id] = 0;
    for (const s of LUXURY_SOAPS) this.pcts[s.id] = 0;
    let sum = 0;
    for (const [id, v] of Object.entries(pctsById || {})) {
      const n = +v || 0;
      this.pcts[+id] = n;
      sum += n;
    }
    this.fillPct = fill != null ? +fill : sum;
    if (this.order) {
      const ev = mixAccuracy({ mix: this.order.mix, pcts: this.pcts, fill: this.fillPct }, mixTolerance(progressInfo().level));
      this.ui.setMix(this.order, this.pcts, this.fillPct, this.additives, null, null, { soft: ev.soft, tight: ev.tight, perfect: ev.perfect });
      if (ev.perfect && !this._mixPerfect) {
        this._mixPerfect = true;
        sndPerfect();
        const card = document.getElementById('order');
        if (card) fx.sparkle(card, 16);
      } else if (!ev.perfect) this._mixPerfect = false;
    }
    return this.rateMix();
  }

  /** Test-Hook: verstrichene Arbeitszeit (s) setzen und die Laune-Leiste zeichnen. */
  debugSetPatience(seconds) {
    if (!isDebug()) return null;
    this.patElapsed = Math.max(0, +seconds || 0);
    this.patStarted = true;
    this._patShown = -1;
    const info = this.patienceInfo();
    this.ui.setPatience(info);
    return info;
  }

  /** Test-Hook: Brett mit bestimmten Auftragsarten füllen (gift / rush / bulk / null). */
  debugSetBoard(kinds = [], customers = []) {
    if (!isDebug()) return null;
    const list = Array.isArray(kinds) ? kinds : [kinds];
    this.order = null; this.activeNote = -1;
    for (let i = 0; i < NOTE_COUNT; i++) {
      const kind = i < list.length ? list[i] : null;
      const o = this.newOrder(false, kind === 'bulk', { kind, customer: customers[i], soapCount: kind === 'bulk' ? 4 : 0 });
      this.notes.set(i, o);
    }
    this.toChoose();
    return this.notes.orders.map((o) => o && ({ id: o.id, customer: o.customer, kind: o.kind, n: (o.items || []).length, hints: o.hints, lux: o.lux || null }));
  }

  /** Test-Hook: alle Luxusseifen freischalten und optional Münzen setzen. */
  debugUnlockLuxury(coins) {
    if (!isDebug()) return null;
    for (const s of LUXURY_SOAPS) { save.unlock(LUX_SAVE_PREFIX + s.key); s.unlocked = true; }
    if (coins != null) { this.coins = coins | 0; save.coins = this.coins; this.ui.setCoins(this.coins); }
    return { unlocked: LUXURY_SOAPS.map((s) => s.key), coins: this.coins };
  }

  /** Test-Hook: Proben-Zähler eines Kunden setzen. */
  debugSetSamples(name, key, n) {
    if (!isDebug()) return null;
    const rec = friendState(name);
    const all = save.friends;
    if (!all[name]) all[name] = { xp: rec.xp, hearts: rec.hearts, orders: rec.orders, gifts: [] };
    if (!all[name].samples) all[name].samples = {};
    if (key) all[name].samples[key] = Math.max(0, n | 0);
    save.flush();
    return { name, samples: { ...all[name].samples } };
  }

  /** Test-Hook: fertige Seife in der Präsentation (für die Höhe über der Wunschkarte). */
  debugPresent({ soapCount = 2, customer = 'Frieda', keys = ['apfel', 'birne'] } = {}) {
    if (!isDebug()) return null;
    if (this.inStation) this.leaveStation();
    const o = this.newOrder(false, false, { kind: null, customer, soapCount, keys });
    this.notes.set(0, o);
    if (!this.order) this.acceptOrder(0);
    else {
      this.order = o;
      setItem(o, 0);
      this.ui.setOrder(o);
    }
    const pcts = {};
    for (const m of o.mix || []) pcts[m.soap.id] = m.pct;
    this.pcts = pcts;
    const parts = (o.mix || []).map((m) => ({ rgb: m.soap.base, w: m.pct }));
    if (!parts.length) parts.push({ rgb: [0.75, 0.82, 0.4], w: 1 });
    if (this.barMat.map && !this.keptMaps.has(this.barMat.map)) this.barMat.map.dispose();
    this.barMat.map = makeMarbleTexture(parts, 128, { tint: [], specks: [] });
    this.barTopMat.map = this.barMat.map;
    this.barMat.needsUpdate = this.barTopMat.needsUpdate = true;
    this.quality = { accuracy: 100, grade: 'Perfekt', perfect: true, price: 70, addOk: true, shapeOk: true };
    this.price = 70;
    this.ui.setMix(o, pcts, 100, o.additive ? [o.additive] : [], null, null, { perfect: true });
    this.state = 'reveal';
    this.bowl.visible = true; this.bowlShadow.visible = true;
    this.unmold(o.shape || DEFAULT_SHAPE);
    return { state: this.state, customer: o.customer, items: (o.items || []).length, y: this.bar && this.bar.position.y };
  }

  /** Test-Hook: Probe-Schneiden an der offenen Schachtel starten. */
  debugStartSample(key = 'gold') {
    if (!isDebug()) return null;
    const s = LUX_BY_KEY[key];
    if (!s) return { ok: false };
    s.unlocked = true;
    if (!this.packSample) {
      if (labStock(s.key) <= 0) addLabSamples(s.key, LAB_BATCH);   // Test: Vorrat aus dem Labor
      this.packSample = s;
    }
    this.startSampleCut(s);
    return { ok: true, key: s.key, coins: this.coins, stock: labStock(s.key), step: this.stStep };
  }

  /** Test-Hook: eine Probenscheibe durchschneiden (Würfel fallen in die Schachtel). */
  debugSampleSlice() {
    if (!isDebug() || !this.sampleCutting || !this.block) return null;
    this.block.cutTo(1, this.onCube, 0);
    this.sliceProgress = 1;
    this.completeSlice();
    return {
      slices: this.luxPack ? this.luxPack.slices : 0,
      cubes: this.loose ? this.loose.used : 0,
      done: !!(this.luxPack && this.luxPack.done),
      rich: !!(this.luxPack && this.luxPack.rich),
      finishIn: this._sampleFinishIn,
    };
  }

  /** Test-Hook: feste Regalplätze (Küche/Theke) zum Vergleich vor/nach dem Nehmen. */
  debugShelfHomes() {
    if (!isDebug() || !this.shelf) return null;
    const slots = [];
    for (let i = 0; i < 4; i++) {
      const s = this.shelf.soaps[i];
      const h = this.shelf.home[i];
      slots.push({
        i,
        id: s ? s.id : null,
        name: s ? s.name : null,
        visible: !!(s && this.shelf.mesh && this.shelf.isShown && this.shelf.isShown(i)),
        hx: h ? +h.x.toFixed(4) : null,
        hy: h ? +h.y.toFixed(4) : null,
        hz: h ? +h.z.toFixed(4) : null,
      });
    }
    const finished = ((this.order && this.order.finished) || []).map((f, j) => ({
      j, inBox: !!f.inBox,
      x: f.mesh ? +f.mesh.position.x.toFixed(4) : null,
      y: f.mesh ? +f.mesh.position.y.toFixed(4) : null,
      z: f.mesh ? +f.mesh.position.z.toFixed(4) : null,
      hx: f.home ? +f.home.x.toFixed(4) : null,
      hz: f.home ? +f.home.z.toFixed(4) : null,
    }));
    return { cutReady: this.cutHomesReady, packReady: this.packHomesReady, n: this.cutShelfN, cutting: this.state, slots, finished };
  }


  /** Sorten der Bestellung, von denen noch deutlich zu wenig in der Form ist. */
  missingSoaps() { return this.order ? this.order.mix.filter((m) => (this.pcts[m.soap.id] || 0) < m.pct - 4).map((m) => m.soap) : []; }

  /**
   * Vollbild-Schrank: Seifen für den ganzen Auftrag herausnehmen. Jedes Fach ist immer voll; jedes
   * Antippen nimmt ein ganzes Stück mehr (Zähler am Fach), das Minus legt eins zurück. Mit
   * „Seifen nehmen“ ist die Auswahl für diesen Auftrag endgültig (Schrank bleibt danach zu).
   * Kein Hinweis, wie viele Stücke nötig sind – das ist das Rätsel.
   */
  openCabinet() {
    if (this.stocked && this.order) { this.cabinetLocked(); return; }
    // Der Weg läuft über das Menü: Bestellungen -> Seifenregal -> (direkt) Küche. Der 3D-Schrank hier öffnet nichts mehr.
    sndWood(0, 0.45); haptic(6);
    this.ui.popup(this.order ? 'Seifen wählst du im Regal' : 'Erst eine Bestellung wählen');
    this.ui.hint(this.order ? 'Im Menü: Seifenregal öffnen und die Seifen antippen' : 'Im Menü: Bestellungen öffnen und eine auswählen');
  }

  /** Aus dem Seifenregal (Menü): Auswahl komplett -> Stücke je Sorte aus dem Bedarf der Bestellung nehmen, Küche ist bereit. */
  takeSoaps() {
    if (!this.needsSoaps) return false;
    this.take.clear();
    for (const [id, n] of barsNeeded(this.order)) this.take.set(id, Math.max(1, Math.min(TAKE_MAX, n)));
    this.stockShelf();
    return true;
  }

  /** Schrank antippen, obwohl die Seifen für diesen Auftrag schon geholt sind: sanfter Hinweis. */
  cabinetLocked() {
    sndWood(0, 0.45); haptic(6);
    this.ui.popup('Der Schrank bleibt zu');
    this.ui.hint('Erst nach diesem Auftrag wieder – arbeite mit den geholten Seifen');
  }

  takeTotal() { let n = 0; for (const v of this.take.values()) n += v; return n; }


  /** Geholte Stücke einer Sorte (für Anzeige und spätere Seifenkörbe). */
  takenBars(id) { return this.take.get(id) || 0; }

  /** Sorten, die im Regal stehen (in Auftrags-Reihenfolge, nur geholte). */
  shelfSorts() { return orderSorts(this.order).filter((x) => this.supply.has(x.id)); }

  /** Scheiben, die von einer Sorte im Regal noch übrig sind (angeschnittene Scheiben zählen als verbraucht). */
  slicesLeft(id) { const s = this.supply.get(id); return s && s.pieces > 0 ? (s.pieces - 1) * SLICES + s.cur : 0; }

  /** Regal zeigt je Sorte das vorderste Stück (kürzer, wenn angeschnitten) und dahinter die vollen Ersatzstücke. */
  updateShelfSupply(list = this.shelf.soaps) {
    list.forEach((x, i) => { const s = this.supply.get(x.id); this.shelf.setSpares(i, s ? Math.max(0, s.pieces - 1) : 0); this.shelf.setCount(i, s ? s.pieces : 0); });
  }

  /** Geholte Seifen stehen auf dem mittleren Wandbrett, bereit zum Antippen. */
  stockShelf() {
    this.state = 'stocking';
    this.stocked = true;
    for (const [id, n] of this.take) this.supply.set(id, { pieces: n, cur: SLICES });
    const list = this.shelfSorts();
    this.shelf.setSoaps(list, this.shelfFracs());
    this.updateShelfSupply(list);
    this.shelf.spare.visible = false;
    this.cutHomesReady = false;
    this.layoutKitchenShelf();
    sndWood();
    if (this.checkEnough()) this.toShelf();
  }

  /** Länge der Seifenstücke im Regal: so viele Scheiben, wie das vorderste Stück noch hat. */
  shelfFracs() { return this.shelfSorts().map((x) => (this.supply.get(x.id).pieces > 0 ? this.supply.get(x.id).cur : 0) / SLICES); }

  /**
   * Reicht es noch? Für jede Sorte: noch gebrauchte Scheiben (Rest der aktuellen Seife + alle späteren
   * Seifen) gegen die Scheiben im Regal. Sobald es rechnerisch nicht mehr reichen kann, ist der Auftrag
   * gescheitert – sofort (kein Weiterspielen ins Leere). Toleranz wie bei der Mischung: 4 %.
   */
  shortage() {
    const o = this.order;
    if (!o || !this.stocked) return null;
    const later = slicesNeeded(o, o.cur + 1);
    for (const x of orderSorts(o)) {
      const m = o.mix.find((q) => q.soap === x);
      const nowNeed = m ? Math.max(0, Math.ceil((m.pct - (this.pcts[x.id] || 0) - 4) / PCT_PER_SLICE)) : 0;
      const need = nowNeed + (later.get(x.id) || 0), have = this.slicesLeft(x.id);
      if (need > have) return { soap: x, need, have };
    }
    return null;
  }

  /** Prüft auf Mangel und zeigt ggf. den Bildschirm „Nicht genug Seife“. true = alles gut. */
  checkEnough() {
    const miss = this.shortage();
    if (!miss) return true;
    this.failOrder(miss);
    return false;
  }

  /** Auftrag gescheitert: freundlicher Bildschirm mit Erklärung, „Nochmal versuchen“ setzt den Auftrag zurück. */
  failOrder(miss) {
    const o = this.order;
    this.state = 'failed';
    this.knife.visible = false;
    this.ui.actions([]); this.ui.hint('');
    const total = slicesNeeded(o).get(miss.soap.id) || 0;
    const parts = o.items.map((it, k) => { const m = it.mix.find((q) => q.soap === miss.soap); return m ? `Seife ${k + 1}: ${m.pct} %` : null; }).filter(Boolean);
    const took = this.take.get(miss.soap.id) || 0;
    sndThump(0.4); haptic(30);
    this.ui.showFail({
      title: 'Nicht genug Seife',
      soap: miss.soap,
      lines: [
        parts.length > 1 ? `${miss.soap.name} für den ganzen Auftrag: ${parts.join(' + ')} = ${total * PCT_PER_SLICE} %` : `${miss.soap.name} gebraucht – ${parts[0]}`,
        `Das sind ${total} Scheiben – genommen: ${took} ${took === 1 ? 'Stück' : 'Stücke'} (${took * SLICES} Scheiben)` + (miss.have > 0 ? `, übrig ${miss.have}` : ''),
      ],
      rule: `1 Stück = ${SLICES} Scheiben = 100 % einer Seife. Plane alle Seifen des Auftrags, bevor du den Schrank schließt.`,
      onRetry: () => this.retryOrder(),
      onOther: () => this.abandonOrder(),
    });
  }

  /** Nochmal versuchen: gleicher Auftrag, Schrank wieder offen, alles auf Anfang. */
  retryOrder() {
    this.block.mesh.visible = false; this.block.slice = -1;
    this.resetOrderProgress();
    this.ui.setOrder(this.order); this.refreshMix();
    this.toShelf();
    this.onRoomDone && this.onRoomDone();   // Seifen neu im Regal wählen
  }

  /** Anderen Auftrag wählen: dieser Zettel bleibt am Brett (nicht mehr „in Arbeit“). */
  abandonOrder() {
    this.block.mesh.visible = false; this.block.slice = -1;
    this.resetOrderProgress();
    if (this.activeNote >= 0) this.notes.setActive(this.activeNote, false);
    this.activeNote = -1;
    this.toChoose();
    this.onRoomDone && this.onRoomDone();
  }

  // ---------- Zustandswechsel ----------
  toShelf() {
    if (!this.inStation) {
      this.bowl.visible = true; this.bowlShadow.visible = true;
      this.bowl.scale.set(1, 1, 1); this.bowl.position.y = 0; this.bowlShadow.scale.set(1, 1, 1);
    }
    this.state = 'shelf';
    this.ui.setCut(null);
    this.knife.visible = false;
    this.refreshMix();
    const missing = this.missingSoaps();
    const multi = this.order.items.length > 1 ? `Seife ${this.order.cur + 1} von ${this.order.items.length} · ` : '';
    if (!this.stocked) this.ui.hint('Die Seifen holst du im Regal – über den Laden');
    else if (missing.length) this.ui.hint(multi + 'Seife im Regal tippen');
    else this.ui.hint(multi + (this.order.additive && !this.additives.includes(this.order.additive) ? `Fast fertig – noch ${this.order.additive.name} hinzufügen` : 'Die Mischung stimmt – jetzt schmelzen'));
    this.layoutKitchenShelf();
    const acts = [];
    if (!this.stocked) acts.push({ label: '🏠 Zum Laden', onClick: () => this.onRoomDone && this.onRoomDone() });
    if (this.stocked) acts.push({ label: '✨ Zusätze', onClick: () => this.openAdditives() });
    if (this.loose.used > 0) acts.push({ label: '🔥 Schmelzen', alt: true, onClick: () => this.toOven() });
    this.ui.actions(acts);
  }

  /** Nächste fehlende Sorte, die noch Stücke hat (hüpfende Seife im Regal). */
  nextShelfSlot() {
    const miss = this.missingSoaps();
    if (!miss.length) return -1;
    return this.shelf.soaps.findIndex((s) => s && s.id === miss[0].id && this.slicesLeft(s.id) > 0);
  }

  /** Tipp auf die Schale (großzügig, für Finger). */
  hitBowl() {
    _ray.setFromCamera(this.tapNdc, this.camera);
    if (this.bowl && _ray.intersectObject(this.bowl, true).length) return true;
    if (!this.bowl) return false;
    _t.copy(this.bowl.position).project(this.camera);
    return Math.hypot(_t.x - this.tapNdc.x, (_t.y - this.tapNdc.y) * 0.7) < 0.28;
  }

  /** Seife fliegt vom Wandbrett über die Schale, dann geht das Schneiden los. */
  pickSoap(slot) {
    if (this.state !== 'shelf') return;
    const soap = this.shelf.soaps[slot];
    if (this.slicesLeft(soap.id) <= 0) {
      this.ui.hint(`${soap.name} ist aufgebraucht`);
      sndBuzz(); haptic([12, 40, 16]);
      return;
    }
    this.state = 'flying';
    this.ui.actions([]);
    this.ui.hint('');
    haptic(8);
    sndWhoosh(0.7);
    this.shelf.launch(slot, () => this.startCutting(soap));
  }

  startCutting(soap) {
    this.state = 'cutting';
    const m = this.order.mix.find((x) => x.soap === soap);
    const have = Math.round(this.pcts[soap.id] || 0);
    this.ui.hint(m ? `${m.pct / PCT_PER_SLICE - Math.round(have / PCT_PER_SLICE)} Scheiben ${soap.name} · nach unten wischen` : 'Nach unten wischen');   // kurz: eine Zeile, mehr Platz für die Nahaufnahme
    this.rig.reset();
    this.block.load(soap, this.supply.get(soap.id).cur);   // das vorderste (evtl. angeschnittene) Stück
    this.ui.actions([{ label: '✋ Fertig mit dieser Seife', onClick: () => this.stopCutting() }]);
    this.loose.mesh.visible = true;
    this.loose.blockHalfX = this.block.halfX; this.loose.blockHalfZ = this.block.halfZ;
    this.loose.blockTop = this.block.topY;
    this.knife.visible = true;
    this.knifeY = this.block.topY + 0.6;
    this.knifeZ = this.block.cutZ;
    this.knifeX = KNIFE_X; this.knifeTilt = 0;
    this.cutHeld = this.input.down ? 'stale' : false;   // Finger vom Antippen im Regal schneidet nicht
    this.sliceProgress = 0; this.cutRaw = -1; this.returning = false; this.slicesCut = 0;
    this.loose.blockTop = -1; // Würfel fallen vorne weg, keine Kollision mit der Blockoberseite nötig
    haptic(8);
    sndThump(0.35);
  }

  /**
   * Schneiden beenden (Knopf oder Stück ist alle). Verbrauchte Scheiben gehen vom Vorrat ab;
   * eine angefangene Scheibe zählt als verbraucht (der Rest davon ist Verschnitt). Der Rest des
   * Stücks bleibt im Vorrat (im Regal sichtbar kürzer) für diese und spätere Bestellungen.
   */
  /** Andere Seife angetippt: die aktuelle fliegt zurück ins Regal, die neue über die Schale. */
  switchSoap(slot) {
    if (this.state !== 'cutting') return;
    const soap = this.shelf.soaps[slot];
    if (soap && this.block.soap && soap.id === this.block.soap.id) return;
    this.stopCutting(slot);
  }

  stopCutting(next = -1) {
    if (this.state !== 'cutting') return;
    const soap = this.block.soap;
    const used = this.slicesCut + (this.block.colRows.some((r) => r > 0) ? 1 : 0);   // angeschnitten (auch nur an der Spitze) = verbraucht
    // verbrauchte Scheiben gehen vom vordersten Stück ab; ist es alle, rückt das nächste volle Stück nach
    const sup = this.supply.get(soap.id);
    sup.cur -= used;
    const usedUp = sup.cur <= 0;
    if (usedUp) { sup.pieces--; sup.cur = sup.pieces > 0 ? SLICES : 0; }
    this.block.mesh.visible = false;
    this.block.slice = -1;
    this.loose.blockTop = -1;
    this.knife.visible = false;
    this.ui.actions([]);
    this.refreshMix();
    const p = Math.round(this.pcts[soap.id] || 0);
    if (used) { this.confetti.burst(0, BLOCK_BASE_Y + 0.2, 0.3, 80); this.ui.popup(`${soap.emoji} ${p} %`); fx.shake(0.03, 0.16); if (this.bowl) fx.punch(this.bowl, 0.06, 0.22); }
    sndThump(0.5); haptic(20);
    // festen Platz behalten: nur Fraktion/Zähler dieser Sorte, die anderen rühren sich nicht
    const home = this.shelf.soaps.findIndex((s) => s && s.id === soap.id);
    if (home >= 0) {
      const left = this.supply.get(soap.id);
      this.shelf.frac[home] = left && left.pieces > 0 ? Math.max(0.08, left.cur / SLICES) : 0;
      this.shelf.setCount(home, left ? left.pieces : 0);
      this.shelf.setSpares(home, left ? Math.max(0, left.pieces - 1) : 0);
    }
    // das Stück fliegt auf genau denselben Platz zurück (ist es alle, bleibt das Fach leer)
    if (home >= 0 && !usedUp) {
      this.layoutKitchenShelf(false, home);
      const ang = this.rig.piecePose(this.shelf.frac[home], _t);
      this.shelf.flyBack(home, _t, ang);
    } else {
      this.layoutKitchenShelf(false, -1);
    }
    if (!this.checkEnough()) return;
    if (next >= 0) { this.toShelf(); this.pickSoap(next); return; }
    this.state = 'between';
    setTimeout(() => this.toShelf(), 600);
  }

  // ---------- Zusätze ----------
  openAdditives() {
    if (this.state !== 'shelf') return;
    this.state = 'addSheet';
    const need = this.order && this.order.additive;
    const items = ADDITIVES.slice().sort((a, b) => ADD_CATS.indexOf(a.cat) - ADD_CATS.indexOf(b.cat)).map((a) => ({
      id: a.id, name: a.name, cat: a.cat, thumb: additiveThumb(a), unlocked: a.unlocked, cost: a.cost, bonus: a.bonus,
      sub: (this.additives.includes(a) ? '✔ enthalten' : `+${a.bonus} 🪙`) + (need === a ? ' · gewünscht' : ''),
      disabled: !this.additives.includes(a) && this.additives.length >= MAX_ADDITIVES ? `Höchstens ${MAX_ADDITIVES} Zusätze` : null,
      add: a,
    }));
    this.ui.openSheet(items, {
      title: 'Zusätze', cats: ADD_CATS, startCat: need ? need.cat : null, coins: () => this.coins,
      onBuy: (x) => this.buy(x.cost, 'add:' + x.id, () => { x.add.unlocked = true; }),
      onSelect: (x) => { this.state = 'shelf'; this.toggleAdditive(x.add); },
      onClose: () => { this.state = 'shelf'; this.toShelf(); },
    });
  }

  toggleAdditive(a) {
    const i = this.additives.indexOf(a);
    if (i >= 0) { this.additives.splice(i, 1); this.ui.popup(`${a.name} entfernt`); }
    else {
      this.additives.push(a);
      this.confetti.burst(0, 0.7, 0.2, 40);
      this.ui.popup(`+ ${a.emoji} ${a.name}`);
      sndGlass(); haptic(12);
    }
    this.toShelf();
  }

  toOven() {
    // gewünschter Zusatz fehlt noch? Einmal freundlich daran erinnern (Auswahl geht auf)
    const need = this.order && this.order.additive;
    if (need && !this.additives.includes(need) && !this.warnedAdd && this.state === 'shelf') {
      this.warnedAdd = true;
      this.ui.hint(`${this.order.customer} wünscht sich ${need.name} – oder direkt schmelzen`);
      this.openAdditives();
      return;
    }
    this.refreshMix();
    this.quality = this.rateMix();
    this.state = 'oven';
    this.ovenT = 0;
    this.ui.actions([]);
    this.ui.hint('');   // beim Schmelzen kein Fenster: nur Topf und Szene
    // Marmor aus den Anteilen der Würfel in der Schale
    const parts = [];
    const counts = this.loose.typeCounts;
    for (const s of SOAP_BY_ID) if (counts[s.id] > 0) {
      parts.push({ rgb: s.base, w: counts[s.id] });
    }
    let luxPart = null;
    for (const s of LUXURY_SOAPS) if ((counts[s.id] || 0) > 0) {
      parts.push({ rgb: s.base, w: counts[s.id] });
      luxPart = s;
    }
    // Farben abwechselnd mischen, damit Adern verschiedener Sorten nebeneinander liegen
    parts.sort((a, b) => (a.rgb[0] + a.rgb[2]) - (b.rgb[0] + b.rgb[2]));
    // Zusätze: Tönung + Sprenkel in die Textur, Glanz ins Material
    const fx = { tint: [], specks: [] };
    let sheen = 0;
    for (const a of this.additives) {
      if (a.fx.tint) fx.tint.push(a.fx.tint);
      if (a.fx.specks) fx.specks.push(a.fx.specks);
      sheen += a.fx.sheen || 0;
    }
    if (luxPart) {
      sheen += 0.12;
      fx.specks.push({ colors: ['#fff8e0', '#ffe27a', '#ffffff'], n: 70, r: [0.7, 1.6] });
    }
    if (this.barMat.map && !this.keptMaps.has(this.barMat.map)) this.barMat.map.dispose();   // fertige, wartende Seifen behalten ihre Textur
    this.barMat.map = makeMarbleTexture(parts, 256, fx);
    this.barMat.roughness = Math.max(0.10, 0.35 - sheen);
    this.barMat.metalness = luxPart ? luxMetal(luxPart) * 0.55 : 0;
    this.barMat.needsUpdate = true;
    this.barTopMat.map = this.barMat.map; this.barTopMat.roughness = this.barMat.roughness; this.barTopMat.metalness = this.barMat.metalness; this.barTopMat.needsUpdate = true;
    this.shape = null;   // Form wird erst beim Ausformen gewählt
    this.fill = Math.max(0.08, this.loose.fillHeight());
    this.liquid.visible = true;
    this.liquid.scale.set(BOWL.floorR, 0.001, BOWL.floorR);
  }

  toReveal() {
    this.state = 'reveal';
    this.ovenLight.intensity = 0;
    this.bg.copy(this.bgBase);
    sndCeramic();
    this.ui.hint('Geschmolzen – wähle die Seifenform');
    this.ui.actions([{ label: '✨ Aus der Form nehmen', onClick: () => this.openShapes() }]);
  }

  /** Gussform wählen (gesperrte Formen mit Schloss, wie bei den Päckchen); die gewünschte ist markiert. */
  openShapes() {
    if (this.state !== 'reveal') return;
    const want = this.order && this.order.shape;
    this.state = 'shapeSheet';
    const items = SOAP_SHAPES.map((s) => ({ id: s.id, name: s.name, cat: 'Seifenformen', thumb: shapeIconURL(s.id), unlocked: s.unlocked, cost: s.cost, bonus: s.bonus,
      sub: s === want ? '✔ gewünscht' : (s.bonus ? `+${s.bonus} 🪙` : 'Standard'), shape: s }))
      // SS-37: im Tutorial nur freie Formen zeigen – kein Fehltipp auf gesperrte („Oval“)
      .filter((x) => !(typeof window !== 'undefined' && window.__tutorial && window.__tutorial.active) || x.unlocked);
    this.ui.openSheet(items, {
      title: 'Seifenform wählen', cats: ['Seifenformen'], startCat: 'Seifenformen', coins: () => this.coins,
      onBuy: (x) => this.buy(x.cost, 'shape:' + x.id, () => { x.shape.unlocked = true; }),
      onSelect: (x) => { this.state = 'reveal'; this.unmold(x.shape); },
      onClose: () => { if (this.state === 'shapeSheet') this.state = 'reveal'; },
    });
    // gewünschte Form gleich sichtbar machen
    const k = SOAP_SHAPES.indexOf(want);
    if (k > 1) requestAnimationFrame(() => { const c = document.querySelectorAll('#pkg-list .pkg-card')[k]; if (c) c.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  }

  unmold(shape = (this.order && this.order.shape) || DEFAULT_SHAPE) {
    if (this.state !== 'reveal') return;
    this.shape = shape;
    this.bar.geometry = shapeGeometry(shape.id);
    this.barTopMat.bumpMap = shapeEmboss(shape.id); this.barTopMat.needsUpdate = true;
    this.quality = this.rateMix();
    this.loose.clear();
    this.liquid.visible = false;
    this.bar.visible = true;
    this.barT = 0;
    this.confetti.burst(0, 0.8, 0.4, 140);
    sndThump(); haptic(25);
    const q = this.quality || this.rateMix();
    this.price = q.price;
    this.ui.popup(q.grade === 'Perfekt' ? 'Perfekt!' : `${q.grade}!`);
    if (q.grade === 'Perfekt') { sndPerfect(); fx.sparkle(document.getElementById('order'), 20); }
    else sndPop(1.1);
    this.buildBarBits();
    // SS-18: keine Bewertung vor dem Verschicken – die (einzige) Bewertung kommt nach dem Wegwischen
    this.ui.hint('Dreh sie mit dem Finger');
    this.showcase.start(this.bar);
    {
      const o = this.order, more = o && o.cur < o.items.length - 1;
      this.ui.actions([more ? { label: `✔ Weiter mit Seife ${o.cur + 2} von ${o.items.length}`, alt: true, onClick: () => this.nextSoap() }
        : { label: o && o.items.length > 1 ? `✔ Fertig – alle ${o.items.length} ab zur Verpackung` : `✔ Fertig – ab zur Verpackung (${this.price} 🪙)`, alt: true, onClick: () => this.parkSoap() }]);
    }
    this.bar.scale.set(0.6, 0.6, 0.6); this.bar.rotation.set(0, 0, 0);
    // Schale verschwindet für die Präsentation (die Seife steht frei im Licht)
    this.play(0.25, (e) => {
      const k = Math.max(0.001, 1 - e);
      this.bowl.scale.set(k, k, k); this.bowl.position.y = -0.25 * e; this.bowlShadow.scale.set(k, k, k);
    }, () => { this.bowl.visible = false; this.bowlShadow.visible = false; });
    this.state = 'unmolded';
  }

  /** Kleine Animations-Hilfe: step(e, t) pro Frame mit e = geglättetes t, danach done(). */
  play(dur, step, done, ease = easeInOut) {
    this.anims.push({ t: 0, dur, step, done, ease });
  }

  runAnims(dt) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t = Math.min(1, a.t + dt / a.dur);
      a.step(a.ease(a.t), a.t);
      if (a.t >= 1) {
        this.anims[i] = this.anims[this.anims.length - 1]; this.anims.pop();
        if (a.done) a.done();
      }
    }
  }

  /**
   * Bewertung der Mischung (SS-27): Toleranz je Stufe, Genauigkeit 0..100, Note, 0–5 Sterne
   * und Preis-Faktor. Zusatz/Form bleiben Abzüge an Sternen und Lohn. Siehe STATUS.md.
   */
  rateMix() {
    const o = this.order, rows = [];
    const ev = mixAccuracy({ mix: o.mix, pcts: this.pcts, fill: this.fillPct || 0 }, mixTolerance(progressInfo().level));
    const { accuracy, grade, perfect, soft, tight } = ev;
    for (const m of o.mix) {
      const a = this.pcts[m.soap.id] || 0, d = Math.abs(a - m.pct);
      rows.push({ label: `${m.soap.emoji} ${m.soap.name}`, value: `${Math.round(a)} % / ${m.pct} %`, cls: d <= tight ? 'good' : d > soft ? 'bad' : '' });
    }
    const fill = Math.round(this.fillPct || 0);
    rows.push({ label: '🫙 Füllung', value: `${fill} % voll`, cls: Math.abs(fill - 100) <= tight ? 'good' : Math.abs(fill - 100) > soft ? 'bad' : '' });
    let st = starsFromAccuracy(accuracy);
    const addOk = !o.additive || this.additives.includes(o.additive);
    const shapeOk = !o.shape || !this.shape || this.shape === o.shape;
    if (o.additive) {
      rows.push({ label: `${o.additive.emoji} ${o.additive.name}`, value: addOk ? '✔ wie gewünscht' : 'fehlt · −1 Stern', cls: addOk ? 'good' : 'bad' });
      if (!addOk) st -= 1;
    }
    if (o.shape && this.shape) {
      rows.push({ label: '◇ Form', value: shapeOk ? `✔ ${o.shape.name}` : `${this.shape.name} statt ${o.shape.name} · −1 Stern`, cls: shapeOk ? 'good' : 'bad' });
      if (!shapeOk) st -= 1;
    }
    st = Math.max(0, Math.min(5, st));
    let price = Math.round(o.reward * priceFactor(st));
    let extra = 0;
    for (const a of this.additives) extra += a.bonus;
    if (extra) rows.push({ label: '✨ Zusätze', value: `+${extra} 🪙`, cls: 'good' });
    price += extra;
    rows.push({ label: 'Preis', value: `${price} 🪙` });
    return { accuracy, stars: st, grade, perfect, price, rows, fill, addOk, shapeOk, soft, tight };
  }

  /** Perlen / Goldflocken auf der fertigen Seife verteilen (einmal beim Ausformen). */
  buildBarBits() {
    const pearls = this.additives.find((a) => a.fx.pearls), flakes = this.additives.find((a) => a.fx.flakes);
    const put = (mesh, n, make) => {
      mesh.count = 0;
      for (let i = 0; i < n; i++) { make(i, _m4); mesh.setMatrixAt(mesh.count++, _m4); }
      mesh.instanceMatrix.needsUpdate = true;
    };
    // Seife: 1.0 x 0.36 x 0.66, Rundung 0.1 -> Teile nur auf den flachen Bereichen von Oberseite und Vorderseite
    // je nach Seifenform: oben nur innerhalb des Umrisses (mit Abstand zur Rundung), vorne nur beim Riegel
    const sid = (this.shape || DEFAULT_SHAPE).id;
    const spot = (i, onTop, out, nrm) => {
      if (onTop || sid !== 'klassisch') {
        let x = 0, z = 0;
        for (let k = 0; k < 40; k++) { x = (Math.random() - 0.5) * 0.9; z = (Math.random() - 0.5) * 0.64; if (insideShape(sid, x, z, 0.1)) break; }
        out.set(x, shapeTopY(sid, x, z), z); nrm.set(0, 1, 0);
      } else { out.set((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.12, 0.32); nrm.set(0, 0, 1); }
    };
    put(this.pearlMesh, pearls ? pearls.fx.pearls.n : 0, (i, m) => {
      const r = 0.026 + Math.random() * 0.012;
      spot(i, Math.random() < 0.72, _a, _b);
      _a.addScaledVector(_b, -r * 0.35);           // halb eingebettet
      m.compose(_a, _qq.identity(), _t.set(r, r, r));
    });
    put(this.flakeMesh, flakes ? flakes.fx.flakes.n : 0, (i, m) => {
      const r = 0.018 + Math.random() * 0.022;
      spot(i, Math.random() < 0.75, _a, _b);
      _qq.setFromUnitVectors(_up, _b);
      _qq.multiply(_qq2.setFromAxisAngle(_up, Math.random() * 6.283));
      _qq.multiply(_qq2.setFromAxisAngle(_side, (Math.random() - 0.5) * 0.5));
      m.compose(_a, _qq, _t.set(r, 0.003, r * (0.5 + Math.random() * 0.5)));
    });
  }

  /**
   * "Verkaufen" -> SS-15 Geschenktheke in Schritten (wie der alte Ablauf):
   *  1 Schachtel aussuchen (steht leer und offen, die Seife liegt daneben)  2 Seife antippen -> liegt flach drin
   *  3 Deckel drauf (Schachtel antippen oder Knopf)  4 Schleife/Sticker (freiwillig) und zur Seite wegwischen.
   */
  /**
   * SS-15/t95u Räume: kein Schritt springt selbst in den nächsten Raum.
   * Küche fertig (ausgeformt) -> Seife wartet (Zustand 'waiting'), zurück ins Hauptmenü.
   * Die Kachel "Verpacken" öffnet dann die Geschenktheke (enterStation).
   */
  /**
   * t96u: Fertige Seife "einfrieren" (eigenes Mesh + Materialien), hängt am Auftrag (o.finished).
   * So kann die Küche gleich mit der nächsten Seife desselben Auftrags weitermachen.
   */
  finishSoap(opts = {}) {
    const o = this.order, q = this.quality || this.rateMix();
    const m0 = this.barTopMat.clone(), m1 = this.barMat.clone();
    const mesh = this.bar.clone(false);
    mesh.material = [m0, m1];
    for (const c of [this.pearlMesh, this.flakeMesh]) if (c && c.count > 0) mesh.add(c.clone());
    const ry = ((this.bar.rotation.y % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    mesh.rotation.copy(this.bar.rotation);
    mesh.position.copy(this.bar.position);
    mesh.scale.copy(this.bar.scale);
    mesh.visible = true;
    this.scene.add(mesh);
    if (this.barMat.map) this.keptMaps.add(this.barMat.map);
    // Bewertung je Seife: Genauigkeit (mit Stufen-Toleranz) -> 0–5 Sterne, fehlender Wunsch-Zusatz / falsche Form je −1
    const addOk = q.addOk != null ? q.addOk : (!o.additive || this.additives.includes(o.additive));
    const shapeOk = q.shapeOk != null ? q.shapeOk : (!o.shape || !this.shape || this.shape === o.shape);
    const st = Math.max(0, Math.min(5, q.stars != null ? q.stars : starsFromAccuracy(q.accuracy) - (addOk ? 0 : 1) - (shapeOk ? 0 : 1)));
    (o.finished || (o.finished = [])).push({ mesh, price: this.price || 0, stars: st, acc: q.accuracy, grade: q.grade, perfect: q.perfect, additive: o.additive, addOk, shape: o.shape, shapeOk, map: this.barMat.map, inBox: false });
    this.showcase.stop();
    if (!opts.silent) this.layoutFinished(true);
    else this.layoutFinished(false);
    this.ui.showQuality(null);
    this.ui.setMixSummary(q);
    this.bar.visible = false;
    this.additives = []; this.quality = null; this.price = 0;
    this.bowl.visible = true; this.bowlShadow.visible = true;
    this.bowl.scale.set(1, 1, 1); this.bowl.position.y = 0; this.bowl.rotation.set(0, 0, 0); this.bowlShadow.scale.set(1, 1, 1);
  }

  /** Nur für Tests/Probes: n fertige Seifen (verschiedene Farben) an den laufenden Auftrag hängen, Küche wartet. */
  debugFill(n) {
    if (!isDebug()) return false;
    if (this.state === 'choose') this.acceptOrder(this.notes.orders.findIndex(Boolean));
    if (!this.order) return false;
    this.knife.visible = false;
    if (this.block) { this.block.mesh.visible = false; this.block.slice = -1; }
    const sorts = SOAP_BY_ID.filter(Boolean);
    for (let k = 0; k < n; k++) {
      if (this.barMat.map && !this.keptMaps.has(this.barMat.map)) this.barMat.map.dispose();
      this.barMat.map = makeMarbleTexture([{ rgb: sorts[k % sorts.length].base, w: 2 }, { rgb: sorts[(k + 3) % sorts.length].base, w: 1 }], 128, { tint: [], specks: [] });
      this.barTopMat.map = this.barMat.map; this.barMat.needsUpdate = this.barTopMat.needsUpdate = true;
      this.quality = { accuracy: 80 + k * 4 }; this.price = 20 + k;
      this.finishSoap({ silent: true });
    }
    this.layoutFinished(false);
    this.toWaiting();
    return true;
  }

  /** Fertige Seifen eines Auftrags wegräumen (nach dem Verschicken oder wenn der Auftrag abgebrochen wird). */
  dropFinished(o = this.order) {
    if (!o || !o.finished) return;
    for (const f of o.finished) {
      this.scene.remove(f.mesh);
      for (const m of f.mesh.material) m.dispose();
      if (f.map) { this.keptMaps.delete(f.map); if (f.map !== this.barMat.map) f.map.dispose(); }
    }
    o.finished = [];
  }

  /** Küche: Seife k von n fertig -> gleich weiter mit der nächsten Seife desselben Auftrags (kein Raumwechsel). */
  nextSoap() {
    if (this.state !== 'unmolded') return;
    this.finishSoap();
    const o = this.order;
    sndCardboard(0.6); haptic(10);
    this.ui.popup(`Seife ${o.cur + 1} von ${o.items.length} fertig`);
    setItem(o, o.cur + 1);
    this.cutIds.clear();
    this.ui.setOrder(o); this.refreshMix();
    this.toShelf();
    this.checkEnough();
  }

  /**
   * SS-15/t95u Räume: kein Schritt springt selbst in den nächsten Raum.
   * Letzte Seife des Auftrags fertig -> alle warten (Zustand 'waiting'), zurück ins Hauptmenü.
   * Die Kachel "Verpacken" öffnet dann die Geschenktheke (enterStation).
   */
  parkSoap() {
    if (this.state !== 'unmolded') return;
    this.finishSoap();
    this.toWaiting();
    sndCardboard(0.6); haptic(10);
    // SS-37: kein Umweg übers Menü – kurz durchatmen, dann direkt an die Geschenktheke
    clearTimeout(this._toPackT);
    this._toPackT = setTimeout(() => { if (this.state === 'waiting') { if (this.onKitchenDone) this.onKitchenDone(); else if (this.onRoomDone) this.onRoomDone(); } }, 450);
  }

  /** Küche gesperrt, solange der fertige Auftrag auf die Verpackung wartet. */
  toWaiting() {
    this.state = 'waiting';
    const n = this.packCount;
    this.ui.hint(n > 1 ? `Deine ${n} Seifen warten auf die Theke` : 'Deine Seife wartet auf die Theke');
    this.ui.actions([{ label: '🏠 Zum Laden', onClick: () => this.onRoomDone && this.onRoomDone() }]);
  }

  /** Wartet gerade ein fertiger Auftrag auf die Verpackung (oder ist die Geschenktheke offen)? */
  get packReady() { return this.state === 'waiting' || this.inStation; }
  /** Anzahl wartender Seifen (für das Abzeichen an "Verpacken"). */
  get packCount() { return this.packReady && this.order && this.order.finished ? this.order.finished.length : 0; }

  /** Kachel "Küche": aus der Geschenktheke heraus -> Station abbauen, Seifen warten weiter. */
  enterKitchen() {
    if (this.inStation) this.leaveStation();
    if (this.stocked) this.layoutKitchenShelf();
  }

  /** Geschenktheke verlassen (über das Menü): Verpackung/Deko zurück, die Seifen warten weiter. */
  leaveStation() {
    if (!this.inStation) return;
    this.anims.length = 0; this.stBusy = false;
    this.deco.reset(); this.ui.setDeco(0);
    this.packages.reset(); this.pkgSlot = -1;
    this.packages.setBlob(SHADOW_SOAP, 0, 0, 0, 0, 0);
    for (const f of this.stSoaps) { f.inBox = false; this.glowSoap(f, false); }
    this.packHomesReady = false;
    this.layoutFinished(false);
    this.bowl.visible = true; this.bowlShadow.visible = true;
    this.bowl.scale.set(1, 1, 1); this.bowl.position.y = 0; this.bowlShadow.scale.set(1, 1, 1);
    document.body.classList.remove('table-mode', 'sample-cut');
    this.endSampleCut(false);
    this.packSample = null; if (this.luxPack) this.luxPack.clear();
    this.inStation = false; this.lidK = 0; this.stStep = null;
    this.shelf.setStation(false); this.ui.station(null);
    this.toWaiting();
  }

  /** Maße einer zentrierten Reihe aus n Plätzen (SS-32: bis zu 4 passen auf allen Breiten). */
  shelfMetrics(n) {
    const N = Math.max(1, n | 0);
    const sc = N >= 5 ? 0.5 : N >= 4 ? 0.56 : N === 3 ? 0.6 : 0.66;
    const len = 1.0 * sc, faceH = 0.66 * sc, pitch = len + (N >= 4 ? 0.12 : 0.16);
    return { N, sc, len, faceH, pitch };
  }

  /** Fertige Seifen stehen aufrecht auf dem mittleren Wandbrett (Küche und Geschenktheke gleich). */
  soapShelf(j, n, out, q, z = SHELF_Z + 0.05) {
    const L = this.shelfMetrics(n);
    out.set(SHELF_VIEW_X + (j - (L.N - 1) / 2) * L.pitch, MIDDLE_SHELF.y + L.faceH / 2 + 0.014, z);
    out.w = L.sc;
    if (q) q.setFromAxisAngle(_side, -Math.PI / 2);
    return out;
  }

  /** Rezept-Seifen: feste Plätze, einmal beim Einräumen, zentriert nach der Anzahl Sorten. */
  assignCutHomes() {
    const list = (this.shelf && this.shelf.soaps) || [];
    const n = Math.max(1, list.filter(Boolean).length);
    this.cutShelfN = n;
    this.cutHomesReady = true;
    const BH = BLOCK.ny * CUBE;
    const scS = n >= 5 ? 0.44 : n >= 4 ? 0.48 : 0.52;
    for (let i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      this.soapShelf(i, n, _a, null);
      _a.y = MIDDLE_SHELF.y + (BH * scS) / 2 + 0.014;
      this.shelf.setHome(i, _a, scS);
    }
  }

  /** Fertige Seifen an der Theke: feste, zentrierte Plätze, einmal beim Betreten. */
  assignPackHomes() {
    const all = (this.order && this.order.finished) || [];
    const n = Math.max(1, all.length);
    this.packHomesReady = true;
    all.forEach((f, j) => {
      if (!f || !f.mesh) return;
      const h = this.soapShelf(j, n, f.homePack = f.homePack || new THREE.Vector3(), _qq);
      f.toQ = _qq.clone(); f.toS = h.w;
      f.home = f.homePack;
    });
  }

  /**
   * Fertige Seife in der Küche: eigene vordere Reihe (fester Platz je Auftrags-Seife),
   * damit die Rezept-Seifen hinter ihnen nicht verrücken.
   */
  assignKitchenFinishedHome(f, j) {
    const n = Math.max(1, (this.order && this.order.items && this.order.items.length) || 1);
    const h = this.soapShelf(j, n, f.homeKitchen = f.homeKitchen || new THREE.Vector3(), _qq, SHELF_Z + 0.20);
    f.toQ = _qq.clone(); f.toS = h.w;
    f.home = f.homeKitchen;
  }

  /**
   * Mittleres Wandbrett: Rezept-Seifen auf festen Plätzen (Fach bleibt leer, solange geschnitten wird)
   * und fertige Seifen daneben/davor, ohne die Reihe neu zu zentrieren.
   * skipSupply: dieses Stück fliegt gerade zurück und bleibt unsichtbar, bis es landet.
   */
  layoutKitchenShelf(animate = false, skipSupply = -1) {
    const o = this.order;
    const allFin = (o && o.finished) || [];
    const done = allFin.filter((f) => f && f.mesh && !f.inBox);
    const list = (this.shelf && this.shelf.soaps) || [];
    const fly = this.shelf ? this.shelf.fly : -1;
    const back = this.shelf ? this.shelf.back : -1;
    const cuttingId = (this.state === 'cutting' || this.state === 'flying') ? (this.block && this.block.soap && this.block.soap.id) : null;
    if (this.shelf && this.shelf.rack && this.shelf.rack.deco) this.shelf.rack.deco.visible = false;

    if (this.shelf && this.stocked && !this.inStation) {
      if (!this.cutHomesReady) this.assignCutHomes();
      for (let i = 0; i < 4; i++) {
        const s = list[i];
        const show = s && this.slicesLeft(s.id) > 0
          && i !== skipSupply && i !== fly && i !== back
          && !(cuttingId && s.id === cuttingId);
        if (show) this.shelf.showHome(i);
        else if (i !== fly && i !== back && i !== skipSupply) this.shelf.hide(i);
      }
    }

    if (this.inStation) {
      if (!this.packHomesReady) this.assignPackHomes();
      done.forEach((f) => {
        if (f.homePack) f.home = f.homePack;
        f.mesh.visible = true;
        if (!animate && f.home) {
          f.mesh.position.copy(f.home);
          if (f.toQ) f.mesh.quaternion.copy(f.toQ);
          if (f.toS) f.mesh.scale.setScalar(f.toS);
        }
      });
    } else {
      allFin.forEach((f, j) => {
        if (!f || !f.mesh || f.inBox) return;
        if (!f.homeKitchen) this.assignKitchenFinishedHome(f, j);
        f.home = f.homeKitchen;
        f.mesh.visible = true;
        if (!animate) {
          f.mesh.position.copy(f.home);
          if (f.toQ) f.mesh.quaternion.copy(f.toQ);
          if (f.toS) f.mesh.scale.setScalar(f.toS);
        }
      });
    }

    if (!animate) return;
    const last = done[done.length - 1];
    if (!last || !last.mesh || last.inBox) return;
    const fromP = last.mesh.position.clone(), fromQ = last.mesh.quaternion.clone(), fromS = last.mesh.scale.x;
    this.play(0.7, (e, t) => {
      last.mesh.position.lerpVectors(fromP, last.home, e);
      last.mesh.position.y += Math.sin(t * Math.PI) * 0.4;
      last.mesh.quaternion.slerpQuaternions(fromQ, last.toQ, e);
      last.mesh.scale.setScalar(fromS + (last.toS - fromS) * e);
    }, () => {
      last.mesh.position.copy(last.home);
      last.mesh.quaternion.copy(last.toQ);
      last.mesh.scale.setScalar(last.toS);
    }, easeOut);
  }

  /** Alle noch nicht verpackten fertigen Seifen (neu) auf das Wandbrett stellen. */
  layoutFinished(animate = false) { this.layoutKitchenShelf(animate); }

  glowSoap(f, on) {
    if (!f || !f.mesh) return;
    f.sel = !!on;
    const mats = [];
    f.mesh.traverse((obj) => { if (obj.material) mats.push(...[].concat(obj.material)); });
    for (const m of mats) {
      if (!m || !m.emissive) continue;
      m.emissive.setHex(on ? 0xffe28a : 0x000000);
      m.emissiveIntensity = on ? 0.45 : 0;
    }
    if (!f.inBox && f.home) {
      f.mesh.position.copy(f.home);
      if (on) f.mesh.position.y += 0.08;
      f.mesh.scale.setScalar((f.toS || f.home.w || 0.66) * (on ? 1.07 : 1));
    }
  }

  selectStationSoap(i) {
    if (i == null || i < 0) return;
    this.stPick = i;
    (this.stSoaps || []).forEach((f, j) => this.glowSoap(f, j === i && !f.inBox));
    haptic(8);
  }

  /** Kachel "Verpacken": Geschenktheke aufbauen; die fertigen Seifen bleiben aufrecht im Wandregal. */
  enterStation() {
    if (this.inStation) return true;
    if (this.state !== 'waiting' || !this.order || !this.order.finished || !this.order.finished.length) return false;
    this.state = 'packing';
    document.body.classList.add('table-mode');
    this.ui.actions([]);
    this.ui.hint('');
    this.stSoaps = this.order.finished; this.stN = this.stSoaps.length;
    TABLE_SPOT.pkg.x = 0;
    this.camVersion = -1;
    this.inStation = true; this.stStep = 'table'; this.stTile = null; this.stPick = -1; this.stOptsOpen = false;
    this.endSampleCut(false);
    this.packSample = null; if (this.luxPack) this.luxPack.clear();
    this.shelf.setStation(true);
    if (this.shelf.rack && this.shelf.rack.deco) this.shelf.rack.deco.visible = false;
    let typ = this.pkgType && this.pkgType.unlocked ? this.pkgType : PACKAGE_TYPES[0];
    if (!this.packages.fitsCount(this.packages.slotOf(typ.id), this.stN)) typ = PACKAGE_TYPES[0];
    this.pkgType = typ;
    this.lidK = 0;
    this.pkgSlot = -1;
    this.knife.visible = false;
    if (this.block) { this.block.mesh.visible = false; this.block.slice = -1; }
    this.bowl.visible = false; this.bowlShadow.visible = false;
    if (this.loose && this.loose.clear) this.loose.clear();
    this.stSoaps.forEach((f) => { f.inBox = false; if (f.ry == null) f.ry = 0; });
    this.layoutFinished(false);
    sndThump(0.45); haptic(8);
    this.state = 'station';
    this.stationUI(true);
    return true;
  }

  /** SS-18: Tipp auf „Schachtel“: Auswahl klappt auf, die Schachtel kommt auf die Theke; die Seifen bleiben im Regal. */
  openBoxStep() {
    if (!this.stIdle() || this.stStep !== 'table') return;
    this.state = 'packing';
    this.stStep = 'box'; this.stTile = 'box'; this.stOptsOpen = true;
    this.packages.setBlob(SHADOW_SOAP, 0, 0, 0, 0, 0);
    const i = this.packages.slotOf(this.pkgType.id);
    this.stationBox(i);
    const P = TABLE_SPOT.pkg;
    sndCardboard(); haptic(8);
    this.stationUI(true);
    this.play(0.5, (e) => {
      if (this.pkgSlot !== i) return;
      _a.copy(P); _a.y += (1 - e) * 0.6;
      this.packages.setBody(i, _a, 0, 1);
    }, () => {
      if (this.pkgSlot !== i) return;
      this.packages.setBody(i, P, 0, 1);
      this.state = 'station';
      this.stationUI();
      if (this.stPick >= 0 && this.stSoaps[this.stPick] && !this.stSoaps[this.stPick].inBox) this.placeSoap(this.stPick);
    }, easeOut);
  }

  /** Lage von Seife j in der Schachtel: out.xyz (Mitte) + out.w = Skalierung; q = Drehung (mehrere: gestapelt/hochkant). */
  barInBox(out, j = 0, q = null) {
    const P = TABLE_SPOT.pkg, n = this.stN || 1;
    if (n > 1) {
      const s = multiPose(n, j, _t, _qq2);
      out.set(P.x + _t.x, TABLE_Y + _t.y * 1, P.z + _t.z); out.w = BAR_TABLE_SCALE * s;
      if (q) q.copy(_qq2);
      return out;
    }
    const fit = this.packages.fit(this.pkgSlot), sc = BAR_TABLE_SCALE * fit.s;
    out.set(P.x, TABLE_Y + BAR_HALF_H * sc / BAR_TABLE_SCALE + PKG.wall, P.z + fit.dz); out.w = sc;
    return out;
  }

  /** Schachtel-Sorte i steht offen auf der Theke; die vorherige geht zurück ins Regal. */
  stationBox(i) {
    const pk = this.packages, P = TABLE_SPOT.pkg, old = this.pkgSlot;
    if (old >= 0 && old !== i) {
      pk.useSize(old, 1);
      if (pk.shelfSlot[old] >= 0) {
        pk.onShelf[old] = 1; pk.setClosed(old, pk.home[old], 0, PKG_SHELF_SCALE);
        const [fw, fd] = pk.footprint(old);
        pk.setBlob(old, pk.home[old].x, pk.home[old].y + 0.003, pk.home[old].z, fw * PKG_SHELF_SCALE * 1.5, fd * PKG_SHELF_SCALE * 1.8);
      } else pk.hide(old);
    }
    this.pkgSlot = i;
    pk.useSize(i, this.stN || 1);
    pk.setActive(i); pk.onShelf[i] = 0;
    if (pk.setFrontOpen) pk.setFrontOpen(i, true);
    pk.setBody(i, P, 0, 1);
    this.pkgShadow(i, P.x, P.z);
    this.setLidOpen(this.lidK ?? 0);
  }

  /** Deckel: k = 1 zu (liegt auf), 0 = offen. Schraub-/Pressdeckel bleiben in voller Größe und drehen bzw. senken sich. */
  setLidOpen(k) {
    this.lidK = k;
    if (this.pkgSlot >= 0 && this.packages.setFrontOpen) this.packages.setFrontOpen(this.pkgSlot, k < 0.82);
    const P = TABLE_SPOT.pkg;
    const style = this.pkgType && this.pkgType.lid;
    if (style === 'screw') {
      _a.copy(P); _a.y += this.packages.lidY + (1 - k) * 0.55;
      this.packages.setLid(this.pkgSlot, _a, 0, (1 - k) * Math.PI * 2 * 1.35, 0, 1);
    } else if (style === 'press') {
      _a.copy(P); _a.y += this.packages.lidY + (1 - k) * 0.5;
      this.packages.setLid(this.pkgSlot, _a, 0, 0, 0, 1);
    } else if (this.pkgType && this.pkgType.shape === 'window') {
      if (k >= 0.97) {
        _a.copy(P); _a.y += this.packages.lidY;
        this.packages.setLid(this.pkgSlot, _a, 0, 0, 0, 1);
      } else {
        _a.copy(TABLE_SPOT.lid);
        _a.y += (1 - k) * 0.05;
        this.packages.setLid(this.pkgSlot, _a, 0, TABLE_SPOT.lidRy, 0, 1);
      }
    } else {
      _a.copy(P); _a.y += this.packages.lidY + (1 - k) * 0.7;
      this.packages.setLid(this.pkgSlot, _a, (1 - k) * 0.5, 0, 0, Math.max(1e-4, k));
    }
  }

  /** Deckel weich auf-/zuklappen, danach then(). */
  animLid(to, then) {
    const from = this.lidK ?? 0;
    if (from === to) { then && then(); return; }
    this.stBusy = true;
    const style = this.pkgType && this.pkgType.lid;
    const screw = style === 'screw', press = style === 'press';
    const bounce = to === 1
      ? (screw
        ? (t) => 1 - (1 - t) ** 1.45
        : press
          ? (t) => (t < 0.72 ? (t / 0.72) * 1.1 : 1.1 + (1 - 1.1) * (1 - (1 - (t - 0.72) / 0.28) ** 2))
          : (t) => (t < 0.7 ? (t / 0.7) * 1.18 : 1.18 + (1 - 1.18) * (1 - (1 - (t - 0.7) / 0.3) ** 2)))
      : (screw ? (t) => t * t : undefined);
    const dur = to === 1 ? (screw ? 0.9 : press ? 0.48 : 0.52) : (screw ? 0.7 : 0.45);
    if (screw && to === 1) {
      this._lidTicks = [0.28, 0.52, 0.72].map((t0) => setTimeout(() => sndMetalTick(), t0 * 1000 * dur));
    }
    this.play(dur, (e) => this.setLidOpen(from + (to - from) * e), () => {
      this.stBusy = false;
      if (this._lidTicks) { this._lidTicks.forEach(clearTimeout); this._lidTicks = null; }
      if (to === 1) {
        if (screw) { sndMetalLid('screw'); haptic([8, 18, 20]); fx.shake(0.016, 0.1); }
        else if (press) { sndMetalLid('press'); haptic(16); fx.shake(0.02, 0.12); }
        else { sndLid(); haptic(15); fx.shake(0.018, 0.12); }
      }
      then && then();
    }, bounce);
  }

  /** Geschenktheke bereit für Eingaben (keine Animation läuft). */
  stIdle() { return (this.state === 'station' || this.state === 'packed') && !this.stBusy && !this.deco.busy && !this.anims.length; }

  /** Lohn des ganzen Auftrags: alle Seifen + Verpackung (Aufpreis je Seife, wie bisher) + Deko. */
  stationPay() {
    const fs = this.stSoaps || [], n = Math.max(1, fs.length);
    return fs.reduce((a, f) => a + f.price, 0) + (this.pkgType ? this.pkgType.bonus * n : 0) + this.deco.bonus;
  }

  /** Karte, Auswahl, Kacheln (nur die zum Schritt passenden aktiv) und Schritt-Hinweis unten neu zeichnen. */
  stationUI(scroll = false) {
    if (!this.inStation) { this.ui.station(null); return; }
    const o = this.order, wishes = [], step = this.stStep, n = this.stN || 1;
    // Wünsche aller Seifen des Auftrags (je Seife ein Icon, Haken wenn erfüllt)
    for (const f of this.stSoaps || []) {
      if (f.additive) wishes.push({ icon: `<em>${f.additive.emoji || '✦'}</em>`, name: f.additive.name || 'Zusatz', ok: f.addOk });
      if (f.shape && f.shape !== DEFAULT_SHAPE) wishes.push({ icon: `<img src="${shapeIconURL(f.shape.id, 48)}" alt="">`, name: f.shape.name, ok: f.shapeOk });
    }
    let options;
    if (!this.stTile) options = [];   // SS-18: Auswahl erst nach Tipp auf „Schachtel“
    else if (this.stTile === 'box') {
      const th = this.packages.makeThumbs(this.renderer, n);
      const lvl = progressInfo().level;
      options = this.packages.types.map((t, i) => ({ kind: 'pkg', type: t, id: t.id, name: t.name, thumb: th[i], locked: !t.unlocked, cost: t.cost, bonus: t.bonus * n,
        minLevel: t.minLevel || 0, gated: !t.unlocked && !packageAvailable(t, lvl),
        sub: t.bonus ? `+${t.bonus * n} 🪙` : (n > 1 ? `Standard · ${n}` : 'Standard'), sel: this.pkgType === t, fits: this.packages.fitsCount(i, n) })).filter((x) => x.fits);
    } else {
      const group = this.stTile === 'bow' ? 'baender' : 'siegel', th = this.deco.makeThumbs(this.renderer, DECO_ITEMS);
      options = DECO_ITEMS.filter((it) => it.group === group).map((it) => ({ kind: 'deco', item: it, id: it.id, name: it.name, thumb: th[it.id], locked: !it.unlocked, cost: it.cost, bonus: it.bonus,
        sub: `+${it.bonus} 🪙`, sel: this.deco.has(it) }));
    }
    const STEPS = {
      table: { n: 1, text: 'Tippe auf „Schachtel“', icon: 'box' },
      box: { n: 2, text: n > 1 ? 'Seifen im Regal tippen' : 'Seife im Regal tippen', icon: 'box' },
      lid: { n: 3, text: 'Deckel drauf!', icon: 'lid', onClick: () => this.putLid() },
      packed: { n: 4, text: 'Päckchen wegwischen', icon: 'hand' },
    };
    const bowOn = this.deco.applied.some((x) => x.group === 'baender');
    const cutting = !!(this.sampleCutting && this.luxPack && !this.luxPack.done);
    const stepInfo = { ...STEPS[step], of: 4, done: step === 'table' ? 0 : step === 'box' ? 1 : step === 'lid' ? 2 : 3 };
    if (cutting) {
      stepInfo.text = this.luxPack.slices ? 'Noch eine Scheibe' : 'Nach unten wischen';
      stepInfo.onClick = null;
    }
    this.ui.station({
      customer: o ? o.customer : '', seq: n > 1 ? `${n} Seifen` : '', wishes, pay: this.stationPay(),
      mood: this.order ? moodHtml(this.patienceInfo()) : '',
      tile: this.stTile, options: this.stOptsOpen ? options : [], scroll,
      enabled: { box: step === 'box' || step === 'table', bow: step === 'packed', sticker: step === 'packed' },
      optsOff: !!this.stTile && (this.stTile === 'box') !== (step === 'box'),
      hideTiles: cutting,
      step: stepInfo,
      extra: this.stationExtra(step, bowOn),
      probes: this.probeOptions(step),
      onTile: (id) => this.stationTile(id), onOption: (x) => this.stationOption(x),
      onProbe: (x) => this.stationProbe(x),
    });
  }

  /** Optionale Proben-Leiste: nur bei offenem Karton (vor dem Deckel), oder als Bestätigung danach. */
  probeOptions(step) {
    const lvl = progressInfo().level;
    if (!luxVisible(lvl) && !this.packSample) return null;
    if (step !== 'lid' && step !== 'packed') return null;
    if (step === 'packed') {
      if (!this.packSample) return null;
      const s = this.packSample;
      return [{ kind: 'lux', item: s, id: s.key, name: s.name, thumb: luxuryThumb(s, 96, 154),
        locked: false, sub: 'beiliegen', sel: true, done: true }];
    }
    // SS-36: Proben kommen aus dem Labor-Vorrat (kein Münzpreis mehr beim Packen)
    return LUXURY_SOAPS.map((s) => {
      const sel = !!(this.packSample && this.packSample.key === s.key);
      const n = labStock(s.key);
      return {
        kind: 'lux', item: s, id: s.key, name: s.name, thumb: luxuryThumb(s, 96, 154),
        locked: !s.unlocked, cost: s.cost, stock: n,
        minLevel: s.minLevel, gated: !s.unlocked && !luxBuyable(s, lvl),
        empty: s.unlocked && n <= 0 && !sel,
        sub: !s.unlocked ? (luxBuyable(s, lvl) ? `${s.cost}` : `Stufe ${s.minLevel}`)
          : sel ? 'liegt bei' : n > 0 ? `Vorrat ${n}` : 'Im Labor herstellen',
        sel,
      };
    });
  }

  stationProbe(x) {
    if (!x || !this.stIdle()) return;
    if (this.stStep === 'packed') return; // nach dem Deckel nicht mehr wechseln
    if (this.stStep !== 'lid') { this.ui.popup('Erst die Seifen einpacken'); return; }
    const s = x.item;
    if (x.locked) {
      if (x.gated) {
        this.ui.openUnlock(x, this.coins, () => false, { line: `Ab Stufe ${x.minLevel} kaufbar.`, verb: `Ab Stufe ${x.minLevel}` });
        return;
      }
      this.ui.openUnlock(x, this.coins, () => this.buy(x.cost, LUX_SAVE_PREFIX + s.key, () => {
        s.unlocked = true;
        setTimeout(() => this.stationProbe({ ...x, locked: false, item: s }), 50);
      }), { line: 'Luxusseife für Proben und teure Anteile.', verb: 'Freischalten' });
      return;
    }
    if (this.packSample && this.packSample.key === s.key) {
      this.cancelSampleCut();
      return;
    }
    if (this.packSample) {
      this.ui.popup('Eine Probe reicht – zuerst die andere zurücknehmen');
      return;
    }
    // SS-36: aus dem Labor-Vorrat (abgezogen wird erst beim Verschicken, Zurücknehmen kostet nichts)
    const n = labStock(s.key);
    if (n <= 0) { sndBuzz(); haptic([10, 30, 10]); this.ui.popup(`Keine ${s.name}-Probe im Vorrat – im Labor herstellen`); return; }
    this.packSample = s;
    this.startSampleCut(s);
    this.ui.popup(`Probe ${s.name} aus dem Vorrat · noch ${n - 1} übrig`);
    haptic(12);
  }

  /** Schachtel während der Probe leicht anheben, Kundenseife wandert mit. */
  setSampleBoxLift(y) {
    const prev = this.sampleBoxLift || 0;
    const dy = y - prev;
    this.sampleBoxLift = y;
    if (!dy) return;
    const P = TABLE_SPOT.pkg;
    if (this.pkgSlot >= 0) {
      _a.copy(P); _a.y += y;
      this.packages.setBody(this.pkgSlot, _a, 0, 1);
    }
    for (const f of this.stSoaps || []) {
      if (f && f.inBox && f.mesh) f.mesh.position.y += dy;
    }
  }

  /** Gestell so über die Schachtel setzen, dass gekippte Würfel nach vorne in den Karton fallen. */
  placeSampleRig() {
    const P = TABLE_SPOT.pkg;
    const lift = this.sampleBoxLift || 0;
    const boxH = (this.pkgSlot >= 0 && this.packages.heightOf) ? this.packages.heightOf(this.pkgSlot) : PKG.h;
    // unverschobene Kipp-Mitte, dann gewünschte Lage klar über/hinter der Schachtel,
    // damit die Würfel sichtbar nach vorne-unten in den Karton fallen.
    const saved = this.rig.shift.clone();
    this.rig.shift.set(0, 0, 0);
    this.rig.fullTiltCenter(_a, 0);
    const midY = _a.y, midZ = _a.z;
    this.rig.shift.copy(saved);
    const wantY = P.y + lift + boxH + 0.88;
    const wantZ = P.z - 0.36;
    this.rig.setShift(P.x, wantY - midY, wantZ - midZ);
    this.camVersion = -1;
  }

  sampleCatchBox() {
    const P = TABLE_SPOT.pkg;
    const lift = this.sampleBoxLift || 0;
    const boxH = (this.pkgSlot >= 0 && this.packages.heightOf) ? this.packages.heightOf(this.pkgSlot) : PKG.h;
    let floorY = P.y + lift + PKG.wall + 0.18 * 0.85 * 2;
    const soap = (this.stSoaps || []).find((f) => f && f.inBox && f.mesh);
    if (soap) floorY = soap.mesh.position.y + BAR_HALF_H * (soap.mesh.scale.y / BAR_TABLE_SCALE);
    return {
      x: P.x,
      z: P.z,
      hw: (PKG.w - 2 * PKG.wall) * 0.38,
      hd: (PKG.d - 2 * PKG.wall) * 0.38,
      floorY,
      rimY: P.y + lift + boxH,
    };
  }

  /** Große Luxusseife über der offenen Schachtel, Küchen-Schnitt (Kipp, Messer, Würfel). */
  startSampleCut(s) {
    if (!s || !this.luxPack) return;
    this._sampleFinishIn = null;
    this._sampleDrop = false;
    this.setSampleBoxLift(SAMPLE_BOX_LIFT);
    this.placeSampleRig();
    if (this.luxPack.beginKitchen) this.luxPack.beginKitchen(s, TABLE_SPOT.pkg);
    else this.luxPack.begin(s, TABLE_SPOT.pkg);
    this.sampleCutting = true;
    this.sampleCutPtr = null;
    this._sampleCamActive = true;
    document.body.classList.add('sample-cut');
    this.rig.reset();
    this.block.load(s, SLICES);
    this.block.mesh.visible = true;
    this.loose.mesh.visible = true;
    this.loose.blockHalfX = this.block.halfX; this.loose.blockHalfZ = this.block.halfZ;
    this.loose.blockTop = -1;
    if (this.loose.setCatchBox) this.loose.setCatchBox(this.sampleCatchBox());
    this.knife.visible = true;
    this.knifeY = this.block.topY + 0.6;
    this.knifeZ = this.block.cutZ;
    this.knifeX = KNIFE_X; this.knifeTilt = 0;
    this.cutHeld = this.input.down ? 'stale' : false;
    this.sliceProgress = 0; this.cutRaw = -1; this.returning = false; this.slicesCut = 0;
    this.camVersion = -1;
    this.ui.hint('Nach unten wischen');
    this.stationUI();
  }

  cancelSampleCut() {
    const name = this.packSample && this.packSample.name;
    this.endSampleCut(true);
    if (name) this.ui.popup(`${name}-Probe zurück`);
    else this.ui.popup('Probe zurück');
  }

  /** refund = Probe zurück (Vorrat bleibt unangetastet) und Würfel weg; sonst bleibt das Häufchen. */
  endSampleCut(refund) {
    if (!this.sampleCutting && this._sampleFinishIn == null && !this.sampleBoxLift) {
      document.body.classList.remove('sample-cut');
      // fertige Probe liegt schon im Karton: Zurücknehmen räumt sie wieder heraus
      if (refund && this.packSample) { this.packSample = null; if (this.luxPack) this.luxPack.clear(); }
      return;
    }
    const was = this.sampleCutting || this._sampleCamActive || this._sampleFinishIn != null;
    this._sampleFinishIn = null;
    const lift = this.sampleBoxLift || 0;
    const pile = (!refund && this.loose && this.loose.snapshot) ? this.loose.snapshot() : [];
    if (this.block) this.block.mesh.visible = false;
    if (this.knife && !this.sampleCuttingKitchenKeep) this.knife.visible = false;
    this.sampleCutting = false;
    this.sampleCutPtr = null;
    this.returning = false;
    if (this.loose) {
      if (this.loose.setCatchBox) this.loose.setCatchBox(null);
      this.loose.clear();
      if (this.loose.flush) this.loose.flush();
      this.loose.mesh.visible = false;
    }
    if (this.rig && this.rig.setShift) this.rig.setShift(0, 0, 0);
    this.rig.reset();
    this.setSampleBoxLift(0);
    if (refund && this.packSample) {
      this.packSample = null;
      if (this.luxPack) this.luxPack.clear();
    } else if (this.luxPack) {
      const P = TABLE_SPOT.pkg;
      const floorY = P.y + PKG.wall + 0.18 * 0.85 * 2;
      const landed = (pile || []).filter((c) =>
        Math.abs(c.x - P.x) < (PKG.w / 2 - PKG.wall) &&
        Math.abs(c.z - P.z) < (PKG.d / 2 - PKG.wall) &&
        c.y < floorY + lift + 0.35 &&
        c.y > floorY + lift - 0.12
      );
      if (this.luxPack.adopt) {
        if (landed.length >= 4) this.luxPack.adopt(landed, P, -lift);
        else this.luxPack.adopt(null, P, 0);
      }
      this.luxPack.finish();
      if (this.packSample) this.packSample.rich = this.luxPack.rich;
    }
    document.body.classList.remove('sample-cut');
    this.camVersion = -1;
    if (this.inStation && was) this.stationUI();
  }

  stationTile(id) {
    if (!this.stIdle()) return;
    if (id === 'box' && this.stStep === 'table') { this.openBoxStep(); return; }
    const ok = id === 'box' ? this.stStep === 'box' : this.stStep === 'packed';
    if (!ok) { this.ui.popup(this.stStep === 'table' ? 'Erst auf „Schachtel“ tippen' : this.stStep === 'box' ? 'Erst Seife rein und Deckel drauf' : this.stStep === 'lid' ? 'Erst den Deckel drauf' : 'Die Schachtel ist schon zu'); return; }
    if (id === this.stTile) { this.stOptsOpen = !this.stOptsOpen; sndPaper(); this.stationUI(this.stOptsOpen); return; }
    this.stTile = id; this.stOptsOpen = true; sndPaper();
    this.stationUI(true);
  }

  stationOption(x) {
    // Schachtel-Wahl schon während der kurzen Einblendung erlauben (sonst fühlt sich ein früher Tipp tot an)
    const boxPick = x && x.kind === 'pkg' && this.stStep === 'box' && !this.stBusy;
    if (!this.stIdle() && !boxPick) return;
    if (x.locked) {
      if (x.gated) {
        this.ui.openUnlock(x, this.coins, () => false, { line: `Ab Stufe ${x.minLevel} kaufbar.`, verb: `Ab Stufe ${x.minLevel}` });
        return;
      }
      this.ui.openUnlock(x, this.coins, () => this.buy(x.cost, (x.kind === 'pkg' ? 'pkg:' : 'deco:') + x.id, () => {
        if (x.kind === 'pkg') x.type.unlocked = true; else x.item.unlocked = true;
        setTimeout(() => this.stationOption({ ...x, locked: false }), 50);
      }));
      return;
    }
    if (x.kind === 'pkg') {
      if (this.stStep !== 'box') return;
      this.stOptsOpen = false;
      if (this.pkgType !== x.type) {
        this.pkgType = x.type;
        this.stationBox(this.packages.slotOf(x.type.id));
        if (x.type.lid) { sndMetalTick(); haptic(8); } else { sndCardboard(); haptic(8); }
      }
      this.stationUI();
      return;
    }
    if (this.stStep !== 'packed') return;
    const it = x.item;
    if (this.deco.has(it)) {                       // nochmal antippen = wieder abnehmen
      this.deco.removeLid(it.group);
      this.deco.applied.splice(this.deco.applied.indexOf(it), 1);
      this.stOptsOpen = false;
      sndFabric(); this.stationUI();
      return;
    }
    this.placeDeco(it, () => { this.ui.popup(`+${it.bonus} 🪙 ${it.name}`); this.stOptsOpen = false; this.stationUI(); });
  }

  /** Schritt 2: eine Seife im Regal antippen -> sie fliegt in ihr Fach in der Schachtel. */
  placeSoap(j) {
    if (!this.stIdle() || this.stStep !== 'box') return;
    if (j == null || j < 0) return;
    const f = this.stSoaps[j];
    if (!f || f.inBox) return;
    this.stOptsOpen = false;
    this.selectStationSoap(j);
    this.state = 'packing'; this.stBusy = true;
    this.packages.setBlob(SHADOW_SOAP, 0, 0, 0, 0, 0);
    haptic(8);
    const from = { p: f.mesh.position.clone(), s: f.mesh.scale.x, q: f.mesh.quaternion.clone() };
    const toP = new THREE.Vector3(), toQ = new THREE.Quaternion();
    this.barInBox(toP, j, toQ); const toS = toP.w;
    this.play(0.6, (_e, t) => {
      const u = Math.min(1, t), e = easeInOut(u);
      const arc = Math.sin(u * Math.PI) * 0.45;
      f.mesh.position.set(from.p.x + (toP.x - from.p.x) * e, from.p.y + (toP.y - from.p.y) * e + arc, from.p.z + (toP.z - from.p.z) * e);
      f.mesh.quaternion.slerpQuaternions(from.q, toQ, e);
      f.mesh.scale.setScalar(from.s + (toS - from.s) * e);
    }, () => {
      f.mesh.position.copy(toP); f.mesh.quaternion.copy(toQ); f.mesh.scale.setScalar(toS);
      f.inBox = true; this.glowSoap(f, false); this.stPick = -1;
      sndThump(0.5);
      this.stBusy = false; this.state = 'station';
      if (this.stSoaps.every((s) => s.inBox)) this.stStep = 'lid';
      this.stationUI();
    }, (t) => t);
  }

  /** Schritt 3: Deckel drauf; danach Schleife/Sticker und Wegwischen (alte Wisch-Geste, Zustand 'packed'). */
  putLid() {
    if (!this.stIdle() || this.stStep !== 'lid') return;
    if (this.sampleCutting && this.luxPack && !this.luxPack.ready) {
      this.ui.popup('Erst die Probe schneiden – oder zurücknehmen');
      return;
    }
    if (this.sampleCutting) this.endSampleCut(false);
    this.state = 'packing';
    this.animLid(1, () => {
      for (const f of this.stSoaps) f.mesh.visible = false;
      if (this.luxPack) this.luxPack.group.visible = false;
      this.stStep = 'packed'; this.state = 'packed'; this.stTile = 'bow'; this.stOptsOpen = false;
      this.stationUI();
    });
  }

  /** Antippen einer fertigen Seife im Wandregal. Gibt den Index oder -1. */
  hitStationSoap() {
    _ray.setFromCamera(this.tapNdc, this.camera);
    let best = -1, bestD = 0.18;
    (this.stSoaps || []).forEach((f, j) => {
      if (!f || !f.mesh || !f.mesh.visible || f.inBox) return;
      if (_ray.intersectObject(f.mesh, true).length) { best = j; bestD = 0; return; }
      _t.copy(f.mesh.position).project(this.camera);
      const d = Math.hypot(_t.x - this.tapNdc.x, (_t.y - this.tapNdc.y) * 0.7);
      if (d < bestD) { bestD = d; best = j; }
    });
    return best;
  }

  /** Deckel-Deko von oben auf den geschlossenen Deckel fallen lassen. */
  placeDeco(it, done) {
    _dragPos.copy(TABLE_SPOT.pkg); _dragPos.y = TABLE_Y + this.packages.heightOf(this.pkgSlot) + 0.42; _dragPos.z += 0.15;
    this.deco.beginHand(it, _dragPos);
    this.deco.drop(() => { sndFabric(); haptic(10); done && done(); });
  }

  /** Bildschirm-Treffer auf die Schachtel (großzügig, für Finger). */
  hitBox() {
    const P = TABLE_SPOT.pkg, [fw, fd] = this.packages.footprint(this.pkgSlot);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let k = 0; k < 8; k++) {
      _t.set(P.x + (k & 1 ? fw : -fw) / 2, TABLE_Y + (k & 2 ? this.packages.heightOf(this.pkgSlot) : 0), P.z + (k & 4 ? fd : -fd) / 2).project(this.camera);
      x0 = Math.min(x0, _t.x); x1 = Math.max(x1, _t.x); y0 = Math.min(y0, _t.y); y1 = Math.max(y1, _t.y);
    }
    const pad = 0.06, n = this.tapNdc;
    return n.x > x0 - pad && n.x < x1 + pad && n.y > y0 - pad && n.y < y1 + pad;
  }

  /** Auswahlfenster mit allen Päckchen-Sorten (Spiel-Taps sind solange pausiert). */
  openPicker() {
    this.state = 'picker';
    const thumbs = this.packages.makeThumbs(this.renderer);
    const lvl = progressInfo().level;
    const items = this.packages.types.map((t, i) => ({ id: t.id, name: t.name, cat: t.cat, thumb: thumbs[i], unlocked: t.unlocked,
      cost: t.cost, bonus: t.bonus, minLevel: t.minLevel || 0, gated: !t.unlocked && !packageAvailable(t, lvl),
      sub: t.bonus ? `+${t.bonus} 🪙` : 'Standard', type: t }));
    this.ui.openSheet(items, {
      title: 'Verpackung', cats: PKG_CATS,
      coins: () => this.coins,
      onBuy: (it) => {
        if (it.gated) return false;
        return this.buy(it.cost, 'pkg:' + it.id, () => { it.type.unlocked = true; });
      },
      onSelect: (it) => {
        this.state = 'pickPkg';
        this.pkgType = it.type;
        this.flyPackage(this.packages.slotOf(it.id));
      },
      onClose: () => { if (this.state === 'picker') this.state = 'pickPkg'; },
    });
  }

  /** Freischalten mit Münzen (Päckchen und Deko); wird gespeichert. */
  buy(cost, key, apply) {
    if (this.coins < cost) return false;
    this.coins -= cost; save.coins = this.coins; save.unlock(key);
    apply();
    this.ui.setCoins(this.coins, true);
    return true;
  }

  /** Kontaktschatten des Päckchens auf dem Tisch an Position x/z (0 = ausblenden). */
  pkgShadow(i, x, z) {
    const [fw, fd] = this.packages.footprint(i);
    this.packages.setBlob(i, x, TABLE_Y + 0.003, z, fw * 1.45, fd * 1.6);
  }

  lidShadow(show) {
    const L = TABLE_SPOT.lid, [fw, fd] = this.packages.footprint(this.pkgSlot);
    if (show) this.packages.setBlob(SHADOW_LID, L.x, TABLE_Y + 0.004, L.z, (fw + 2 * PKG.lidPad) * 1.35, (fd + 2 * PKG.lidPad) * 1.5, TABLE_SPOT.lidRy);
    else this.packages.setBlob(SHADOW_LID, 0, 0, 0, 0, 0);
  }

  /** Päckchen fliegt vom Regal auf den Tisch; der Deckel geht ab und liegt flach vorne daneben. */
  flyPackage(i) {
    this.state = 'packing';
    this.pkgSlot = i;
    this.ui.hint('');
    this.packages.setActive(i);
    this.packages.onShelf[i] = 0;
    this.packages.update(0, -1);
    this.packages.setBlob(i, 0, 0, 0, 0, 0);
    const from = this.packages.home[i], to = TABLE_SPOT.pkg, lidTo = TABLE_SPOT.lid;
    haptic(8);
    this.play(0.6, (e, t) => {
      _a.lerpVectors(from, to, e); _a.y += Math.sin(t * Math.PI) * 0.6;
      this.packages.setClosed(i, _a, 0, PKG_SHELF_SCALE + (1 - PKG_SHELF_SCALE) * e);
    }, () => {
      this.pkgShadow(i, to.x, to.z);
      sndCardboard();
      // Deckel abheben und mit Abstand flach vorne neben das Päckchen legen
      _b.copy(to); _b.y += this.packages.lidY;
      const lid0 = _b.clone();
      this.play(0.55, (e, t) => {
        _a.lerpVectors(lid0, lidTo, e); _a.y += Math.sin(t * Math.PI) * 0.45;
        this.packages.setLid(i, _a, Math.sin(t * Math.PI) * 0.35, TABLE_SPOT.lidRy * e, 0, 1);
      }, () => {
        this.lidShadow(true);
        this.state = 'pickSoap';
        this.barBaseY = this.bar.position.y;
        this.ui.hint('Tippe auf die Seife, um sie einzupacken');
      });
    });
  }

  /** Antippen der Seife auf dem Tisch (nur beim Tippen). */
  hitBar() {
    _ray.setFromCamera(this.tapNdc, this.camera);
    if (_ray.intersectObject(this.bar, false).length) return true;
    _t.copy(this.bar.position).project(this.camera);
    const dx = _t.x - this.tapNdc.x, dy = (_t.y - this.tapNdc.y) * 0.6;
    return dx * dx + dy * dy < 0.2 * 0.2;
  }

  /** Seife fliegt ins offene Päckchen, dann kommt der Deckel drauf. */
  soapIntoPackage() {
    this.state = 'packing';
    this.ui.hint('');
    const bar = this.bar, i = this.pkgSlot;
    const p0 = TABLE_SPOT.soap, to = TABLE_SPOT.pkg, fit = this.packages.fit(i);
    const ry0 = bar.rotation.y, ry1 = Math.round(ry0 / Math.PI) * Math.PI;
    this.packages.setBlob(SHADOW_SOAP, 0, 0, 0, 0, 0);
    haptic(8);
    // Seife passt sich der Form an (Herz/rund: etwas kleiner, im Herz weiter hinten)
    this.play(0.6, (e, t) => {
      const sc = BAR_TABLE_SCALE * (1 + (fit.s - 1) * e);
      bar.scale.set(sc, sc, sc);
      bar.position.set(p0.x + (to.x - p0.x) * e, TABLE_Y + BAR_HALF_H * sc / BAR_TABLE_SCALE + PKG.wall * e + Math.sin(t * Math.PI) * 0.7, p0.z + (to.z + fit.dz - p0.z) * e);
      bar.rotation.set(Math.sin(t * Math.PI) * 0.25, ry0 + (ry1 - ry0) * e, 0);
    }, () => {
      sndThump(0.6);
      this.toDecorFill();
    });
  }

  // ---------- Dekorieren ----------
  /** Seife liegt im offenen Päckchen: Füllungen/Perlen/Blüten aus dem unteren Regal hineinziehen. */
  toDecorFill() {
    this.state = 'decorFill';
    this.deco.customer = this.order ? this.order.customer : '';
    this.armed = null;
    this.ui.hint('Dekoriere – dann auf den Deckel tippen');
    this.lidT0 = this.now || 0;
    this.decoActions();
  }

  decoActions() {
    const acts = [];
    const phase = this.state === 'decorFill' ? 'fill' : 'lid';
    if (this.deco.applied.some((it) => phaseOf(it) === phase)) acts.push({ label: '↶ Rückgängig', onClick: () => this.undoDeco(phase) });
    this.ui.actions(acts);
    this.ui.setDeco(this.deco.bonus);
  }

  undoDeco(phase) {
    if (this.drag || this.deco.busy) return;
    const it = this.deco.undo(phase, phaseOf);
    if (it) { sndFabric(); this.ui.popup(`${it.name} entfernt`); }
    this.decoActions();
  }

  /** Schleife/Anhänger/Siegel bei offenem Paket: dezenter Hinweis, Deckel wackelt kurz. */
  lidFirst() {
    this.ui.hint('Erst den Deckel schließen – tippe auf den Deckel');
    this.lidNudge = this.now || 0;
    haptic(6);
  }

  /** Bildschirm-Rechteck des daneben liegenden Deckels (großzügig, für Finger). */
  lidRect() {
    const L = TABLE_SPOT.lid, [fw, fd] = this.packages.footprint(this.pkgSlot);
    const hw = fw / 2 + PKG.lidPad, hd = fd / 2 + PKG.lidPad, c = Math.cos(TABLE_SPOT.lidRy), sn = Math.sin(TABLE_SPOT.lidRy);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const W = window.innerWidth, H = window.innerHeight;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, PKG.lidH]) {
      const lx = sx * hw, lz = sz * hd;
      _t.set(L.x + lx * c + lz * sn, TABLE_Y + y, L.z - lx * sn + lz * c).project(this.camera);
      const px = (_t.x + 1) / 2 * W, py = (1 - _t.y) / 2 * H;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return { x0, y0, x1, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }

  /** Bildschirm-Rechteck einer Welt-Box (für das Tutorial). */
  projectBox(box) {
    if (!box || box.isEmpty()) return null;
    const W = window.innerWidth, H = window.innerHeight;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let k = 0; k < 8; k++) {
      _t.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(this.camera);
      const px = (_t.x + 1) / 2 * W, py = (1 - _t.y) / 2 * H;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return { left: x0, top: y0, width: x1 - x0, height: y1 - y0, right: x1, bottom: y1, x0, y0, x1, y1 };
  }
  shelfSoapRect(id) {
    if (!this.shelf) return null;
    const i = this.shelf.soaps.findIndex((s) => s && s.id === id);
    if (i < 0 || !this.shelf.home[i]) return null;
    const h = this.shelf.home[i], sc = this.shelf.hs[i] || 0.5;
    const hw = 0.52 * sc, hh = 0.38 * sc, hd = 0.36 * sc;
    const box = new THREE.Box3(
      new THREE.Vector3(h.x - hw, h.y - hh, h.z - hd),
      new THREE.Vector3(h.x + hw, h.y + hh, h.z + hd),
    );
    return this.projectBox(box);
  }
  finishedSoapRect() {
    const fs = (this.stSoaps || []).find((f) => f && f.mesh && !f.inBox) || (this.stSoaps || [])[0];
    if (!fs || !fs.mesh) return null;
    const box = new THREE.Box3().setFromObject(fs.mesh);
    return this.projectBox(box);
  }
  pkgScreenRect() {
    const r = (this.focusRects() || []).find((x) => x.name === 'paeckchen');
    if (!r) return null;
    return { left: r.x0, top: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0, right: r.x1, bottom: r.y1 };
  }
  lidScreenRect() {
    if (this.pkgSlot < 0) return null;
    const r = this.lidRect();
    return { left: r.x0, top: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0, right: r.x1, bottom: r.y1 };
  }
  hitLid(e) {
    const r = this.lidRect(), pad = 16;
    return e.clientX > r.x0 - pad && e.clientX < r.x1 + pad && e.clientY > r.y0 - pad && e.clientY < r.y1 + pad;
  }

  /** Deckel liegt offen daneben: hüpft ab und zu leicht (zeigt: antippen); nach Hinweis wackelt er. */
  updateLidHint(time) {
    const i = this.pkgSlot; if (i < 0) return;
    const T = time - (this.lidT0 || 0), N = time - (this.lidNudge ?? -9);
    let hop = 0, tilt = 0;
    const ph = (T - 1.2) % 3.2;                      // alle 3,2 s ein kleiner Doppelhüpfer
    if (T > 1.2 && ph < 0.5) { hop = Math.abs(Math.sin(ph / 0.5 * Math.PI * 2)) * 0.035 * (ph < 0.25 ? 1 : 0.55); tilt = hop * 1.4; }
    if (N < 0.6) { const k = 1 - N / 0.6; hop = Math.max(hop, Math.abs(Math.sin(N * 18)) * 0.05 * k); tilt = Math.sin(N * 22) * 0.12 * k; }
    _a.copy(TABLE_SPOT.lid); _a.y += hop;
    this.packages.setLid(i, _a, tilt, TABLE_SPOT.lidRy, 0, 1);
  }

  closeLid(then) {
    if (this.state !== 'decorFill' || this.drag || this.deco.busy) return;
    this.state = 'packing';
    this.armed = null;
    this.ui.actions([]);
    this.ui.hint('');
    const i = this.pkgSlot, to = TABLE_SPOT.pkg;
    const lidFrom = TABLE_SPOT.lid;
    _b.copy(to); _b.y += this.packages.lidY;
    const lidTo = _b.clone();
    this.lidShadow(false);
    this.play(0.5, (e, t) => {
      _a.lerpVectors(lidFrom, lidTo, e); _a.y += Math.sin(t * Math.PI) * 0.5;
      this.packages.setLid(i, _a, Math.sin(t * Math.PI) * 0.35, TABLE_SPOT.lidRy * (1 - e), 0, 1);
    }, () => {
      this.bar.visible = false;
      sndLid(); haptic(15);
      this.state = 'packed';
      this.ui.hint('Jetzt Schleife oder Anhänger – unten im Regal');
      this.decoActions();
      if (then) then();
    });
  }

  /**
   * Für Tests/Layout: Bildschirm-Rechtecke (CSS-Pixel) der Dinge, die nie von UI verdeckt werden dürfen
   * (Seife, Schale, Päckchen, Deckel) – je nach Zustand. Projektion der 8 Ecken der Weltbox.
   */
  focusRects() {
    const out = [], st = this.state, W = window.innerWidth, H = window.innerHeight;
    const add = (name, box) => {
      if (box.isEmpty()) return;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let k = 0; k < 8; k++) {
        _t.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(this.camera);
        const px = (_t.x + 1) / 2 * W, py = (1 - _t.y) / 2 * H;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      out.push({ name, x0, y0, x1, y1 });
    };
    const box = new THREE.Box3();
    if (st === 'cutting' && this.block.mesh.visible) {
      // gekippte Seife: die 8 Ecken über das Gestell in die Welt
      box.set(_a.set(-this.block.halfX, this.block.bottomY, -this.block.halfZ), _b.set(this.block.halfX, this.block.topY, this.block.frontZ));
      box.applyMatrix4(this.rig.inner.matrixWorld);
      add('seife', box);
    }
    // Schale: nur der Bereich, in dem die Würfel/die flüssige Seife liegen (Boden bis halbe Höhe)
    // Nahaufnahme beim Schneiden: statt der ganzen Schale die Stelle, an der die Würfel landen (vor der Seife)
    if (st === 'cutting' && this.bowl.visible) {
      this.rig.fullTiltCenter(_t, -BLOCK.ny * CUBE / 2);   // Unterkante der gekippten Seife (Mitte)
      add('landezone', box.set(_a.set(-this.block.halfX - 0.1, 0, _t.z - 0.1), _b.set(this.block.halfX + 0.1, 0.25, Math.min(BOWL.floorR * 0.9, _t.z + 0.45))));
    }
    if ((st === 'shelf' || st === 'oven') && this.bowl.visible) add('schale-innen', box.set(_a.set(-BOWL.floorR, 0, -BOWL.floorR), _b.set(BOWL.floorR, BOWL.height * 0.5, BOWL.floorR)));
    if ((st === 'reveal' || st === 'unmolded' || st === 'pickPkg' || st === 'picker' || st === 'pickSoap' || false) && this.bar.visible) add('seife', box.setFromObject(this.bar));
    if (this.inStation && (this.stStep === 'box' || this.stStep === 'table') && this.stSoaps) for (const f of this.stSoaps) add('seife', box.setFromObject(f.mesh));
    if ((st === 'pickSoap' || st === 'decorFill' || st === 'packed' || this.inStation) && this.pkgSlot >= 0) {
      const P = TABLE_SPOT.pkg, [fw, fd] = this.packages.footprint(this.pkgSlot);
      add('paeckchen', box.set(_a.set(P.x - fw / 2, TABLE_Y, P.z - fd / 2), _b.set(P.x + fw / 2, TABLE_Y + this.packages.heightOf(this.pkgSlot) + (st === 'packed' || this.inStation ? PKG.lidH : 0), P.z + fd / 2)));
      if (st !== 'packed' && !this.inStation) { const r = this.lidRect(); out.push({ name: 'deckel', x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 }); }
    }
    return out;
  }

  /** Für Tests: Bildschirm-y (px) von Messer-Ruhelage, Ober- und Unterkante der Schnittebene (gekippt) + x der Mitte. */
  testCutPx() {
    const H = window.innerHeight, W = window.innerWidth, b = this.block, M = this.rig.inner.matrixWorld;
    const pr = (y) => { _t.set(0, y, b.cutZ).applyMatrix4(M).project(this.camera); return [(_t.x + 1) / 2 * W, (1 - _t.y) / 2 * H]; };
    const r = pr(b.topY + 0.06 + SKEW_RISE), t = pr(b.topY), u = pr(b.bottomY);
    // Bildschirm-Punkte (die Mittellinie der gekippten Seife läuft im Bild leicht schräg)
    return { rest: r[1], top: t[1], bot: u[1], x: t[0], restX: r[0], botX: u[0], zoom: this.zoomE, tilt: this.rig.e };
  }

  testRayLocalY(x, y) {
    _ndc.set(x, y); _ray.setFromCamera(_ndc, this.camera);
    _plane.normal.set(0, 0, 1); _plane.constant = -this.block.cutZ; _plane.applyMatrix4(this.rig.inner.matrixWorld);
    if (!_ray.ray.intersectPlane(_plane, _hit)) return null;
    return _hit.applyMatrix4(_invM.copy(this.rig.inner.matrixWorld).invert()).toArray();
  }

  /** Für Tests: Bildschirm-Pixel einer Deko-Stelle im Regal bzw. des Päckchens auf dem Tisch. */
  testPx(what) {
    const s = DECO_SPOTS.find((d) => d.group === what);
    if (what === 'lid') { const r = this.lidRect(); return { x: r.x, y: r.y }; }
    if (s) _t.set(s.x, DECO_Y + 0.06, SHELF_Z); else _t.copy(TABLE_SPOT.pkg).setY(TABLE_Y + 0.3);
    _t.project(this.camera);
    return { x: (_t.x + 1) / 2 * window.innerWidth, y: (1 - _t.y) / 2 * window.innerHeight };
  }

  /** Antippen des unteren Regals: welche Deko-Gruppe? (nur beim Tippen) */
  pickDecoShelf() {
    let best = null, bd = 0.1 * 0.1;
    for (const s of DECO_SPOTS) {
      _t.set(s.x, DECO_Y + 0.06, SHELF_Z).project(this.camera);
      const dx = _t.x - this.tapNdc.x, dy = (_t.y - this.tapNdc.y) * 0.7, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = s.group; }
    }
    return best;
  }

  /** Warum diese Deko gerade nicht geht (oder null). */
  decoBlocked(it) {
    const ph = phaseOf(it);
    if (ph === 'fill' && this.state === 'packed') return 'Der Deckel ist schon zu';
    if (ph === 'fill') {
      if (this.deco.countOf(it) >= FILL_CAP) return 'Davon ist genug drin';
      const kinds = this.deco.applied.filter((x) => phaseOf(x) === 'fill');
      if (!kinds.includes(it) && kinds.length >= FILL_MAX_KINDS) return `Höchstens ${FILL_MAX_KINDS} Füllungen`;
    }
    return null;
  }

  /** Auswahl einer Deko-Gruppe (wie bei den Päckchen); Reiter zeigen die Nachbar-Gruppen. */
  openDecoSheet(groupId) {
    const back = this.state;
    const phase = groupOf(groupId).phase;
    const thumbs = this.deco.makeThumbs(this.renderer, DECO_ITEMS);
    const items = DECO_ITEMS.filter((it) => phaseOf(it) === phase).map((it) => ({
      id: it.id, name: it.name, cat: groupOf(it.group).name, thumb: thumbs[it.id], unlocked: it.unlocked, cost: it.cost, bonus: it.bonus,
      sub: (this.deco.has(it) ? '✔ ' : '') + `+${it.bonus} 🪙`, disabled: this.decoBlocked(it), item: it,
    }));
    this.state = 'decoSheet';
    this.armed = null;
    this.ui.openSheet(items, {
      title: groupOf(groupId).name, cats: DECO_GROUPS.filter((g) => g.phase === phase).map((g) => g.name), startCat: groupOf(groupId).name,
      coins: () => this.coins,
      onBuy: (x) => this.buy(x.cost, 'deco:' + x.id, () => { x.item.unlocked = true; }),
      onSelect: (x) => { this.state = back; this.autoPlace(x.item); },
      onHold: (x, ev) => { this.state = back; this.startDrag(x.item, ev); },
      onClose: () => { this.state = back; },
    });
  }

  /**
   * Deko angetippt: fliegt von selbst aufs Paket (Ziehen mit gehaltenem Finger geht weiterhin).
   * Schleife/Anhänger bei offenem Paket: erst Deckel automatisch drauf, dann draufsetzen.
   */
  autoPlace(item) {
    if (this.drag || this.deco.busy) return;
    if (phaseOf(item) === 'lid' && this.state === 'decorFill') { this.lidFirst(); return; }
    const why = this.decoBlocked(item);
    if (why) { this.ui.hint(why); return; }
    _dragPos.copy(TABLE_SPOT.pkg); _dragPos.y = TABLE_Y + this.packages.heightOf(this.pkgSlot) + 0.42; _dragPos.z += 0.15;
    this.deco.beginHand(item, _dragPos);
    this.deco.drop(() => { sndFabric(); haptic(10); this.ui.popup(`+${item.bonus} 🪙 ${item.name}`); this.decoActions(); });
    this.ui.hint(this.state === 'decorFill' ? 'Mehr Deko – oder auf den Deckel tippen' : 'Mehr Deko – oder zum Versenden zur Seite wischen');
  }

  /** Deko gewählt (angetippt): beim nächsten Drücken schwebt sie unter dem Finger. */
  arm(item) {
    this.armed = item;
    this.ui.hint(`${item.name} – halten und aufs Paket ziehen`);
  }

  startDrag(item, e) {
    this.armed = null;
    this.drag = { item, id: e.pointerId, x: e.clientX, y: e.clientY };
    this.swipe.active = false;
    this.dragTarget(_dragPos);
    this.deco.beginHand(item, _dragPos);
    haptic(8);
    this.ui.hint('Über dem Paket loslassen');
  }

  /** Zielpunkt der schwebenden Deko: etwas über dem Finger, auf einer Ebene über dem Tisch. */
  dragTarget(out) {
    const W = window.innerWidth, H = window.innerHeight;
    _ndc.set(this.drag.x / W * 2 - 1, -((this.drag.y - DRAG_LIFT) / H) * 2 + 1);
    _ray.setFromCamera(_ndc, this.camera);
    if (!_ray.ray.intersectPlane(_dragPlane, out)) out.copy(TABLE_SPOT.pkg);
    return out;
  }

  dragMove(e) {
    if (e.pointerId !== this.drag.id) return;
    this.drag.x = e.clientX; this.drag.y = e.clientY;
  }

  dragEnd(e, cancel) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    const P = TABLE_SPOT.pkg, [fw, fd] = this.packages.footprint(this.pkgSlot), hp = this.deco.handPos;
    const over = !cancel && Math.abs(hp.x - P.x) < fw / 2 + 0.22 && Math.abs(hp.z - P.z) < fd / 2 + 0.3;
    if (phaseOf(d.item) === 'lid' && this.state === 'decorFill') { this.deco.fallAway(); this.lidFirst(); return; }
    const why = this.decoBlocked(d.item);
    if (over && !why) {
      this.deco.drop(() => { sndFabric(); haptic(10); this.ui.popup(`+${d.item.bonus} 🪙 ${d.item.name}`); this.decoActions(); });
      this.ui.hint(this.state === 'decorFill' ? 'Mehr Deko – oder auf den Deckel tippen' : 'Zum Versenden zur Seite wischen');
    } else {
      this.deco.fallAway();
      this.ui.hint(why || (this.state === 'decorFill' ? 'Über dem offenen Paket loslassen' : 'Über dem Paket loslassen'));
    }
  }

  stationExtra(step, bowOn) {
    const bits = [];
    const o = this.order;
    let giftOpen = false;
    if (o && o.kind === 'gift') {
      const ok = giftSatisfied(o, this.pkgType, this.deco.applied);
      giftOpen = !ok;
      bits.push(ok ? 'Geschenkbox erfüllt' : `Geschenkbox: ${GIFT_NEED}`);
    }
    if (o && o.kind === 'rush') {
      const p = this.patienceInfo();
      const left = Math.max(0, p.tFull - p.t);
      const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
      bits.push(left > 0 ? `Eilig · noch ${mm}:${String(ss).padStart(2, '0')}` : 'Eilig · weiter ohne Bonus');
    }
    if (!giftOpen && this.stTile === 'bow' && step === 'packed') {
      bits.push(bowOn ? 'Schleife dran (+½ Stern)' : 'Schleife = +½ Stern (freiwillig)');
    }
    if (step === 'lid' && luxVisible(progressInfo().level)) {
      if (this.sampleCutting && this.luxPack && !this.luxPack.done) {
        bits.push(this.luxPack.slices ? 'Noch eine Scheibe in die Schachtel' : 'Nach unten wischen – in die Schachtel');
      } else {
        bits.push(this.packSample ? `Probe: ${this.packSample.name}` : 'Probe ist freiwillig');
      }
    } else if (step === 'packed' && this.packSample) {
      bits.push(`Probe ${this.packSample.name} liegt bei`);
    }
    return bits.join(' · ');
  }

  // ---------- Wischen zum Verschicken (Touch + Maus über Pointer Events) ----------
  swipeStart(e) {
    const sw = this.swipe;
    sw.active = true; sw.id = e.pointerId; sw.x0 = e.clientX; sw.y0 = e.clientY; sw.t0 = performance.now(); sw.dx = 0;
  }
  swipeMove(e) {
    const sw = this.swipe;
    if (!sw.active || e.pointerId !== sw.id || this.state !== 'packed') return;
    sw.dx = e.clientX - sw.x0;
    // Päckchen folgt dem Finger (Bildschirmbreite ~ 3,2 Welt-Einheiten)
    _a.copy(TABLE_SPOT.pkg); _a.x += sw.dx / window.innerWidth * 3.2;
    this.packages.setClosed(this.pkgSlot, _a, -sw.dx / window.innerWidth * 0.3, 1);
    this.pkgShadow(this.pkgSlot, _a.x, _a.z);
    if (this.luxPack) this.luxPack.setOrigin(_a);
  }
  swipeEnd(e, cancel) {
    const sw = this.swipe;
    if (!sw.active || e.pointerId !== sw.id) return;
    sw.active = false;
    if (this.state !== 'packed') return;
    const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
    const dt = Math.max(1, performance.now() - sw.t0);
    const W = window.innerWidth, adx = Math.abs(dx);
    const ok = !cancel && adx >= Math.max(50, W * 0.12) && adx > Math.abs(dy) * 1.3 && (adx / dt > 0.25 || adx >= W * 0.3);
    const x0 = TABLE_SPOT.pkg.x + dx / W * 3.2;
    if (ok) {
      if (this.order && this.order.kind === 'gift' && !giftSatisfied(this.order, this.pkgType, this.deco.applied)) {
        this.ui.hint('Diese Geschenkbox braucht eine Premium-Verpackung oder einen Sticker.');
        sndBuzz();
        haptic(8);
      } else { this.sendPackage(dx > 0 ? 1 : -1, x0); return; }
    }
    // zu kurz: zurückfedern
    this.play(0.25, (k) => {
      _a.copy(TABLE_SPOT.pkg); _a.x = x0 + (TABLE_SPOT.pkg.x - x0) * k;
      this.packages.setClosed(this.pkgSlot, _a, 0, 1);
      this.pkgShadow(this.pkgSlot, _a.x, _a.z);
    }, null, easeOut);
  }

  /** Päckchen rutscht aus dem Bild, Geld wird gutgeschrieben, neue Bestellung. */
  sendPackage(dir, x0) {
    this.state = 'sending';
    this.ui.hint('');
    if (typeof window !== 'undefined' && window.__tutorial && window.__tutorial.active) this.rateHold = 120000;
    sndWhoosh(1);
    haptic([16, 30, 24]);
    fx.shake(0.035, 0.22);
    fx.whoosh(dir);
    this.confetti.burst(TABLE_SPOT.pkg.x, 0.55, TABLE_SPOT.pkg.z, 150);
    const i = this.pkgSlot, x1 = dir * 5;
    this.play(0.45, (e) => {
      _a.copy(TABLE_SPOT.pkg); _a.x = x0 + (x1 - x0) * e;
      this.packages.setClosed(i, _a, -dir * 0.15 * e, 1);
      this.pkgShadow(i, _a.x, _a.z);
    }, () => {
      this.packages.hide(i);
      // t96u: ein Päckchen = der ganze Auftrag. Lohn = alle Seifen + Verpackung (Aufpreis je Seife) + Deko,
      // Bewertung = Mischung + optionale Schleife (+½) + Geduld (±½), gedeckelt bei 5; Trinkgeld bei Perfekt+flink
      const o = this.order, fs = this.stSoaps || [];
      const earned = this.stationPay();
      const bow = this.deco.applied.some((x) => x.group === 'baender');
      const pat = this.patienceInfo();
      const rated = finalRating({ soaps: fs, bow, patience: pat, pay: earned, pack: (this.pkgType && this.pkgType.rateBonus) || 0 });
      const avg = fs.length ? rated.avg : 0;
      const db = this.deco.bonus;
      const hearts = o ? friendState(o.customer).hearts : 0;
      const fTip = friendTipBonus(rated.tip || 0, hearts);
      const rushOk = !!(o && o.kind === 'rush' && pat.t <= pat.tFull);
      const rushBonus = rushOk ? Math.round(12 + earned * 0.15) : 0;
      if (fTip) rated.rows.push({ label: 'Stammkunde', value: `+${fTip} 🪙`, cls: 'good' });
      // SS-37: Laden-Bonus (hergerichtete Projekte) und glatte Schnitte
      const shopBonus = Math.round(earned * shop.bonusPct());
      if (shopBonus) rated.rows.push({ label: 'Laden-Bonus', value: `+${shopBonus} 🪙`, cls: 'good' });
      const cleanN = this.orderClean || 0;
      const cleanBonus = Math.min(12, cleanN);
      if (cleanBonus) rated.rows.push({ label: `Glatte Schnitte ×${cleanN}`, value: `+${cleanBonus} 🪙`, cls: 'good' });
      const cutWish = o && o.cut;
      const cutOk = !!(cutWish && cleanN >= cutWish.need);
      const cutBonus = cutOk ? cutWish.pay : 0;
      if (cutWish) rated.rows.push(cutOk ? { label: '✂ Schnittwunsch', value: `+${cutBonus} 🪙 · +1 Stern`, cls: 'good' } : { label: '✂ Schnittwunsch', value: `nur ${cleanN}/${cutWish.need} glatt`, cls: 'bad' });
      this.orderClean = 0; this.cleanCombo = 0;
      if (rushBonus) rated.rows.push({ label: 'Eil-Bonus', value: `+${rushBonus} 🪙`, cls: 'good' });
      if (o && this.packSample) {
        takeLabSample(this.packSample.key);   // SS-36: erst beim Verschicken aus dem Labor-Vorrat
        recordSample(o.customer, this.packSample.key, { rich: !!(this.packSample.rich || (this.luxPack && this.luxPack.rich)) });
        rated.rows.push({ label: `Probe ${this.packSample.name}`, value: this.packSample.rich || (this.luxPack && this.luxPack.rich) ? 'Großzügige Probe' : 'Kunde merkt sie sich', cls: 'good' });
      }
      if (o && o.lux && o.lux.soap) rememberLastLux(o.customer, o.lux.soap.key);
      else if (o) rememberLastLux(o.customer, null);
      const friend = o ? awardFriendship({ customer: o.customer, order: o, pack: this.pkgType, bow, stars: avg }) : null;
      if (friend && friend.hearts > friend.prevHearts) {
        rated.rows.push({ label: 'Freundschaft', value: `${friend.hearts} von 5 Herzen`, cls: 'good' });
      }
      let giftCoins = 0;
      if (friend && friend.gift) {
        if (friend.gift.coins) giftCoins = friend.gift.coins;
        rated.rows.push({ label: 'Dankeschön', value: friend.gift.pack ? friend.gift.pack.name : `+${giftCoins} 🪙`, cls: 'good' });
        this.pendingGift = friend.gift;
      }
      this.deco.reset(); this.ui.setDeco(0);
      this.additives = []; this.quality = null;
      {
        const total = earned + this.pending + (rated.tip || 0) + fTip + rushBonus + giftCoins + shopBonus + cleanBonus + cutBonus;
        this.lastEarned = total; this.pending = 0;
        const prevCoins = this.coins;
        this.coins += total; save.coins = this.coins;
        const dailyDone = noteShipment({
          perfect: rated.allPerfect, stars: avg, tin: isTinPack(this.pkgType),
          premium: isPremiumPack(this.pkgType), bow, kind: o && o.kind,
          rushOk, earned: earned + (rated.tip || 0) + fTip + rushBonus,
        });
        if (dailyDone && dailyDone.length) {
          this.pendingDaily = (this.pendingDaily || []).concat(dailyDone);
          this.coins = save.coins; // Tagesziel-Münzen aufnehmen
        }
        save.done = save.done + 1;
        if (fs.length) save.addRating(avg);
        if (o) {
          const sv = shop.noteServed({ stars: avg || 3, coins: total, extra: cutOk ? 1 : 0 });
          this.lastServed = { customer: o.customer, stars: avg || 3, coins: total, gained: sv.gained, seed: o.id || 0, rows: rated.rows.slice() };
        }
        this.pendingLevelUp = grantOrderXp({ stars: avg || 3, soaps: Math.max(1, fs.length) });
        if (dailyDone) {
          for (const g of dailyDone) {
            if (g.levelUp && g.levelUp.leveled) {
              if (!this.pendingLevelUp || !this.pendingLevelUp.leveled) this.pendingLevelUp = g.levelUp;
              else this.pendingLevelUp.to = Math.max(this.pendingLevelUp.to, g.levelUp.to);
            }
          }
        }
        if (this.pendingLevelUp && this.pendingLevelUp.leveled) {
          this.pendingLevelUp.newPacks = packagesUnlockedBetween(this.pendingLevelUp.from, this.pendingLevelUp.to);
          this.pendingLevelUp.newLux = luxuryUnlockedBetween(this.pendingLevelUp.from, this.pendingLevelUp.to);
        } else this.pendingLevelUp = null;
        // SS-18/27: die einzige Bewertung der Bestellung – erst jetzt, nach dem Verschicken, mit Aufschlüsselung
        // SS-37: außerhalb des Tutorials bewertet die Kundin im Laden (keine doppelte Karte)
        const inTut = typeof window !== 'undefined' && window.__tutorial && window.__tutorial.active;
        this.quickBack = !!(o && !inTut && typeof window !== 'undefined' && window.__laden);
        if (fs.length && !this.quickBack) this.ui.showRating({
          customer: o && o.customer, avg,
          rows: [...rated.rows, { label: 'Lohn', value: `+${total} 🪙` }],
        });
        this.soapStars = [];
        this.ui.setCoins(prevCoins);
        sndCoins(); haptic(20);
        {
          const W = window.innerWidth, H = window.innerHeight;
          _t.copy(TABLE_SPOT.pkg).project(this.camera);
          fx.coinFly((_t.x + 1) / 2 * W, (1 - _t.y) / 2 * H, Math.min(8, 3 + (total / 25 | 0)), () => this.ui.setCoins(this.coins, true));
        }
        if (!fs.length) this.ui.popup(fs.length > 1 ? `+${total} 🪙 für ${fs.length} Seifen` : db > 0 ? `+${total} 🪙 (Deko +${db})` : `+${total} 🪙`);
        const gifts = giftShapes(save.done);
        if (gifts.length) setTimeout(() => { sndStack(3); this.ui.popup(`Neue Form geschenkt: ${gifts.map((g) => g.name).join(', ')}`); }, 1300);
      }
      this.dropFinished(o); this.stSoaps = []; this.stN = 0;
      // Schale bleibt unsichtbar hinter der Bewertung (kommt in toShelf wieder, wenn die Küche aufgeht)
      this.bowl.visible = false; this.bowlShadow.visible = false;
      this.bowl.scale.set(1, 1, 1); this.bowl.position.y = 0; this.bowlShadow.scale.set(1, 1, 1);
      this.packSample = null; if (this.luxPack) this.luxPack.clear();
      this.packages.reset();
      document.body.classList.remove('table-mode');
      this.inStation = false; this.lidK = 0; this.stStep = null;
      this.shelf.setStation(false); this.ui.station(null);
      // fertiger Zettel verschwindet, ein neuer klappt an seinem Platz herunter
      const ni = this.activeNote;
      this.activeNote = -1;
      if (ni >= 0) {
        this.notes.set(ni, null);
        this.order = null;
        setTimeout(() => this.notes.set(ni, this.newOrder(), { animate: true }), 450);
      }
      this.toChoose();
      this.roomDoneSoon();
    }, (t) => t * t);
  }

  /** Päckchen weggewischt: Münz-Popup kurz zeigen, dann zurück ins Hauptmenü (kein Sprung in die Küche). */
  roomDoneSoon() {
    clearTimeout(this.roomT);
    // SS-18: Bewertungskarte stehen lassen (Antippen = weiter), dann Menü;
    // SS-23: bei Stufenaufstieg folgt die Feier über dem Menü.
    const go = (e) => {
      if (typeof window !== 'undefined' && window.__tutorial && window.__tutorial.active) return;
      clearTimeout(this.roomT);
      removeEventListener('pointerdown', go, true);
      this.ui.showQuality(null);
      const up = this.pendingLevelUp;
      this.pendingLevelUp = null;
      // SS-37: Laden schon offen (z. B. nach dem Tutorial) -> nicht nochmal öffnen, sonst verschluckt der Tipp den Knopf
      if (!(window.__menu && window.__menu.open)) this.onRoomDone && this.onRoomDone();
      // SS-37: Stufenfeier erst nach der Übergabe im Laden (nicht über die Reaktion der Kundin)
      if (up) { if (window.__laden && window.__laden.afterReaction) window.__laden.afterReaction(() => this.ui.showLevelUp(up)); else this.ui.showLevelUp(up); }
    };
    this.roomT = setTimeout(go, this.quickBack ? 1150 : (this.rateHold || 3600));   // rateHold: Test-Hook (langsame Probes)
    setTimeout(() => addEventListener('pointerdown', go, true), 700);
  }

  /** Seifensorte im Regal mit Münzen freischalten (Dialog). */
  offerSort(soap) {
    if (!soap || isSortUnlocked(soap.key)) return;
    const cost = sortPrice(soap.key), lvl = sortLevel(soap.key);
    this.ui.openUnlock(
      { name: soap.name, thumb: soapSpriteUrl(soap.key), cost, bonus: 0 },
      this.coins,
      () => this.buy(cost, 'sort:' + soap.key, () => {
        this.ui.popup(`${soap.name} freigeschaltet`);
        const apo = window.__apothecary;
        if (apo) { apo.refresh(); apo.reveal(soap.key); }
        if (window.__menu && window.__menu.refresh) window.__menu.refresh();
      }),
      { line: `Ab Stufe ${lvl} kostenlos – oder jetzt mit Münzen.`, verb: 'Freischalten' },
    );
  }

  offerLux(soap) {
    if (!soap || soap.unlocked) return;
    const lvl = progressInfo().level;
    if (!luxBuyable(soap, lvl)) {
      this.ui.openUnlock({ name: soap.name, thumb: luxuryThumb(soap, 96, 154), cost: soap.cost, bonus: 0 },
        this.coins, () => false, { line: `Ab Stufe ${soap.minLevel} kaufbar.`, verb: `Ab Stufe ${soap.minLevel}` });
      return;
    }
    this.ui.openUnlock(
      { name: soap.name, thumb: luxuryThumb(soap, 96, 154), cost: soap.cost, bonus: 0 },
      this.coins,
      () => this.buy(soap.cost, LUX_SAVE_PREFIX + soap.key, () => {
        soap.unlocked = true;
        this.ui.popup(`${soap.name} freigeschaltet`);
        const apo = window.__apothecary;
        if (apo && apo.refresh) apo.refresh();
        if (window.__labRoom && window.__labRoom.refresh) window.__labRoom.refresh();
        if (window.__menu && window.__menu.refresh) window.__menu.refresh();
      }),
      { line: 'Für Proben im Paket und teure Anteile in späteren Aufträgen.', verb: 'Freischalten' },
    );
  }

  /**
   * SS-36: eine Charge im Labor herstellen (Münzen weg, LAB_BATCH Proben in den Vorrat).
   * Gibt { ok, why?, stock, coins } zurück; die Animation spielt das Labor selbst.
   */
  labMake(soap) {
    if (!soap || !soap.unlocked) return { ok: false, why: 'locked' };
    if (!labRoom(soap.key)) return { ok: false, why: 'full', stock: labStock(soap.key) };
    if (this.coins < soap.makeCost) return { ok: false, why: 'coins', coins: this.coins };
    this.coins -= soap.makeCost; save.coins = this.coins; this.ui.setCoins(this.coins);
    const stock = addLabSamples(soap.key, LAB_BATCH);
    return { ok: true, stock, coins: this.coins };
  }

  /** Test-Hook: Versand-Abschluss (XP, Bewertung, Stufenfeier) ohne ganzes Packen. */
  debugFinishOrder({ stars = 5, pay = 70, soaps = 1 } = {}) {
    if (!isDebug()) return null;
    const avg = Math.max(1, Math.min(5, +stars || 5));
    this.coins += pay; save.coins = this.coins;
    save.done = save.done + 1;
    save.addRating(avg);
    this.pendingLevelUp = grantOrderXp({ stars: avg, soaps });
    if (!this.pendingLevelUp.leveled) this.pendingLevelUp = null;
    this.ui.showRating({
      customer: 'Probe', avg,
      rows: [
        { label: 'Seife', value: 'Testauftrag', cls: 'good' },
        { label: 'Lohn', value: `+${pay} 🪙` },
      ],
    });
    this.ui.setCoins(this.coins, true);
    this.roomDoneSoon();
    return { pending: this.pendingLevelUp };
  }

  // ---------- pro Frame ----------
  /**
   * Bühne freihalten: Ist die Bestell-/Hinweis-Leiste unten so hoch, dass sie in die Schale ragen würde,
   * rutscht das Bild (Kamera-Ausschnitt) sanft nach oben. DOM wird nur alle 0,25 s gelesen.
   */
  updateViewShift(dt) {
    const st = this.state;
    this.vsT = (this.vsT || 0) - dt;
    if (this.vsT <= 0 && !this.drag) {           // beim Ziehen von Deko steht das Bild still
      this.vsT = 0.12;
      let need = 0;
      const H = window.innerHeight, vs = this.viewShift || 0;
      const work = ((st === 'shelf' || st === 'cutting' || st === 'oven' || st === 'flying' || st === 'between' || st === 'stocking') && this.bowl.visible)
        || ((st === 'pickSoap' || st === 'decorFill' || st === 'packed' || (this.inStation && st !== 'sending')) && this.pkgSlot >= 0);
      const present = !work && st === 'unmolded' && this.bar && this.bar.visible;
      if (work) {
        // unterster Punkt von Schale/Päckchen/Deckel (ohne Verschiebung) muss über der Leiste unten bleiben
        const dockTop = document.getElementById('dock').getBoundingClientRect().top;
        let low = -1e9;
        for (const r of this.focusRects()) low = Math.max(low, r.y1 + vs);
        // am Päckchen gleich Platz für das „+N Deko“-Schild lassen, damit das Bild später nicht nachrutscht
        const reserve = (st === 'pickSoap' || st === 'decorFill' || st === 'packed') ? 30 : this.inStation ? 8 : 0;
        need = Math.max(0, low + 10 + reserve - dockTop);
      } else if (present) {
        // Präsentation: fertige Seife vollständig über Wunschkarte, Hinweis und Knopf halten
        const dock = document.getElementById('dock');
        const uiTop = dock ? dock.getBoundingClientRect().top : H;
        let low = -1e9;
        for (const r of this.focusRects()) if (r.name === 'seife') low = Math.max(low, r.y1 + vs);
        need = Math.max(0, low + 16 - uiTop);
      }
      // während der Arbeit nur nachgeben, nie zurückspringen (kein Pendeln bei wechselnden Hinweisen / Drehen)
      // Kamera-Modus gewechselt (Nahaufnahme <-> normal): Merkwert neu beginnen
      const mode = this.zoomTarget ? 1 : 0;
      if (mode !== this.vsMode) { this.vsMode = mode; this.vsKeep = 0; }
      this.vsKeep = (work || present) ? Math.max(this.vsKeep || 0, need) : 0;
      this.viewShiftTarget = Math.min(this.vsKeep, H * (present ? 0.34 : (mode ? 0.16 : 0.12)));
    }
    const prev = this.viewShift || 0;
    this.viewShift = damp(prev, this.viewShiftTarget || 0, 10, dt);
    if (Math.abs(this.viewShift) >= 0.3) this.camera.setViewOffset(window.innerWidth, window.innerHeight, 0, this.viewShift, window.innerWidth, window.innerHeight);
    else if (this.camera.view && this.camera.view.enabled) this.camera.clearViewOffset();
  }

  update(dt, time) {
    this.now = time;
    this.tickPatience(dt);
    this.updateRigAndCamera(dt);
    this.updateViewShift(dt);
    this.shelf.update(dt, time, this.state === 'shelf' && this.stocked && !this.inStation ? this.nextShelfSlot() : -1);
    this.notes.update(dt, time, this.state === 'choose');
    // schwebende Deko folgt dem Finger (geglättet) und schaukelt leicht
    if (this.drag) {
      this.dragTarget(_dragTarget);
      _dragPos.lerp(_dragTarget, 1 - Math.exp(-16 * dt));
      this.deco.moveHand(_dragPos, time);
    }
    this.deco.update(dt);
    if (this.luxPack) this.luxPack.update(dt);
    if (this._sampleFinishIn != null) {
      this._sampleFinishIn -= dt;
      if (this._sampleFinishIn <= 0) { this._sampleFinishIn = null; this.endSampleCut(false); }
    }
    let pb = -1;
    if (this.state === 'pickPkg') pb = 0;   // Standard-Päckchen hüpft
    this.packages.update(time, pb);
    // Seifen im Regal wippen leicht, solange man sie antippen soll (schon verpackte bleiben in der Schachtel)
    if (this.inStation && this.state === 'station' && this.stStep === 'box' && !this.anims.length) {
      this.stSoaps.forEach((f, j) => {
        if (!f || f.inBox || !f.home) return;
        const tt = time - j * 0.18;
        f.mesh.position.y = f.home.y + Math.sin(tt * 2.2) * 0.03;
      });
    }
    if (this.state === 'pickSoap') this.bar.position.y = this.barBaseY + Math.max(0, Math.sin(time * 5)) * 0.05 * (Math.sin(time * 2.5) > 0 ? 1 : 0);
    if (this.state === 'decorFill' && !this.deco.busy) this.updateLidHint(time);
    if (this.anims.length) this.runAnims(dt);
    if (this.state === 'cutting' || this.state === 'zen' || this.sampleCutting) this.updateCutting(dt);
    else if (this.state === 'oven') this.updateOven(dt);
    else if (this.state === 'unmolded') this.updateBar(dt, time);
  }

  /**
   * Schneiden wie Brot: Das Messer steht hinter der vordersten Scheibe. Hin-und-her-Wischen
   * treibt es nach unten, die Würfel der Scheibe lösen sich dabei von oben nach unten.
   * Unten angekommen ist die Scheibe fertig, das Messer fährt hoch zur nächsten Scheibe dahinter.
   */
  /**
   * Schneiden: Das Messer steht an seinem Platz und folgt dem Finger 1:1 senkrecht (runter UND hoch).
   * Nur die Abwärtsbewegung schneidet: Fortschritt der Scheibe = tiefste erreichte Messerposition.
   * Unten angekommen ist die Scheibe ab; Messer fährt hoch und eine Scheibe nach hinten.
   * Loslassen mittendrin: Messer gleitet zurück nach oben, das Angeschnittene bleibt angeschnitten.
   */
  updateCutting(dt) {
    const inp = this.input;
    this._cutClock = (this._cutClock || 0) + dt;
    // SS-37: Finger mitten in der Scheibe abgesetzt -> kein „glatter Schnitt“
    const ac = this._autoCut;   // Test-Hook: ein kompletter Schneidezug über die echte Logik
    if (!inp.down && !ac && this.sliceProgress > 0 && this.sliceProgress < 1 && !this.returning) this._sliceLift = true;
    // Ruhelage: auch die vorauseilende (linke) Seite der Schneide steht knapp über der Seife
    const top = this.block.topY, height = top - this.block.bottomY, rest = top + 0.06 + SKEW_RISE;
    if (!inp.down) this.cutHeld = false;
    let follow = false;
    if (inp.down && this.cutHeld !== 'stale' && !this.returning) {
      // Schnittebene liegt in Block-Koordinaten (Seife ist gekippt): Ebene in die Welt, Treffer zurück
      _plane.normal.set(0, 0, 1); _plane.constant = -this.knifeZ;
      _plane.applyMatrix4(this.rig.inner.matrixWorld);
      _invM.copy(this.rig.inner.matrixWorld).invert();
      // Griffpunkt = Aufsetzpunkt des Fingers (nicht erst die Lage im nächsten Bild): das Messer springt
      // nicht zum Finger, sondern bewegt sich ab da exakt mit ihm
      if (!this.cutHeld) {
        const fresh = inp.seq !== this.grabSeq;   // neu aufgesetzt: ab dem Aufsetzpunkt; Finger blieb liegen: ab jetzt
        if (fresh ? this.planeY(inp.downX, inp.downY) : this.planeY(inp.x, inp.y)) { this.cutHeld = true; this.cutGrab = this.knifeY - _hit.y; this.grabSeq = inp.seq; }
      }
      if (this.cutHeld === true && this.planeY(inp.x, inp.y)) {
        this.knifeTargetY = THREE.MathUtils.clamp(_hit.y + this.cutGrab, top - height, top + 0.55 + SKEW_RISE);
        follow = true;
      }
    }
    if (ac) {
      if (this.returning) this._autoCut = null;
      else {
        ac.t += dt;
        const k = Math.min(1, ac.t / ac.dur);
        this.knifeTargetY = rest + (top - height - 0.02 - rest) * k;
        follow = true;
        if (k >= 1) this._autoCut = null;
      }
    }
    const prevY = this.knifeY;
    if (this.returning) {
      // automatisch hochfahren und eine Scheibe nach hinten wechseln
      this.knifeY = damp(this.knifeY, rest, CUT.returnSpeed, dt);
      this.knifeZ = damp(this.knifeZ, this.block.cutZ, CUT.returnSpeed, dt);
      if (rest - this.knifeY < 0.02) { this.returning = false; this.sliceProgress = 0; this.cutRaw = -1; this.cutHeld = inp.down ? false : this.cutHeld; }
    } else {
      // 1:1 dem Finger nach; ohne Finger gleitet es sanft zurück nach oben
      this.knifeY = follow ? this.knifeTargetY : damp(this.knifeY, rest, 7, dt);
      this.knifeZ = damp(this.knifeZ, this.block.cutZ, 16, dt);
      if (this.block.active && follow && this.knifeY < prevY - 1e-4) {
        // nur abwärts: Tiefe der Schneide in der Seife = Fortschritt (hoch schneidet nicht)
        // Tiefe an der hinteren Seite = Fortschritt; die Spitze links ist um lead voraus und löst schon vorher
        const lead = SKEW_RISE / height;
        const raw = Math.min(1, (top - this.knifeY) / height);
        if (raw > (this.cutRaw ?? -1)) {
          if ((this.cutRaw ?? -1) <= 0 && raw > 0 && !(this.sliceProgress > 0)) { this._sliceT0 = this._cutClock; this._sliceLift = false; }
          this.cutRaw = raw;
          const depth = Math.max(0, raw);
          this.sliceProgress = depth >= 0.985 ? 1 : Math.max(this.sliceProgress, depth);
          const n = this.block.cutTo(this.sliceProgress >= 1 ? 1 : raw, this.onCube, lead);
          if (n) this.cutFeel(false);
          if (this.sliceProgress >= 1) this.completeSlice();
        }
      }
    }
    // Messer neigt sich kaum: ruhige, gerade Führung
    this.knifeTilt = damp(this.knifeTilt, 0, 10, dt);
    if (!this.sampleCutting) this.refreshMix();   // Mischungs-Balken live (DOM nur bei Änderung)
    // Messer (Ursprung bei KNIFE_X) um die Schräge gedreht; knifeY ist die Schneide an der hinteren Spalte
    poseKnife(this.knife, this.knifeY, this.knifeZ, this.knifeTilt);
    this.knifeVy = dt > 0 ? (this.knifeY - prevY) / dt : 0;   // für die Würfel auf der Klinge (Block-y/s)
  }

  /** Finger (NDC) -> Punkt auf der Schnittebene in Block-Koordinaten (_hit). Ebene/Inverse vorher setzen. */
  planeY(x, y) {
    _ndc.set(x, y);
    _ray.setFromCamera(_ndc, this.camera);
    if (!_ray.ray.intersectPlane(_plane, _hit)) return false;
    _hit.applyMatrix4(_invM);
    return true;
  }

  /** Kipp-Gestell, Rutsche für die Würfel und Kamera (Nahaufnahme beim Schneiden). Pro Frame, ohne Allokation. */
  updateRigAndCamera(dt) {
    const on = ((this.state === 'cutting' || this.state === 'zen' || this.sampleCutting) && this.block && this.block.mesh.visible);
    this.rig.update(dt, on);
    // Rutsche: aktuelle Schnittfläche/Stufe in Block-Koordinaten an die Würfel-Physik geben
    const sl = this.loose.slope;
    syncSlope(this.loose, this.rig, this.block, { on: on && !this.returning && this.knife.visible && !this._sampleDrop, y: this.knifeY, z: this.knifeZ, vy: this.knifeVy });
    sndSlide(sl.on ? this.loose.slideN : 0);
    // Kamera: weich (smootherstep) zur Nahaufnahme und zurück
    const target = on ? 1 : 0;
    this.zoomTarget = target;
    if (this.zoomT !== target) this.zoomT = target > this.zoomT ? Math.min(1, this.zoomT + dt / ZOOM_TIME) : Math.max(0, this.zoomT - dt / ZOOM_TIME);
    const e = smoother(this.zoomT);
    if (this.sampleCutting) this._sampleCamActive = true;
    else if (this.zoomT <= 0) this._sampleCamActive = false;
    // SS-15 Geschenktheke: eigene Kamera auf Schachtel + Regal
    const sOn = this.inStation ? 1 : 0;
    if (this.stT !== sOn) this.stT = sOn > (this.stT || 0) ? Math.min(1, (this.stT || 0) + dt / ZOOM_TIME) : Math.max(0, this.stT - dt / ZOOM_TIME);
    const se = smoother(this.stT || 0);
    if (e === this.zoomE && se === this.stE && this.camVersion === this.camBase.version && !this._sampleCamActive) return;
    this.zoomE = e; this.stE = se;
    if (this.camVersion !== this.camBase.version) { this.camVersion = this.camBase.version; this.computeClose(); }
    const c = this.camera, B = this.camBase;
    if (this._sampleCamActive) {
      c.position.lerpVectors(this.stPos, this.samplePos, e);
      _a.lerpVectors(this.stLook, this.sampleLook, e);
    } else {
      c.position.lerpVectors(B.pos, this.closePos, e);
      _a.lerpVectors(B.look, this.closeLook, e);
      if (se > 0) { c.position.lerp(this.stPos, se); _a.lerp(this.stLook, se); }
    }
    c.lookAt(_a);
    c.updateMatrixWorld();
  }

  /** Nahaufnahme: gleiche Blickrichtung wie sonst, Abstand so, dass Seife + Messer groß, aber ganz im Bild sind. */
  computeClose() {
    const c = this.camera, B = this.camBase;
    this.rig.fullTiltCenter(this.closeLook, -0.1);
    this.closeLook.y += CUT_CAM.lookDy;
    // SS-14 Blick von etwas steiler oben; SS-24 näher (fitW/H), Seife + Messer + Schale füllen das Bild.
    _camDir.copy(CUT_CAM.dir);
    const vf = THREE.MathUtils.degToRad(c.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * c.aspect);
    const dist = Math.max(CUT_CAM.fitW / 2 / Math.tan(hf / 2), CUT_CAM.fitH / 2 / Math.tan(vf / 2));
    this.closePos.copy(this.closeLook).addScaledVector(_camDir, dist);
    // Geschenktheke: Blick auf die Schachtel, Bogenregal darüber im Bild
    const S = STATION_CAM;
    const P = TABLE_SPOT.pkg;
    const nS = this.stN || 1, fitW = nS > 1 ? Math.max(S.fitW, MULTI[nS].w + 1.2) : S.fitW;
    // Sammel-Schachteln: mittig, Blick etwas höher (höhere Schachtel + schwebende Seifen ganz im Bild, über der Wunschkarte)
    this.stLook.set(P.x, TABLE_Y + S.ly, P.z + S.lz);
    _camDir.set(...S.dir).normalize();
    const d2 = Math.max(fitW / 2 / Math.tan(hf / 2), S.fitH * (fitW / S.fitW) / 2 / Math.tan(vf / 2));
    this.stPos.copy(this.stLook).addScaledVector(_camDir, d2);
    // Probe-Nahaufnahme: Seife über der Schachtel, Karton bleibt im Bild
    this.rig.fullTiltCenter(this.sampleLook, 0);
    const lift = this.sampleBoxLift || 0;
    _b.set(P.x, P.y + lift + 0.18, P.z);
    this.sampleLook.lerp(_b, 0.34);
    this.sampleLook.y += SAMPLE_CAM.lookDy;
    _camDir.copy(SAMPLE_CAM.dir);
    const d3 = Math.max(SAMPLE_CAM.fitW / 2 / Math.tan(hf / 2), SAMPLE_CAM.fitH / 2 / Math.tan(vf / 2));
    this.samplePos.copy(this.sampleLook).addScaledVector(_camDir, d3);
  }

  /** Schnitt-Feeling: knackiger Ton, Vibration, Staub, leichtes Wackeln. */
  cutFeel(strong) {
    sndCut();
    haptic(strong ? 12 : 5);
    fx.shake(strong ? 0.02 : 0.01, strong ? 0.11 : 0.07);
    const s = this.block && this.block.soap, c = (s && s.base) || [1, 0.55, 0.7];
    if (this.knife) this.knife.getWorldPosition(_t);
    else _t.set(0, 0.9, 0.2);
    fx.dust(_t.x, _t.y, _t.z, c, strong ? 26 : 14);
  }

  completeSlice() {
    const done = this.block.finishSlice(this.onCube);
    this.slicesCut++;
    this.cutFeel(true);
    if (this.sampleCutting) {
      if (this.luxPack && this.luxPack.noteSlice) this.luxPack.noteSlice();
      const s = this.packSample;
      if (this.luxPack && this.luxPack.done) {
        if (s) this.ui.popup(`Probe ${s.name} liegt bei`);
        this.returning = false;
        this.knife.visible = false;
        this._sampleDrop = true;
        this._sampleFinishIn = 1.2;
        this.stationUI();
      } else {
        this.ui.popup('Noch eine Scheibe');
        this.returning = true;
        this.stationUI();
      }
      return;
    }
    if (this.state === 'zen') { this.zenSlice(done); return; }
    if (this.slicesCut === 1) this.ui.hint('');
    // SS-37: glatter Schnitt = ein einziger, zügiger Zug ohne Absetzen. Serien klingen höher und bringen Trinkgeld.
    const dur = this._cutClock - (this._sliceT0 ?? this._cutClock);
    const clean = !this._sliceLift && dur > 0.04 && dur <= 0.85;
    if (clean) {
      this.cleanCombo = (this.cleanCombo || 0) + 1; this.orderClean = (this.orderClean || 0) + 1;
      sndCombo(this.cleanCombo);
      const cw = this.order && this.order.cut;
      if (cw && this.orderClean <= cw.need) {
        if (this.orderClean === cw.need) { this.ui.popup('Schnittwunsch erfüllt! ✂'); try { sndStack(4); } catch { /* */ } if (this.knife) { this.knife.getWorldPosition(_t); fx.dust(_t.x, _t.y, _t.z, [1, 0.85, 0.5], 28); } }
        else this.ui.popup(`Glatt ${this.orderClean}/${cw.need}`);
      } else if (this.cleanCombo >= 2) {
        this.ui.popup(this.cleanCombo >= 5 ? `Messerkunst! ×${this.cleanCombo}` : `Glatter Schnitt ×${this.cleanCombo}`);
        if (this.knife) { this.knife.getWorldPosition(_t); fx.dust(_t.x, _t.y, _t.z, [1, 0.92, 0.6], 10 + this.cleanCombo * 3); }
      } else if (this.slicesCut % 2 === 0 || done) this.ui.popup();
    } else {
      const cw = this.order && this.order.cut;
      if (cw && (this.orderClean || 0) < cw.need) this.ui.popup('Abgesetzt – zählt nicht');
      else if ((this.cleanCombo || 0) >= 3) this.ui.popup('Serie vorbei');
      this.cleanCombo = 0;
      if (this.slicesCut % 2 === 0 || done) this.ui.popup();
    }
    this._sliceLift = false;
    if (done) { this.stopCutting(); return; }
    this.returning = true;
  }

  updateOven(dt) {
    this.ovenT += dt / OVEN_SECONDS;
    const t = Math.min(1, this.ovenT);
    const e = t * t * (3 - 2 * t);
    this.loose.melt(e);
    // flüssige Seife steigt, Schalenwand ist kegelförmig -> Radius wächst mit der Höhe
    const h = this.fill * e;
    const r = BOWL.floorR + h * (BOWL.rimR - BOWL.floorR) / BOWL.height;
    this.liquid.scale.set(r - 0.01, Math.max(0.001, h), r - 0.01);
    this.liquid.position.y = h / 2;
    this.ovenLight.intensity = Math.sin(Math.min(1, t * 1.2) * Math.PI) * 3;
    this.bg.copy(this.bgBase).lerp(this.bgHot, Math.sin(t * Math.PI) * 0.8);
    if (t >= 1) this.toReveal();
  }

  /** Präsentation: fertige Seife steigt in die Bildmitte, Licht + Funkeln, mit dem Finger drehbar. */
  updateBar(dt, time) {
    this.barT = Math.min(1, this.barT + dt * 1.3);
    const e = 1 - Math.pow(1 - this.barT, 3);
    const s = 0.6 + 0.65 * e + Math.sin(this.barT * Math.PI) * 0.08;
    this.bar.scale.set(s, s, s);
    const y = 0.25 + e * PRESENT_LIFT + Math.sin(time * 1.6) * 0.025 * e;
    this.bar.position.set(0, y, 0.1);
    const sc = this.showcase;
    sc.update(dt, time, 0, y, 0.1);
    this.bar.rotation.set(sc.pitch * e, sc.yaw, 0, 'YXZ');
  }
}
