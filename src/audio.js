// Leise, natürliche Foley-Geräusche, komplett prozedural über WebAudio (keine Audiodateien):
// gefiltertes Rauschen + kurze Resonanzen (Holz, Karton, Keramik, Metall). Keine Synth-Pieptöne.
// Alles läuft über einen gemeinsamen Bus (sanfter Tiefpass + Kompressor) in ctx.destination –
// der Ton-Schalter (sound.js) sitzt dahinter und schaltet damit alles stumm.
import { sound, onSoundChange } from './sound.js';

let ctx = null, bus = null, bright = null, noiseBuf = null;

/** Muss aus einer Nutzer-Geste heraus aufgerufen werden (iOS-Regel). */
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  init(new AC());
}

function init(c) {
  ctx = c;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500; lp.Q.value = 0.5;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -26; comp.knee.value = 16; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
  const out = ctx.createGain(); out.gain.value = 0.8;
  lp.connect(comp); comp.connect(out); out.connect(ctx.destination);
  bus = lp;
  // heller Zweig für Metall (Münzen): gleiche Dynamik, aber Höhen bis ~12 kHz
  const lpB = ctx.createBiquadFilter(); lpB.type = 'lowpass'; lpB.frequency.value = 12000; lpB.Q.value = 0.5;
  lpB.connect(comp); bright = lpB;
  // 2 s weißes Rauschen, wird mit zufälligem Startpunkt für alle Geräusche wiederverwendet
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  rain = null; slide = null; slideQuiet = 0; voices.length = 0; lastGrain = -1; lastCut = -1; rate = 0; rateT = 0;
  syncMusic();
}

/** Nur für Tests/Aufnahmen: eigenen (z. B. Offline-)Kontext verwenden. */
export function _useAudioContext(c) { init(c); }

const rnd = (a, b) => a + Math.random() * (b - a);

/** Gefiltertes Rauschen mit weicher Hüllkurve (Anstieg a, Abklingen d). */
function noise({ t = 0, type = 'bandpass', f = 800, q = 0.8, f2 = 0, gain = 0.1, a = 0.004, d = 0.08, lp = 0 }) {
  const t0 = ctx.currentTime + t;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gain * rnd(0.85, 1.1), t0 + a);   // leichte Variation
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d * rnd(0.9, 1.12));
  let node = fl;
  src.connect(fl);
  if (lp) { const l2 = ctx.createBiquadFilter(); l2.type = 'lowpass'; l2.frequency.value = lp; fl.connect(l2); node = l2; }
  node.connect(g); g.connect(bus);
  src.start(t0, Math.random() * 1.6); src.stop(t0 + a + d + 0.05);
}

/** Kurze, gedämpfte Resonanzen (Holz/Karton/Keramik/Metall): je Mode eine abklingende Sinusschwingung. */
function modes(list, { t = 0, gain = 0.05, a = 0.002 } = {}) {
  const t0 = ctx.currentTime + t, v = rnd(0.85, 1.1), p = rnd(0.96, 1.04);   // Lautstärke + Tonhöhe je Anschlag leicht variiert
  for (const [f, d, k = 1] of list) {
    const o = ctx.createOscillator(); o.frequency.value = f * p * rnd(0.985, 1.015);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gain * k * v, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + a + d + 0.03);
  }
}

// ---------- Foley ----------
/** Papier: Bestellzettel annehmen – zwei, drei feine Raschel-Körner. */
export function sndPaper() {
  if (!ctx) return;
  const n = 3 + (Math.random() * 2 | 0);
  for (let i = 0; i < n; i++) noise({ t: i * rnd(0.03, 0.06), f: rnd(2000, 3200), q: 1.2, gain: rnd(0.02, 0.04), a: 0.008, d: rnd(0.03, 0.07), lp: 4200 });
  noise({ t: 0, type: 'lowpass', f: 900, gain: 0.02, a: 0.02, d: 0.12 });
}
/** Holz: Schublade auf – kurzes Gleiten, dann ein dumpfes Klopfen. */
export function sndDrawer() {
  if (!ctx) return;
  noise({ type: 'bandpass', f: 520, f2: 950, q: 0.9, gain: 0.04, a: 0.05, d: 0.13 });   // Holz gleitet
  sndWood(0.16, 0.75);                                                                   // Anschlag
}
/**
 * Zähler am Seifenfach: ein Seifenstück legt sich weich auf das vorige (wachsig, gedämpft, kein Piepen).
 * k = neuer Zählerstand (jedes weitere Stück minimal heller); up = false: Stück zurück in die Schublade (dunkler, leiser).
 */
