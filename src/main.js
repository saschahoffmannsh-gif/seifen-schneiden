import { LUXURY_SOAPS } from './luxury.js';
import { barsNeeded, makeOrder, orderSorts } from './orders.js';
import { SHELF_SOAP_LIST } from './soaps.js';
import * as progress from './progress.js';
import * as challenge from './challenge.js';
import * as customers from './customers.js';
import * as daily from './daily.js';
import './sound.js';   // zuerst: Ton an/aus (vor dem ersten AudioContext)
import { ADDITIVES } from './additives.js';
import { DECO_ITEMS } from './decoItems.js';
// Einstieg: baut alles zusammen und startet die Hauptschleife.
import * as THREE from 'three';
import './style.css';
import './theme.css';   // Casual-Comic-Look (Runde 14)
import './laden.css';   // SS-37 Laden „Schaumkrone“
import { createScene } from './scene.js';
import { SoapBlock } from './soapBlock.js';
import { LooseCubes } from './looseCubes.js';
import { createKnife } from './knife.js';
import { Confetti } from './confetti.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';
import { createMenu } from './menu.js';
import { Game } from './game.js';
import { ShelfSoaps } from './shelfSoaps.js';
import { Packages } from './packages.js';
import { BOWL } from './config.js';
import { unlockAudio, sndTick, sndPop } from './audio.js';
import { sound } from './sound.js';
import { fx } from './fx.js';
import { tutorial, initTutorial } from './tutorial.js';
import { installDebug } from './debug.js';
import { PHYS } from './config.js';
import { createBlockMaterial, createLooseMaterial } from './soapMaterial.js';

const canvas = document.getElementById('scene');
const view = createScene(canvas);
const ui = createUI();
const input = createInput(canvas, unlockAudio);
document.addEventListener('pointerdown', unlockAudio, { once: true });
// weicher Knopf-Plopp für alle UI-Knöpfe (deaktivierte bleiben still)
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest && e.target.closest('.btn, .round-btn, .x-btn, .tab, .switch, .pkg-card, .tile');
  if (b && !b.disabled) sndPop(b.classList.contains('pkg-card') || b.classList.contains('tab') ? 0.6 : 1);
});

// Block: unterteilte Würfel (damit die Rundung im Shader weich wird).
// Geometrien/Materialien werden genau einmal erzeugt.
const blockGeo = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
// lose Würfel sind sehr klein -> einfache Box (24 Vertices), damit auch 10 000 Stück billig bleiben
const looseGeo = new THREE.BoxGeometry(1, 1, 1);
const block = new SoapBlock(view.scene, blockGeo, createBlockMaterial());
const loose = new LooseCubes(view.scene, looseGeo, createLooseMaterial());
loose.onLand = sndTick;
const confetti = new Confetti(view.scene);
const shelfSoaps = new ShelfSoaps(view.scene);
const packages = new Packages(view.scene);
const game = new Game(view, ui, input, block, loose, createKnife(), confetti, shelfSoaps, packages);
fx.init(view.scene, view.camera);

