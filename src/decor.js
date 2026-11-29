// Päckchen-Sorten und Kategorien (die Deko selbst steht in decoItems.js).

// Päckchen-Sorten (Recherche: Fensterschachtel, Banderole, Holzkiste, Blechdose, Weidenkorb,
// Hutschachtel, Sechseck- und Herzschachtel, Furoshiki-Tuch, Zeitungspapier, Aquarell, Terrazzo …).
// shape: 'box' eckig, 'round' rund (Hutschachtel/Dose/Korb), 'hex' Sechseck, 'heart' Herz.
// cat: Reiter in der Auswahl. shelf: steht als Beispiel oben im Regal (die anderen nur in der Auswahl).
// bow: (optional) Schleifenfarbe auf dem Deckel – SS-17: keine Sorte hat mehr eine eingebaute Schleife (Schleife = freiwilliges Extra).
// Neue Behälterarten (z. B. Metalldosen): eigene shape + Familie in packages.js (FAM) + Design in packageTextures.js. tissue: Füllpapier innen. cost: Freischalt-Preis, bonus: Aufpreis.
// fit: wie die Seife in der Form liegt (s = Skalierung, dz = Versatz nach hinten, ry = Drehung).
export const PKG_CATS = ['Klassisch', 'Muster', 'Natur', 'Formen', 'Festlich', 'Dosen'];
export const PACKAGE_TYPES = [
  { id: 'kraft', name: 'Kraftpapier', cat: 'Klassisch', shape: 'box', tissue: '#f4eee4', cost: 0, bonus: 0, unlocked: true, shelf: true },
  { id: 'banderole', name: 'Kraft mit Banderole', cat: 'Klassisch', shape: 'box', tissue: '#efe6d6', cost: 60, bonus: 4 },
  { id: 'fenster', name: 'Sichtfenster', cat: 'Klassisch', shape: 'box', tissue: '#ffffff', cost: 90, bonus: 6 },
  { id: 'zeitung', name: 'Zeitungspapier', cat: 'Klassisch', shape: 'box', tissue: '#f1efe8', cost: 110, bonus: 7 },
  { id: 'rosa', name: 'Rosa Bonbon', cat: 'Muster', shape: 'box', tissue: '#ffffff', cost: 150, bonus: 10, shelf: true },
  { id: 'mint', name: 'Mint gepunktet', cat: 'Muster', shape: 'box', tissue: '#ffffff', cost: 180, bonus: 11 },
  { id: 'candy', name: 'Zuckerstange', cat: 'Muster', shape: 'box', tissue: '#ffe3ea', cost: 220, bonus: 13 },
  { id: 'aquarell', name: 'Aquarell', cat: 'Muster', shape: 'box', tissue: '#f4f0fb', cost: 260, bonus: 15 },
  { id: 'terrazzo', name: 'Terrazzo', cat: 'Muster', shape: 'box', tissue: '#f2efe9', cost: 300, bonus: 17 },
  { id: 'marmor', name: 'Marmor', cat: 'Muster', shape: 'box', tissue: '#ffffff', cost: 380, bonus: 21 },
  { id: 'blumen', name: 'Vintage-Blumen', cat: 'Muster', shape: 'box', tissue: '#fdf6ec', cost: 420, bonus: 23 },
  { id: 'noir', name: 'Schwarz & Gold', cat: 'Muster', shape: 'box', tissue: '#e9d39a', cost: 600, bonus: 32 },
  { id: 'kiste', name: 'Holzkiste', cat: 'Natur', shape: 'box', tissue: '#e2c48e', cost: 200, bonus: 12, shelf: true },
  { id: 'leinen', name: 'Leinen', cat: 'Natur', shape: 'box', tissue: '#f3ede2', cost: 280, bonus: 16 },
  { id: 'korb', name: 'Weidenkorb', cat: 'Natur', shape: 'round', tissue: '#ead9b5', cost: 340, bonus: 19 },
  { id: 'dose', name: 'Blechdose', cat: 'Dosen', shape: 'tin', lid: 'screw', tissue: '#f4f1ea', cost: 450, bonus: 25, minLevel: 4, rateBonus: 0.25 },
  { id: 'hut', name: 'Hutschachtel Flieder', cat: 'Formen', shape: 'round', tissue: '#f3ecfb', cost: 500, bonus: 28, shelf: true },
  { id: 'wabe', name: 'Honigwabe', cat: 'Formen', shape: 'hex', tissue: '#fff3cf', cost: 550, bonus: 30, shelf: true },
  { id: 'herz', name: 'Herzschachtel', cat: 'Formen', shape: 'heart', tissue: '#ffe0e6', cost: 700, bonus: 38, shelf: true },
  { id: 'weihnacht', name: 'Weihnachten', cat: 'Festlich', shape: 'box', tissue: '#f5f0e6', cost: 400, bonus: 22 },
  { id: 'furoshiki', name: 'Furoshiki-Tuch', cat: 'Festlich', shape: 'box', tissue: '#f2f0ea', cost: 520, bonus: 29 },
  { id: 'sterne', name: 'Sternenhimmel', cat: 'Festlich', shape: 'box', tissue: '#dfe4f5', cost: 650, bonus: 35 },
  // SS-30 Premium-Schachteln und Metalldosen (ab Stufe 4, Kauf mit Münzen sobald die Stufe reicht)
  { id: 'wachs', name: 'Kraft mit Siegel', cat: 'Klassisch', shape: 'box', tissue: '#f4eee4', cost: 240, bonus: 14, minLevel: 4 },
  { id: 'stroh', name: 'Kiste mit Stroh', cat: 'Natur', shape: 'box', tissue: '#e8d9a8', cost: 320, bonus: 18, minLevel: 4, fill: 'straw' },
  { id: 'samt', name: 'Samt-Schachtel', cat: 'Festlich', shape: 'box', tissue: '#3a1020', cost: 660, bonus: 34, minLevel: 6, rateBonus: 0.5 },
  { id: 'vitrine', name: 'Schaufenster', cat: 'Klassisch', shape: 'window', tissue: '#ffffff', cost: 740, bonus: 37, minLevel: 7, rateBonus: 0.25 },
  { id: 'dose-kupfer', name: 'Kupferdose', cat: 'Dosen', shape: 'tin', lid: 'screw', tissue: '#f6e6d4', cost: 580, bonus: 30, minLevel: 5, rateBonus: 0.25 },
  { id: 'dose-gold', name: 'Golddose', cat: 'Dosen', shape: 'tin', lid: 'screw', tissue: '#fff4d0', cost: 720, bonus: 36, minLevel: 6, rateBonus: 0.5, shelf: true },
  { id: 'dose-gold-eckig', name: 'Golddose eckig', cat: 'Dosen', shape: 'tinbox', lid: 'press', tissue: '#fff4d0', cost: 780, bonus: 38, minLevel: 7, rateBonus: 0.5 },
  { id: 'dose-emaille', name: 'Emaille-Dose', cat: 'Dosen', shape: 'tin', lid: 'press', tissue: '#fff6f0', cost: 840, bonus: 42, minLevel: 8, rateBonus: 0.5 },
  { id: 'dose-emaille-eckig', name: 'Emaille-Dose eckig', cat: 'Dosen', shape: 'tinbox', lid: 'press', tissue: '#fff6f0', cost: 900, bonus: 44, minLevel: 9, rateBonus: 0.5 },
  { id: 'dose-apotheke', name: 'Apotheke', cat: 'Dosen', shape: 'tin', lid: 'screw', tissue: '#f6eedc', cost: 980, bonus: 48, minLevel: 10, rateBonus: 0.5 },
];
for (const t of PACKAGE_TYPES) if (t.unlocked === undefined) t.unlocked = false;

/** Verpackungen, die genau auf dieser Stufe kaufbar werden (minLevel). */
export function packagesAtLevel(level) {
  return PACKAGE_TYPES.filter((x) => (x.minLevel || 0) === level);
}

/** Verpackungen, die zwischen afterLevel (exkl.) und toLevel (inkl.) neu kaufbar werden. */
export function packagesUnlockedBetween(fromLevel, toLevel) {
  return PACKAGE_TYPES.filter((x) => {
    const L = x.minLevel || 0;
    return L > fromLevel && L <= toLevel;
  });
}

export function packageAvailable(t, level) {
  return (t.minLevel || 1) <= level;
}