export function sndStack(k = 1, up = true) {
  if (!ctx) return;
  const f = up ? 1 + Math.min(4, Math.max(0, k - 2)) * 0.045 : 0.82;
  noise({ type: 'lowpass', f: 1500 * f, gain: up ? 0.032 : 0.022, a: 0.002, d: 0.045 });                 // Auflegen
  noise({ t: 0.012, type: 'bandpass', f: 2600 * f, q: 1.4, gain: up ? 0.008 : 0.005, a: 0.002, d: 0.02 }); // feines Kratzen der Kante
  modes([[300 * f, 0.07], [540 * f, 0.05, 0.5], [930 * f, 0.03, 0.22]], { gain: up ? 0.02 : 0.014, a: 0.003 });  // Holzboden der Schublade
}
/** Holz-Klopfen (Seifen aufs Brett, Ton-Schalter). */
export function sndWood(t = 0, k = 1) {
  if (!ctx) return;
  noise({ t, type: 'bandpass', f: 900, q: 0.8, gain: 0.04 * k, a: 0.003, d: 0.03 });
  modes([[330, 0.11], [620, 0.07, 0.55], [1080, 0.045, 0.25]], { t, gain: 0.034 * k, a: 0.003 });
}
/** Weiches Ablegen (Seife auf Tisch / aus der Form): dumpfer, gedämpfter Aufsatz. */
export function sndThump(k = 1) {
  if (!ctx) return;
  noise({ type: 'lowpass', f: 750, gain: 0.07 * k, a: 0.006, d: 0.09 });
  modes([[255, 0.09], [470, 0.06, 0.45]], { gain: 0.03 * k, a: 0.005 });
}
/** Karton: Päckchen setzt auf – hohler, kurzer Klang. */
export function sndCardboard(k = 1, t = 0) {
  if (!ctx) return;
  noise({ t, type: 'lowpass', f: 1000, gain: 0.06 * k, a: 0.004, d: 0.08 });
  modes([[260, 0.1], [510, 0.065, 0.5], [880, 0.04, 0.25]], { t, gain: 0.03 * k, a: 0.004 });
}
/** Karton-Deckel: Luftstoß beim Aufsetzen + Aufsatz. */
export function sndLid() {
  if (!ctx) return;
  noise({ type: 'lowpass', f: 900, f2: 250, gain: 0.04, a: 0.01, d: 0.1 });
  sndCardboard(0.9, 0.015);
}
/** Metalldeckel: Pressen = kurzer heller Clink; Schrauben = kurzes Gewinde, dann Clink. */
function tinClink(t, k = 1, ring = 0.28) {
  const t0 = ctx.currentTime + t;
  noise({ t, type: 'highpass', f: 2400, q: 0.8, gain: 0.03 * k, a: 0.0008, d: 0.012 });
  const f0 = 1180 * (0.97 + Math.random() * 0.06);
  const ratios = [[1, 1], [1.47, 0.62], [2.15, 0.38], [2.92, 0.2]];
  for (const [r, amp] of ratios) {
    const o = ctx.createOscillator(); o.frequency.value = f0 * r;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.03 * k * amp, t0 + 0.0012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.0012 + ring * (0.7 + amp * 0.5));
    o.connect(g); g.connect(bright || bus); o.start(t0); o.stop(t0 + ring + 0.05);
  }
  modes([[620, 0.08], [980, 0.06, 0.5]], { t, gain: 0.012 * k });
}
export function sndMetalTick() {
  if (!ctx) return;
  tinClink(0, 0.28, 0.09);
}
export function sndMetalLid(kind = 'press') {
  if (!ctx) return;
  if (kind === 'screw') {
    noise({ type: 'bandpass', f: 1600, f2: 700, q: 1.1, gain: 0.028, a: 0.012, d: 0.09, lp: 4500 });
    tinClink(0.04, 1, 0.32);
  } else {
    noise({ type: 'lowpass', f: 1400, f2: 400, gain: 0.03, a: 0.004, d: 0.05 });
    tinClink(0, 1.1, 0.3);
  }
}
/** Stoff/Band/Blüten: weiches, kurzes Rascheln. */
export function sndFabric() {
  if (!ctx) return;
  noise({ f: rnd(1400, 2000), q: 0.7, gain: 0.035, a: 0.04, d: 0.14, lp: 3000 });
  noise({ t: 0.07, f: rnd(1100, 1600), q: 0.7, gain: 0.025, a: 0.03, d: 0.1, lp: 3000 });
}
/** Glas/Keramik: kleines Fläschchen wird abgestellt (Zusätze) – leises, kurzes „Tock“. */
export function sndGlass() {
  if (!ctx) return;
  noise({ type: 'highpass', f: 1800, gain: 0.02, a: 0.001, d: 0.012 });
  modes([[1650, 0.16], [2480, 0.11, 0.5], [3900, 0.07, 0.25]], { gain: 0.018 });
}
/** Keramik: Schmelztopf fertig – Deckel wird leise abgesetzt. */
export function sndCeramic() {
  if (!ctx) return;
  noise({ type: 'lowpass', f: 2500, gain: 0.03, a: 0.002, d: 0.02 });
  modes([[820, 0.18], [1330, 0.12, 0.5], [2150, 0.08, 0.25]], { gain: 0.025 });
}
/**
 * Knarrende Holztür (Schrank öffnen): Stick-Slip-Reibung im Scharnier als unregelmäßige
 * Impulsfolge, deren Rate mit der Türbewegung steigt und am Ende abbremst; die Impulse regen
 * gedämpfte Holzresonanzen an (Bandpässe 300–1500 Hz), oben weich begrenzt -> warm, nicht schrill.
 * Vorweg ein leises Klicken des Schnappers.
 */
