// SS-31: Stammkunden mit Vorlieben und Freundschaft (Herzen),
// sowie Sonderaufträge (Geschenkbox, Eilbestellung, Großauftrag).
import { save } from './save.js';
import { PACKAGE_TYPES } from './decor.js';
import { isDebug } from './debug.js';

export const FAM_LABEL = { fruit: 'Frucht', floral: 'Blüte', herb: 'Kraut', spice: 'Würze', cream: 'Creme' };
export const PACK_LABEL = {
  classic: 'klassische Schachteln',
  premium: 'festliche Schachteln',
  tin: 'Blechdosen',
  kraft: 'Kraftpapier und Natur',
};
export const TEMPER_LABEL = { calm: 'gemütlich', steady: 'ausgeglichen', hurried: 'eilig' };

/**
 * Fester Stamm: vorhandene Porträts (plus Nico und Otto auf den zwei freien Kacheln).
 * likesRibbon ist nur ein Hinweis für die freiwillige Schleife, nie eine Pflicht.
 */
export const CAST = [
  { name: 'Anna',   family: 'floral', pack: 'classic', ribbon: true,  temper: 'steady',   blurb: 'Träumerisch und blumig – sie liebt zarte Düfte und hübsche Schachteln.' },
  { name: 'Lea',    family: 'fruit',  pack: 'classic', ribbon: true,  temper: 'hurried',  blurb: 'Fröhlich, etwas ungeduldig, am liebsten alles Fruchtige.' },
  { name: 'Clara',  family: 'herb',   pack: 'kraft',   ribbon: false, temper: 'calm',     blurb: 'Ruhig und klar: Kräuter und schlichtes Papier reichen ihr.' },
  { name: 'Mila',   family: 'fruit',  pack: 'premium', ribbon: true,  temper: 'steady',   blurb: 'Feiert gern. Fruchtiges in einer festlichen Schachtel macht sie glücklich.' },
  { name: 'Greta',  family: 'cream',  pack: 'kraft',   ribbon: false, temper: 'calm',     blurb: 'Bodenständig: Vanille, Honig und Naturpapier.' },
  { name: 'Ida',    family: 'floral', pack: 'tin',     ribbon: true,  temper: 'steady',   blurb: 'Sammelt hübsche Dosen und liebt Lavendel und Rosen.' },
  { name: 'Frieda', family: 'cream',  pack: 'kraft',   ribbon: false, temper: 'calm',     blurb: 'Großmütterlich, klassische Rezepte, ohne Schnickschnack.' },
  { name: 'Sophie', family: 'floral', pack: 'premium', ribbon: true,  temper: 'steady',   blurb: 'Elegant: Blütendüfte und Samt stehen ihr am besten.' },
  { name: 'Emil',   family: 'herb',   pack: 'classic', ribbon: false, temper: 'hurried',  blurb: 'Praktisch und zügig – Minze, Rosmarin, klare Schachteln.' },
  { name: 'Ben',    family: 'spice',  pack: 'kraft',   ribbon: false, temper: 'hurried',  blurb: 'Würzig und unkompliziert. Eine Schleife braucht er nicht.' },
  { name: 'Paul',   family: 'cream',  pack: 'classic', ribbon: false, temper: 'calm',     blurb: 'Gemütlich: Vanille, Schokolade, alles was wärmt.' },
  { name: 'Jonas',  family: 'fruit',  pack: 'tin',     ribbon: false, temper: 'steady',   blurb: 'Modern – Fruchtiges kommt bei ihm am liebsten in der Dose.' },
  { name: 'Oskar',  family: 'spice',  pack: 'kraft',   ribbon: false, temper: 'calm',     blurb: 'Weise Ruhe: würzige Holztöne und schlichtes Kraftpapier.' },
  { name: 'Theo',   family: 'herb',   pack: 'classic', ribbon: true,  temper: 'hurried',  blurb: 'Jung und frisch, freut sich trotzdem über eine Schleife.' },
  { name: 'Nico',   family: 'fruit',  pack: 'tin',     ribbon: false, temper: 'hurried',  blurb: 'Sportlich und rasch – am liebsten fruchtig und in der Dose.' },
  { name: 'Otto',   family: 'cream',  pack: 'kraft',   ribbon: false, temper: 'calm',     blurb: 'Gemütlicher Nachbar, Honig und Kraftpapier.' },
];

export const CAST_BY_NAME = Object.fromEntries(CAST.map((c) => [c.name, c]));
export const CUSTOMER_NAMES = CAST.map((c) => c.name);

export function getCustomer(name) {
  return CAST_BY_NAME[name] || null;
}

/** Herzen ab gesammelter Freundschafts-Erfahrung (5 ist das Maximum). */
export const HEART_AT = [0, 3, 8, 16, 26, 40];