// Bestell-Zettel unter die Schale legen: Unterkante der Schale auf den Bildschirm projizieren
// (nur beim Start und bei Größenänderung, nicht pro Frame)
const _bp = new THREE.Vector3();
function layoutUI() {
  view.camera.updateMatrixWorld();
  let low = -1;
  for (const [y, r] of [[-0.07, BOWL.floorR + 0.02], [BOWL.height + 0.035, BOWL.rimR + 0.06]]) {
    _bp.set(0, y, r).project(view.camera);
    low = Math.max(low, (1 - _bp.y) / 2 * window.innerHeight);
  }
  document.documentElement.style.setProperty('--bowl-bottom', `${Math.round(low)}px`);
  document.body.classList.toggle('landscape', window.innerWidth > window.innerHeight * 1.15);
}
layoutUI();
window.addEventListener('resize', layoutUI);
window.__game = game; // Tutorial und Menü (auch in Produktion)
window.__fx = fx;
window.__menu = createMenu({
  getCoins: () => game.coins,
  // Bestellungen-Ansicht: echte Aufträge vom Brett; annehmen wie über den Zettel
  board: () => ({ orders: game.notes.orders, active: game.order, canAccept: game.canPickOrder, accept: (i) => game.acceptOrder(i) }),
  // t95u Räume: Hauptmenü-Kacheln navigieren selbst; nach einem Raum-Schritt kommt das Spiel hierher zurück
  rooms: { packReady: () => game.packReady, packCount: () => game.packCount, enterPack: () => game.enterStation(), enterKitchen: () => game.enterKitchen(),
    // Ablauf: Bestellungen -> Menü -> Seifenregal (Seifen antippen) -> direkt Küche
    needsSoaps: () => game.needsSoaps,
    needsOrder: () => game.state === 'choose' && !game.order,
    orderInfo: () => (game.order ? { customer: game.order.customer, stocked: game.stocked } : null),
    takeSoaps: () => game.takeSoaps(),
    offerSort: (soap) => game.offerSort(soap),
    offerLux: (soap) => game.offerLux(soap),
    labMake: (soap) => game.labMake(soap),
    shelfContents: () => {
      if (game.needsSoaps) {
        const o = game.order, bars = barsNeeded(o);
        return {
          items: SHELF_SOAP_LIST.map((soap) => ({ soap, pieces: 1 })),
          caption: `Seifen für ${o.customer} wählen`,
          pick: { need: orderSorts(o).map((s) => s.id), bars: Object.fromEntries([...bars].map(([id, n]) => [id, n])) },
        };
      }
      const taken = SHELF_SOAP_LIST.map((soap) => { const s = game.supply.get(soap.id); return s && s.pieces > 0 ? { soap, pieces: s.pieces } : null; }).filter(Boolean);
      if (taken.length) return { items: taken, caption: 'Dein Vorrat für den Auftrag' };
      return { items: SHELF_SOAP_LIST.map((soap) => ({ soap, pieces: 2 })), caption: 'Die Sorten der Manufaktur' };
    } },
});
game.onRoomDone = () => window.__menu.show();
// SS-37: Küche fertig -> direkt an die Geschenktheke (kein Menü-Umweg)
game.onKitchenDone = () => { if (!game.enterStation()) window.__menu.show(); };
window.__tutorial = tutorial;
initTutorial();
installDebug({
  __sound: sound,
  __fx: fx,
  __audio: { unlockAudio },
  __barsNeeded: barsNeeded,
  __makeOrder: makeOrder,
  __progress: progress,
  __challenge: challenge,
  __decoItems: DECO_ITEMS,
  __additives: ADDITIVES,
  __customers: customers,
  __daily: daily,
  __luxury: { LUXURY_SOAPS },
});

// FPS-Anzeige mit ?fps=1
const showFps = new URLSearchParams(location.search).get('fps') === '1';
ui.showFps(showFps);
let fpsFrames = 0, fpsTime = 0, worst = 0;

// Hauptschleife: Delta-Time (begrenzt) + fester Physik-Zeitschritt
let last = performance.now(), acc = 0, time = 0, frameErrs = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;        // nach Tab-Wechsel o. Ä. keine Riesensprünge
  if (dt < 0) dt = 0;
  time += dt;

  // SS-38: ein Fehler im Bild darf die Schleife nicht stoppen; bei Dauerfehler die Rettung zeigen
  try { game.update(dt, time); frameErrs = 0; } catch (e) { if (++frameErrs === 1) console.error(e); if (frameErrs > 90 && window.__rescue) window.__rescue(e && e.message); }

  acc += dt;
  let steps = 0;
  while (acc >= PHYS.step && steps < PHYS.maxSteps) { loose.step(PHYS.step); acc -= PHYS.step; steps++; }
  if (steps === PHYS.maxSteps) acc = 0;
  loose.flush();
  confetti.update(dt);
  fx.update(dt, view.camera);

  if (!ui.sceneCovered() && !(window.__menu && window.__menu.covers())) view.renderer.render(view.scene, view.camera);   // Schrank im Vollbild: Szene sparen

  if (showFps) {
    fpsFrames++; fpsTime += dt; worst = Math.max(worst, dt);
    if (fpsTime >= 0.5) {
      const info = view.renderer.info.render;
      ui.setFps(`${Math.round(fpsFrames / fpsTime)} FPS\nmax ${(worst * 1000).toFixed(1)} ms\ncalls ${info.calls}\nfliegend ${loose.activeCount}\nWürfel ${loose.used}`);
      fpsFrames = 0; fpsTime = 0; worst = 0;
    }
  }
}
requestAnimationFrame(frame);
if (window.__booted) window.__booted();   // SS-38: Start geschafft

// PWA: Service Worker nur im Produktions-Build, nicht im Vite-Dev-Server.
// Neues Deploy schreibt ein neues sw.js (Versions-Hash) – der alte Cache wird beim Aktivieren verworfen.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = new URL('sw.js', document.baseURI);
    const scope = new URL('./', document.baseURI).href;
    navigator.serviceWorker.register(swUrl, { scope }).catch(() => {});
  });
}