export function sndCreak() {
  if (!ctx) return;
  const SR = ctx.sampleRate, dur = rnd(0.55, 0.66), n = Math.round(SR * dur);
  const buf = ctx.createBuffer(1, n, SR), d = buf.getChannelData(0);
  const base = rnd(0.9, 1.1);
  let t = 0.03 * SR, k = 0;
  while (t < n) {
    const x = t / n;                                         // 0..1 über die Bewegung
    const env = Math.sin(Math.PI * Math.min(1, x * 1.15)) ** 0.7;
    const rate = base * (26 + 70 * Math.sin(Math.PI * Math.min(1, x * 1.25)) ** 1.4); // Impulse/s
    const amp = (0.55 + 0.45 * env) * env * rnd(0.6, 1);
    const i0 = t | 0;
    for (let j = 0; j < 90 && i0 + j < n; j++) d[i0 + j] += amp * Math.exp(-j / 9) * (j % 2 ? -0.6 : 1) * (0.8 + Math.random() * 0.4);
    t += SR / rate * rnd(0.82, 1.2);                          // unregelmäßig wie echtes Holz
    k++;
  }
  const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rnd(0.96, 1.04);
  const out = ctx.createGain(); out.gain.value = 0.8;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.4;
  const t0 = ctx.currentTime;
  for (const [f, q, g] of [[340, 6, 1], [610, 9, 0.85], [980, 10, 0.55], [1460, 12, 0.3]]) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * rnd(0.95, 1.05); bp.Q.value = q;
    bp.frequency.setValueAtTime(f, t0); bp.frequency.linearRampToValueAtTime(f * 1.06, t0 + dur * 0.6);  // Holz spannt sich
    const gg = ctx.createGain(); gg.gain.value = g;
    src.connect(bp); bp.connect(gg); gg.connect(lp);
  }
  lp.connect(out); out.connect(bus);
  src.start(t0 + 0.04);
  // Schnapper/Scharnier: leiser, kurzer Holzklick vorweg
  noise({ type: 'bandpass', f: 1300, q: 1.4, gain: 0.03, a: 0.001, d: 0.018 });
  modes([[420, 0.05], [890, 0.03, 0.5]], { gain: 0.012 });
}