export function heartsFromXp(xp) {
  const v = Math.max(0, xp | 0);
  let h = 0;
  while (h < 5 && v >= HEART_AT[h + 1]) h++;
  return h;
}

export function friendRec(name) {
  const all = save.friends;
  if (!all[name]) all[name] = { xp: 0, hearts: 0, orders: 0, gifts: [] };
  return all[name];
}

export function friendState(name) {
  const r = friendRec(name);
  const hearts = heartsFromXp(r.xp);
  if (r.hearts !== hearts) { r.hearts = hearts; save.flush(); }
  return r;
}

export function prefHints(cust) {
  if (!cust) return [];
  const hints = [];
  hints.push(`mag ${FAM_LABEL[cust.family] || cust.family}`);
  if (cust.pack === 'tin') hints.push('freut sich über eine Dose');
  else if (cust.pack === 'premium') hints.push('freut sich über festliche Schachteln');
  else if (cust.pack === 'kraft') hints.push('mag schlichtes Papier');
  if (cust.ribbon) hints.push('freut sich über Schleife'); // nur Hinweis, nie Pflicht
  return hints;
}

/** Premium im Sinne der Geschenkbox: Dosen, SS-30-Premium, festliche/teure Schachteln. */
export function isPremiumPack(typ) {
  if (!typ) return false;
  if (typ.cat === 'Dosen' || typ.shape === 'tin' || typ.shape === 'tinbox') return true;
  if ((typ.rateBonus || 0) > 0 || (typ.minLevel || 0) >= 4) return true;
  return ['noir', 'herz', 'sterne', 'furoshiki', 'samt', 'vitrine', 'wachs', 'stroh'].includes(typ.id);
}

export function isTinPack(typ) {
  return !!(typ && (typ.cat === 'Dosen' || typ.shape === 'tin' || typ.shape === 'tinbox'));
}

export function packMatchesPref(typ, pack) {
  if (!typ || !pack) return false;
  if (pack === 'tin') return isTinPack(typ);
  if (pack === 'premium') return isPremiumPack(typ);
  if (pack === 'kraft') return typ.cat === 'Klassisch' || typ.cat === 'Natur' || typ.id === 'kraft' || typ.id === 'wachs' || typ.id === 'stroh' || typ.id === 'kiste' || typ.id === 'leinen';
  if (pack === 'classic') return typ.cat === 'Klassisch' || typ.cat === 'Muster' || typ.id === 'kraft';
  return false;
}

export function giftSatisfied(order, typ, applied = []) {
  if (!order || order.kind !== 'gift') return true;
  if (isPremiumPack(typ)) return true;
  return (applied || []).some((x) => x && (x.group === 'siegel' || x.type === 'sticker'));
}

export const GIFT_NEED = 'Premium-Verpackung oder ein Sticker';

export function patienceScale(order) {
  const cust = getCustomer(order && order.customer);
  let s = 1;
  if (cust && cust.temper === 'calm') s *= 1.15;
  else if (cust && cust.temper === 'hurried') s *= 0.88;
  if (order && order.kind === 'rush') s *= 0.48;
  return s;
}

/**
 * Sonderauftrag auswürfeln. Höchstens einer am Brett.
 * Freischaltung: Eil ab Stufe 3, Geschenk ab 4, Großauftrag ab 10 (4 Seifen ab Stufe 14).
 */
export function rollSpecial({ level = 1, done = 0, boardKinds = [] } = {}, rnd = Math.random()) {
  if (done < 1) return null;
  if ((boardKinds || []).some(Boolean)) return null;
  const pool = [];
  if (level >= 3 && done >= 2) pool.push(['rush', 0.16]);
  if (level >= 4 && done >= 3) pool.push(['gift', 0.13]);
  if (level >= 10 && done >= 8) pool.push(['bulk', 0.10]);
  if (!pool.length) return null;
  let r = rnd, picked = null;
  for (const [k, p] of pool) {
    if (r < p) { picked = k; break; }
    r -= p;
  }
  return picked;
}

export function bulkSoapCount(level, rnd = Math.random()) {
  if (level >= 14 && rnd < 0.55) return 4;
  return 3;
}

export const KIND_META = {
  gift: { label: 'Geschenkbox', short: 'Geschenk', hint: 'Premium-Verpackung oder ein Sticker' },
  rush: { label: 'Eilbestellung', short: 'Eilig', hint: 'Kürzere Zeit, Bonus wenn rechtzeitig' },
  bulk: { label: 'Großauftrag', short: 'Großauftrag', hint: 'Mehrere Seifen, größerer Lohn' },
};

