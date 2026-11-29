// Seifensorten: Name, Grundfarbe (UI, Mischfarbe) – Muster/Motive siehe soapLooks.js.
// Alle 60 Sorten (SHELF_SOAP_LIST) sind in Bestellungen und Küche spielbar.
import { SPRITE_LOOKS } from './soapSpriteLooks.js';


const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export const SOAPS = {
  erdbeere: {
    id: 0, name: 'Erdbeere', emoji: '🍓',
    base: hex(0xf2789a), light: hex(0xffb6c9), accent: hex(0xc2185b),
    swatch: 'linear-gradient(#ffb6c9, #f2789a 60%, #e05a80)',
  },
  vanille: {
    id: 1, name: 'Vanille', emoji: '🍦',
    base: hex(0xf6e0a0), light: hex(0xfff4d2), accent: hex(0x8a5a32),
    swatch: 'linear-gradient(#fff4d2, #f6e0a0 60%, #e9c877)',
  },
  lavendel: {
    id: 2, name: 'Lavendel', emoji: '💜',
    base: hex(0xb79be0), light: hex(0xdccbf5), accent: hex(0x6d4bb3),
    swatch: 'linear-gradient(#dccbf5, #b79be0 60%, #9a7bd0)',
  },
  minze: {
    id: 3, name: 'Minze', emoji: '🌿',
    base: hex(0x8fe3c5), light: hex(0xe3fbf2), accent: hex(0x2f9e78),
    swatch: 'linear-gradient(#e3fbf2, #8fe3c5 60%, #62cfa8)',
  },
  zitrone: {
    id: 4, name: 'Zitrone', emoji: '🍋',
    base: hex(0xf5dc4a), light: hex(0xfff5b0), accent: hex(0xb59a12),
    swatch: 'linear-gradient(#fff5b0, #f5dc4a 60%, #b59a12)',
  },
  kokos: {
    id: 5, name: 'Kokos', emoji: '🥥',
    base: hex(0xf3efe6), light: hex(0xffffff), accent: hex(0x8a6a4a),
    swatch: 'linear-gradient(#ffffff, #f3efe6 60%, #8a6a4a)',
  },
  rose: {
    id: 6, name: 'Rose', emoji: '🌹',
    base: hex(0xe38bb8), light: hex(0xf6c6de), accent: hex(0xa63d78),
    swatch: 'linear-gradient(#f6c6de, #e38bb8 60%, #a63d78)',
  },
  honig: {
    id: 7, name: 'Honig', emoji: '🍯',
    base: hex(0xe6a23a), light: hex(0xf8d58a), accent: hex(0x9a5f10),
    swatch: 'linear-gradient(#f8d58a, #e6a23a 60%, #9a5f10)',
  },
  kamille: {
    id: 8, name: 'Kamille', emoji: '🌼',
    base: hex(0xdde49a), light: hex(0xf4f7d2), accent: hex(0x8a9a30),
    swatch: 'linear-gradient(#f4f7d2, #dde49a 60%, #8a9a30)',
  },
  aktivkohle: {
    id: 9, name: 'Aktivkohle', emoji: '🖤',
    base: hex(0x3c3b40), light: hex(0x6a6970), accent: hex(0x18181b),
    swatch: 'linear-gradient(#6a6970, #3c3b40 60%, #18181b)',
  },
  matcha: {
    id: 10, name: 'Matcha', emoji: '🍵',
    base: hex(0x93b552), light: hex(0xc8dd98), accent: hex(0x587a26),
    swatch: 'linear-gradient(#c8dd98, #93b552 60%, #587a26)',
  },
  orange: {
    id: 11, name: 'Orange', emoji: '🍊',
    base: hex(0xf39448), light: hex(0xffc796), accent: hex(0xc0601a),
    swatch: 'linear-gradient(#ffc796, #f39448 60%, #c0601a)',
  },
};
export const SOAP_LIST = Object.values(SOAPS);
for (const [k, s] of Object.entries(SOAPS)) s.key = k;

/** Weitere Sorten (früher nur Vitrine). Farben werden aus den gemalten Sprites übernommen. */
const lighten = (h, t = 0.42) => {
  const r = (h >> 16) & 255, g = (h >> 8) & 255, b = h & 255;
  const L = (c) => Math.round(c + (255 - c) * t);
  return (L(r) << 16) | (L(g) << 8) | L(b);
};
const darken = (h, t = 0.35) => {
  const r = (h >> 16) & 255, g = (h >> 8) & 255, b = h & 255;
  const D = (c) => Math.round(c * (1 - t));
  return (D(r) << 16) | (D(g) << 8) | D(b);
};
const extra = (id, key, name, emoji, color) => {
  const light = lighten(color), accent = darken(color);
  const hx = (n) => '#' + n.toString(16).padStart(6, '0');
  return [key, {
    id, name, emoji, extra: true, key,
    base: hex(color), light: hex(light), accent: hex(accent),
    swatch: `linear-gradient(${hx(light)}, ${hx(color)} 60%, ${hx(accent)})`,
  }];
};