/**
 * Ein Münz-Anschlag: kurzer Metall-Klick + inharmonische Resonanzen einer dünnen Metallscheibe
 * (je Mode zwei leicht verstimmte Schwinger -> Schwebung/Schimmer), gedämpft durch Kontakt.
 */
const COIN_RATIOS = [[1, 1, 1], [1.505, 0.75, 0.8], [2.08, 0.5, 0.6], [2.76, 0.32, 0.45], [3.58, 0.2, 0.32]];
function coinHit(t, f0, gain, ring) {
  const t0 = ctx.currentTime + t;
  noise({ t, type: 'highpass', f: 3800, q: 0.7, gain: gain * 0.55, a: 0.0008, d: 0.005 });
  for (const [r, k, dk] of COIN_RATIOS) {
    for (const det of [0.9985, 1.0018]) {
      const o = ctx.createOscillator(); o.frequency.value = f0 * r * det;
      const g = ctx.createGain(), d = ring * dk * rnd(0.85, 1.15);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gain * k * 0.5, t0 + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.0015 + d);
      o.connect(g); g.connect(bright); o.start(t0); o.stop(t0 + d + 0.03);
    }
  }
}
/**
 * Münzgeklimper: mehrere Münzen fallen nacheinander in die Kasse und aufeinander –
 * schnelle, unregelmäßige Anschläge, verschiedene Münzgrößen, zuletzt eine Münze, die nachklingt.
 * big = Einnahme (Verkauf, mehr Münzen), sonst Bezahlen (Freischalten/Nachkaufen, weniger).
 */
const COIN_F = [2380, 2860, 3350, 3980];
export function sndCoins(big = true) {
  if (!ctx) return;
  const n = big ? 7 + (Math.random() * 3 | 0) : 4 + (Math.random() * 2 | 0);
  // in die Schale: ein dezenter, tieferer Teller-Klang beim ersten Aufprall
  modes([[880, 0.22], [1420, 0.16, 0.45], [2310, 0.1, 0.25]], { gain: 0.008 });
  let t = 0;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    const f0 = COIN_F[(Math.random() * COIN_F.length) | 0] * rnd(0.97, 1.03);
    const g = 0.016 * rnd(0.6, 1) * (i === 0 ? 1 : 0.85);
    coinHit(t, f0, g, last ? rnd(0.5, 0.7) : rnd(0.14, 0.32));
    if (Math.random() < 0.35 && !last) coinHit(t + rnd(0.008, 0.02), f0 * rnd(1.08, 1.2), g * 0.45, 0.1);   // kurzes Nachprellen
    t += i < 2 ? rnd(0.05, 0.09) : rnd(0.025, 0.075);
  }
}

// ---------- Schneiden + fallende Würfel ----------
// Harte Obergrenze gleichzeitiger Einzelstimmen und Mindestabstand; viele Aufpralle verschmelzen
// zu EINEM durchgehenden, in der Lautstärke modulierten Rieseln (eine Rauschquelle, ein Filter).
const MAX_VOICES = 2;
const voices = [];
let rain = null, rainTimer = 0, lastGrain = -1, lastCut = -1, rate = 0, rateT = 0;

function freeVoice(now, len) {
  for (let i = voices.length - 1; i >= 0; i--) if (voices[i] <= now) voices.splice(i, 1);
  if (voices.length >= MAX_VOICES) return false;
  voices.push(now + len);
  return true;
}

function rainNode() {
  if (rain) return rain;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(bus);
  src.start();
  rain = { src, g };
  return rain;
}