/** Familie erfüllt, wenn mindestens die größte Sorte aus der Lieblingsfamilie stammt. */
export function familyMatched(order, family) {
  if (!order || !family) return false;
  for (const it of order.items || [order]) {
    const top = (it.mix || [])[0];
    const key = top && top.soap && top.soap.key;
    if (key && familyOfKey(key) === family) return true;
  }
  return false;
}

const FAMILY_KEYS = {
  fruit: ['erdbeere','kirsche','mango','pfirsich','himbeere','blaubeere','apfel','birne','ananas','kiwi','wassermelone','traube','granatapfel','orange','zitrone','bergamotte'],
  floral: ['lavendel','rose','kamille','jasmin','kirschbluete','veilchen','ringelblume','sonnenblume','hibiskus','holunder','mohn'],
  herb: ['minze','eukalyptus','teebaum','aloe','lemongras','rosmarin','salbei','thymian','basilikum','gurke','matcha'],
  spice: ['zimt','ingwer','kurkuma','kardamom','sternanis','patchouli','kaffee','rooibos'],
  cream: ['vanille','kokos','honig','ziegenmilch','olive','sandelholz','hafer','sheabutter','mandel','walnuss','schokolade','karamell','meersalz','aktivkohle'],
};
const KEY_FAM = {};
for (const [f, keys] of Object.entries(FAMILY_KEYS)) for (const k of keys) KEY_FAM[k] = f;
export function familyOfKey(key) { return KEY_FAM[key] || 'cream'; }
export function keysInFamily(fam) { return FAMILY_KEYS[fam] || []; }

/**
 * Freundschaft nach einem abgeschlossenen Auftrag.
 * Herzen steigen mit Erfahrung; bei 3 und 5 Herzen gibt es ein Dankeschön
 * (Münzen oder, bei 5, eine freie Verpackung wenn eine kaufbar ist).
 */
export function awardFriendship({ customer, order, pack, bow = false, stars = 0 } = {}) {
  const cust = getCustomer(customer);
  if (!cust) return null;
  const rec = friendState(customer);
  const prevHearts = rec.hearts;
  let xp = 2;
  if (familyMatched(order, cust.family)) xp += 1;
  if (packMatchesPref(pack, cust.pack)) xp += 1;
  if (cust.ribbon && bow) xp += 1;
  if (stars >= 4.5) xp += 1;
  rec.xp += xp;
  rec.orders += 1;
  rec.hearts = heartsFromXp(rec.xp);
  let gift = null;
  if (rec.hearts >= 3 && prevHearts < 3 && !rec.gifts.includes(3)) {
    rec.gifts.push(3);
    gift = { kind: 'coins', coins: 40, at: 3, text: `${customer} bedankt sich mit 40 🪙` };
  }
  if (rec.hearts >= 5 && prevHearts < 5 && !rec.gifts.includes(5)) {
    rec.gifts.push(5);
    const locked = PACKAGE_TYPES.filter((t) => !t.unlocked && (t.minLevel || 1) <= 17);
    const prefer = locked.filter((t) => packMatchesPref(t, cust.pack));
    const pick = (prefer[0] || locked[0]);
    if (pick) {
      save.unlock('pkg:' + pick.id);
      pick.unlocked = true;
      gift = { kind: 'pack', pack: pick, at: 5, text: `${customer} schenkt dir ${pick.name}` };
    } else {
      gift = { kind: 'coins', coins: 80, at: 5, text: `${customer} bedankt sich mit 80 🪙` };
    }
  }
  save.flush();
  return { name: customer, xp, hearts: rec.hearts, prevHearts, orders: rec.orders, gift };
}

/** Leicht höheres Trinkgeld je Herz, nur wenn es ohnehin Trinkgeld gibt (SS-27-Regel bleibt). */
export function friendTipBonus(baseTip, hearts) {
  const h = Math.max(0, hearts | 0);
  if (!(baseTip > 0) || h < 1) return 0;
  return Math.round(baseTip * 0.1 * h);
}

export function listFriends() {
  return CAST.map((c) => {
    const r = friendState(c.name);
    return { ...c, hearts: r.hearts, xp: r.xp, orders: r.orders, hints: prefHints(c) };
  });
}

/** Debug: Freundschaft setzen. */
export function debugSetFriend(name, { xp, hearts, orders } = {}) {
  if (!isDebug()) return null;
  const rec = friendRec(name);
  if (hearts != null) rec.xp = HEART_AT[Math.max(0, Math.min(5, hearts | 0))] || 0;
  if (xp != null) rec.xp = Math.max(0, xp | 0);
  rec.hearts = heartsFromXp(rec.xp);
  if (orders != null) rec.orders = Math.max(0, orders | 0);
  save.flush();
  return friendState(name);
}