export const SHELF_EXTRAS = Object.fromEntries([
  extra(12, 'ziegenmilch', 'Ziegenmilch', '🥛', 0xf1ece0),
  extra(13, 'olive',       'Olive',       '🫒', 0xa7a85a),
  extra(14, 'sandelholz',  'Sandelholz',  '🪵', 0xb98a5e),
  extra(15, 'meersalz',    'Meersalz',    '🌊', 0x9ec9de),
  extra(16, 'kirsche',     'Kirsche',     '🍒', 0xb8344e),
  extra(17, 'mango',       'Mango',       '🥭', 0xf6b13d),
  extra(18, 'zimt',        'Zimt',        '🌰', 0xa0582c),
  extra(19, 'eukalyptus',  'Eukalyptus',  '🍃', 0x7fb6a4),
  extra(20, 'hafer',       'Hafer',       '🌾', 0xe3d2a8),
  extra(21, 'jasmin',      'Jasmin',      '💮', 0xf7f1d6),
  extra(22, 'pfirsich',    'Pfirsich',    '🍑', 0xf7b78f),
  extra(23, 'kaffee',      'Kaffee',      '☕', 0x6b4529),
  extra(24, 'sheabutter',  'Sheabutter',  '🧈', 0xefe2c0),
  extra(25, 'teebaum',     'Teebaum',     '🌿', 0x86a77a),
  extra(26, 'aloe',        'Aloe',        '🌱', 0xb8dd9a),
  extra(27, 'granatapfel', 'Granatapfel', '🍎', 0xa3243b),
  extra(28, 'bergamotte',  'Bergamotte',  '🍋', 0xd9d36a),
  extra(29, 'lemongras',   'Lemongras',   '🌾', 0xc7d76c),
  extra(30, 'mandel',      'Mandel',      '🥜', 0xe8cfae),
  extra(31, 'patchouli',   'Patchouli',   '🍂', 0x6e5a3e),
  extra(32, 'rosmarin',    'Rosmarin',    '🌿', 0x7a9a6a),
  extra(33, 'salbei',      'Salbei',      '🍃', 0x9fb08a),
  extra(34, 'thymian',     'Thymian',     '🌱', 0x8fa06a),
  extra(35, 'basilikum',   'Basilikum',   '🌿', 0x6fae5a),
  extra(36, 'ingwer',      'Ingwer',      '🫚', 0xe0b05a),
  extra(37, 'kurkuma',     'Kurkuma',     '🟠', 0xf0a830),
  extra(38, 'kardamom',    'Kardamom',    '🫛', 0xb7c08a),
  extra(39, 'sternanis',   'Sternanis',   '⭐', 0x8a5a3a),
  extra(40, 'himbeere',    'Himbeere',    '🍓', 0xd6406a),
  extra(41, 'blaubeere',   'Blaubeere',   '🫐', 0x5a6ab8),
  extra(42, 'apfel',       'Apfel',       '🍏', 0xc9d86a),
  extra(43, 'birne',       'Birne',       '🍐', 0xd6e07a),
  extra(44, 'kirschbluete','Kirschblüte', '🌸', 0xf7c6d6),
  extra(45, 'veilchen',    'Veilchen',    '🪻', 0x9a7ad0),
  extra(46, 'ringelblume', 'Ringelblume', '🏵️', 0xf5a83a),
  extra(47, 'sonnenblume', 'Sonnenblume', '🌻', 0xf2c53a),
  extra(48, 'schokolade',  'Schokolade',  '🍫', 0x5a3626),
  extra(49, 'karamell',    'Karamell',    '🍮', 0xc98a3a),
  extra(50, 'mohn',        'Mohn',        '🌺', 0x6a6a8a),
  extra(51, 'walnuss',     'Walnuss',     '🌰', 0xa07a50),
  extra(52, 'ananas',      'Ananas',      '🍍', 0xf2d04a),
  extra(53, 'kiwi',        'Kiwi',        '🥝', 0x9ac85a),
  extra(54, 'wassermelone','Wassermelone','🍉', 0xe86a7a),
  extra(55, 'traube',      'Traube',      '🍇', 0x8a5a9a),
  extra(56, 'gurke',       'Gurke',       '🥒', 0xa8d89a),
  extra(57, 'hibiskus',    'Hibiskus',    '🌺', 0xd82a5a),
  extra(58, 'rooibos',     'Rooibos',     '🫖', 0xb04a2a),
  extra(59, 'holunder',    'Holunder',    '💐', 0x7a5a8a),
]);

/** Alle 60 Sorten der Manufaktur: 12 klassische + 48 weitere (Vitrine + Küche + Bestellungen). */
export const SHELF_SOAP_LIST = [...SOAP_LIST, ...Object.values(SHELF_EXTRAS)];
for (const s of Object.values(SHELF_EXTRAS)) {
  const p = SPRITE_LOOKS[s.key];
  if (!p) continue;
  s.base = p.base; s.light = p.light; s.accent = p.accent; s.swatch = p.swatch;
}
export const SHELF_SOAP_BY_ID = Object.fromEntries(SHELF_SOAP_LIST.map((s) => [s.id, s]));
export const SHELF_SOAP_BY_KEY = { ...SOAPS, ...SHELF_EXTRAS };
export const SOAP_BY_ID = SHELF_SOAP_LIST.slice().sort((a, b) => a.id - b.id);
export const SOAP_COUNT = SHELF_SOAP_LIST.length;

/**
 * Sorten, aus denen Bestellungen gewürfelt werden.
 * SS-23: hier auf freigeschaltete Sorten beschränken. Derzeit alle 60.
 */
export function getAvailableSorts() {
  return SHELF_SOAP_LIST;
}