/** Ein Würfel landet: speist das gemeinsame Rieseln; nur selten ein einzelnes, dumpfes Korn. */
export function sndTick() {
  if (!ctx) return;
  const now = ctx.currentTime;
  rate = rate * Math.exp(-(now - rateT) * 3) + 1; rateT = now;      // ~Aufpralle pro 1/3 s
  const r = rainNode();
  const level = 0.03 * (1 - Math.exp(-rate / 10));                   // sättigt: viele Würfel = nicht lauter
  r.g.gain.cancelScheduledValues(now);
  r.g.gain.setTargetAtTime(level, now, 0.025);
  // an die Aufpralle gekoppelt: ohne neuen Aufprall nach ~0.45 s verstummt (-40 dB)
  r.g.gain.setTargetAtTime(0, now + 0.05, 0.075);
  clearTimeout(rainTimer);
  rainTimer = setTimeout(() => { if (rain) { try { rain.src.stop(); } catch { /* schon gestoppt */ } rain = null; } }, 700);
  // einzelnes Korn nur bei wenig Betrieb, mit Mindestabstand und Stimmenlimit
  if (rate < 6 && now - lastGrain > 0.09 && freeVoice(now, 0.07)) {
    lastGrain = now;
    noise({ type: 'bandpass', f: rnd(450, 800), q: 1.2, gain: 0.03, a: 0.004, d: rnd(0.04, 0.06), lp: 1200 });
  }
}

/**
 * Würfel rutschen über die schräge Seife: ganz leises, weiches Schaben (eine Rauschquelle, Pegel folgt
 * der Anzahl rutschender Würfel, sättigt). Pro Bild aufgerufen; ohne Rutschen verstummt es und stoppt.
 */
let slide = null, slideQuiet = 0, slideT = -1;
export function sndSlide(n) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (n <= 0) {
    if (!slide) return;
    if (!slideQuiet) { slideQuiet = now; slide.g.gain.cancelScheduledValues(now); slide.g.gain.setTargetAtTime(0, now, 0.06); slideT = -1; }
    else if (now - slideQuiet > 0.5) { try { slide.src.stop(); } catch { /* schon gestoppt */ } slide = null; slideQuiet = 0; }
    return;
  }
  slideQuiet = 0;
  if (!slide) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.6;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(bus);
    src.start();
    slide = { src, g, bp };
  }
  // höchstens alle 60 ms neu planen (keine wachsende Automations-Liste bei 120 Bildern/s)
  if (now - slideT < 0.06) return;
  slideT = now;
  const level = 0.0042 * (1 - Math.exp(-n / 60));             // deutlich unter Schnitt und Rieseln
  slide.g.gain.cancelScheduledValues(now);
  slide.g.gain.setTargetAtTime(level, now, 0.05);
  slide.bp.frequency.cancelScheduledValues(now);
  slide.bp.frequency.setTargetAtTime(1150 + Math.min(n, 200) * 1.5, now, 0.1);   // mehr Würfel = minimal heller
}

/** Messer löst eine Reihe: knackiger, kurzer Schnitt mit leichter Tonhöhen-Variation. */
export function sndCut() {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - lastCut < 0.08 || !freeVoice(now, 0.12)) return;
  lastCut = now;
  const p = rnd(0.92, 1.08);
  noise({ type: 'highpass', f: 2800 * p, q: 0.7, gain: 0.055, a: 0.001, d: 0.016, lp: 9000 });
  noise({ type: 'bandpass', f: rnd(1500, 2300) * p, q: 1.5, gain: 0.085, a: 0.002, d: rnd(0.045, 0.07), lp: 4500 });
  noise({ type: 'bandpass', f: rnd(520, 780) * p, q: 0.8, gain: 0.045, a: 0.006, d: rnd(0.06, 0.09), lp: 1600 });
}

/** Kurze Vibration (falls das Gerät es kann). */
export function haptic(ms = 10) { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) { /* ignorieren */ } }

/**
 * Weicher Knopf-„Plopp“ (wie ein Gummi-/Blasen-Plopp, kein Piepen): kurzer, tiefer Sinus, der schnell
 * nach unten gleitet, plus ein ganz leiser, gedämpfter Anschlag. k = Lautstärke, up = etwas höher (Stern).
 */
let lastPop = -1;
export function sndPop(k = 1, t = 0, up = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + t;
  if (!t && t0 - lastPop < 0.05) return;            // Doppel-Taps nicht doppelt
  lastPop = t0;
  const f = rnd(300, 340) * (1 + up * 0.25);
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.6, t0); o.frequency.exponentialRampToValueAtTime(f, t0 + 0.035); o.frequency.exponentialRampToValueAtTime(f * 0.72, t0 + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.07 * k, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
  o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + 0.16);
  noise({ t, type: 'bandpass', f: 900, q: 0.9, gain: 0.012 * k, a: 0.002, d: 0.025, lp: 2000 });
}

// ---------- SS-26: zusätzliche Spielsounds ----------
/** Sanftes Ablehnen (falsche Seife im Regal): tiefer, kurzer Dissonanz-Tock, kein Alarm. */
export function sndBuzz() {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  for (const f of [168, 200]) {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f * rnd(0.98, 1.02);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.04, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + 0.17);
  }
  noise({ type: 'bandpass', f: 400, q: 1.1, gain: 0.028, a: 0.003, d: 0.07, lp: 900 });
}

/** Luftiger Wisch (Seife fliegt, Päckchen wird abgeschickt). */
export function sndWhoosh(k = 1) {
  if (!ctx) return;
  noise({ type: 'bandpass', f: 380, f2: 1900, q: 0.55, gain: 0.07 * k, a: 0.035, d: 0.28, lp: 3800 });
  noise({ t: 0.06, type: 'lowpass', f: 520, f2: 180, gain: 0.03 * k, a: 0.03, d: 0.2 });
}

/** Öffnen eines Bildschirms: leises Papier/Holz plus ein ganz kleiner, warmer Ton. */
export function sndOpen() {
  if (!ctx) return;
  noise({ type: 'bandpass', f: 1800, q: 1.0, gain: 0.03, a: 0.01, d: 0.08, lp: 3500 });
  noise({ t: 0.02, type: 'lowpass', f: 700, gain: 0.02, a: 0.02, d: 0.1 });
  const t0 = ctx.currentTime + 0.04;
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = rnd(392, 420);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.028, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
  o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + 0.25);
}

const STAR_F = [523.25, 659.25, 783.99, 987.77, 1174.66]; // C5 E5 G5 B5 D6, aufsteigend
/** Bewertungstern: warmer Glockenton, Tonhöhe steigt mit dem Index. */
export function sndStar(i = 0, t = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + t;
  const f = STAR_F[Math.max(0, Math.min(STAR_F.length - 1, i | 0))] * rnd(0.997, 1.003);
  for (const [r, k, d] of [[1, 1, 0.55], [2.005, 0.28, 0.32], [3.01, 0.1, 0.18]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.055 * k, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.01 + d);
    o.connect(g); g.connect(bright || bus); o.start(t0); o.stop(t0 + d + 0.04);
  }
}

/** Stufenaufstieg: kurze, warme Fanfare (kein Piepen), ~1 s. */
export function sndFanfare() {
  if (!ctx) return;
  const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
  notes.forEach((f, i) => {
    const t = i * 0.11;
    const t0 = ctx.currentTime + t;
    for (const [r, k, d] of [[1, 1, 0.45], [2, 0.22, 0.25]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r * rnd(0.997, 1.003);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.06 * k * (i === notes.length - 1 ? 1.15 : 0.9), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.012 + d + (i === notes.length - 1 ? 0.25 : 0));
      o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + d + 0.3);
    }
  });
  // warmer Grundton darunter
  const t0 = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 130.81;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.035, t0 + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
  o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + 1.0);
}

/** Freischalten: kurzes Aufleuchten, aufsteigend. */
export function sndUnlock() {
  if (!ctx) return;
  noise({ type: 'highpass', f: 2000, f2: 5000, q: 0.6, gain: 0.03, a: 0.02, d: 0.18, lp: 8000 });
  sndStar(2, 0.02);
  sndStar(4, 0.14);
}

/** SS-37: Ladenglocke über der Tür – zwei helle Messing-Anschläge mit Nachklingen. */
let lastBell = -1;
export function sndBell(k = 1) {
  if (!ctx) return;
  // SS-38: Schutz – höchstens eine Glocke je 0,3 s (nie wieder eine Flut von Oszillatoren)
  if (ctx.currentTime - lastBell < 0.3) return;
  lastBell = ctx.currentTime;
  for (const [t, f] of [[0, 1318.5], [0.16, 1568]]) {
    const t0 = ctx.currentTime + t;
    for (const [r, kk, d] of [[1, 1, 0.9], [2.76, 0.35, 0.5], [5.4, 0.12, 0.25]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r * rnd(0.996, 1.004);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.045 * kk * k, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g); g.connect(bright || bus); o.start(t0); o.stop(t0 + d + 0.05);
    }
  }
}

/** SS-37: glatter Schnitt in Serie – Glöckchen, das mit der Serie aufsteigt (pentatonisch). */
const COMBO_F = [587.33, 659.25, 783.99, 880, 987.77, 1174.66, 1318.5, 1567.98];
export function sndCombo(n = 1) {
  if (!ctx) return;
  const t0 = ctx.currentTime, f = COMBO_F[Math.max(0, Math.min(COMBO_F.length - 1, n - 1))];
  for (const [r, k, d] of [[1, 1, 0.35], [2, 0.25, 0.2]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.04 * k, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(bright || bus); o.start(t0); o.stop(t0 + d + 0.04);
  }
}

/** Kurzes, helles Glöckchen, wenn die Mischung im engen Toleranzband liegt. */
export function sndPerfect() {
  if (!ctx) return;
  sndStar(3, 0);
  sndStar(4, 0.09);
}


// ---------- optionale, leise Hintergrundmusik (prozedural, aus von Haus aus) ----------
let mus = null;

function startMusic() {
  if (!ctx || mus) return;
  const master = ctx.createGain();
  master.gain.value = 0.0001;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 1350; lp.Q.value = 0.4;
  lp.connect(master); master.connect(bus);
  const pad = ctx.createGain(); pad.gain.value = 0.5; pad.connect(lp);
  const oscs = [174.61, 261.63, 349.23].map((f, i) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.value = i === 1 ? 0.28 : 0.18;
    o.connect(g); g.connect(pad); o.start();
    return o;
  });
  const now = ctx.currentTime;
  master.gain.exponentialRampToValueAtTime(0.032, now + 2.4);
  const scale = [174.61, 220, 261.63, 293.66, 329.63, 349.23];
  let dead = false;
  const pluck = () => {
    if (dead || !ctx) return;
    const t0 = ctx.currentTime;
    const f = scale[(Math.random() * scale.length) | 0];
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.012, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
    o.connect(g); g.connect(lp); o.start(t0); o.stop(t0 + 0.8);
    mus.timer = setTimeout(pluck, 1800 + Math.random() * 1600);
  };
  mus = { master, oscs, timer: setTimeout(pluck, 1600), stop() { dead = true; } };
}

function stopMusic() {
  if (!mus) return;
  const m = mus; mus = null;
  m.stop();
  clearTimeout(m.timer);
  if (!ctx) return;
  const now = ctx.currentTime;
  try {
    m.master.gain.cancelScheduledValues(now);
    m.master.gain.setValueAtTime(Math.max(0.0001, m.master.gain.value), now);
    m.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
  } catch { /* schon zu */ }
  setTimeout(() => {
    for (const o of m.oscs) try { o.stop(); } catch { /* schon */ }
    try { m.master.disconnect(); } catch { /* schon */ }
  }, 700);
}

function syncMusic() {
  if (sound.on && sound.music) startMusic();
  else stopMusic();
}
onSoundChange(syncMusic);


/** SS-37 Feierabend-Schnitzblock: weiches, tiefes Glockenspiel mit langem Ausklang (ASMR, sehr leise). */
const ZEN_F = [293.66, 329.63, 392, 440, 493.88, 587.33];
export function sndZen(n = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime, f = ZEN_F[Math.abs(n | 0) % ZEN_F.length];
  for (const [r, k, d] of [[1, 1, 1.6], [2, 0.18, 0.9], [3, 0.06, 0.5]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.03 * k, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + d + 0.05);
  }
}
