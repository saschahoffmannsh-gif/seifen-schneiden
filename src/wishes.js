// SS-37: Kunden sprechen. Wunsch in der eigenen Stimme (aus dem echten Auftrag gebaut)
// und eine Reaktion bei der Übergabe. Rein textlich – die genauen Anteile stehen auf dem Bon.
import { getCustomer, friendState } from './customers.js';
import { DEFAULT_SHAPE } from './shapes.js';

const pick = (a, seed) => a[Math.abs(seed | 0) % a.length];
function seedOf(o) { return (o && (o.id * 7 + (o.customer || '').length * 13)) || 0; }

const HELLO = {
  calm: ['Guten Tag! Ganz in Ruhe:', 'Hallo, schön warm hier drin!', 'Grüß dich!'],
  steady: ['Hallo, schön dich zu sehen!', 'Hi! Kannst du mir was zaubern?', 'Hallo! Ich weiß genau, was ich will:'],
  hurried: ['Hi, schnell gesagt:', 'Hallo! Kurz und knapp:', 'Hey! Ich hab nicht viel Zeit:'],
};
const REGULAR = ['Da bin ich wieder!', 'Hallo, du schon wieder – wie schön!', 'Mein Lieblingsladen!'];

/** SS-37: eigene Stimme je Stammkundin – Begrüßung (ab 1 Herz), Warten in der Küche, Dank bei guter Seife. */
const VOICE = {
  Anna: { hi: ['Anna wieder da! Meine Schwester hat deine Seife geklaut.', 'Hallo! Ich hab extra den Umweg über deinen Laden genommen.'], wait: 'Ich schau mir so lange die Schleifen an!', thanks: 'Die stelle ich ins Badregal – ganz vorne!' },
  Lea: { hi: ['Hi! Meine Yoga-Gruppe fragt schon, wo ich die Seifen herhabe.', 'Lea hier – heute brauch ich was zum Entspannen.'], wait: 'Ich atme so lange ganz tief ein … riecht das hier gut!', thanks: 'Herrlich – die nehme ich heute Abend gleich in die Wanne.' },
  Clara: { hi: ['Hallo. Ich hab lange überlegt – und komme wieder zu dir.', 'Clara. Kurz und ehrlich: deine Seifen sind die besten.'], wait: 'Kein Stress. Ich lese so lange die Etiketten.', thanks: 'Sauber geschnitten. Das mag ich.' },
  Mila: { hi: ['Huhu! Meine Locken lieben deine Seifen!', 'Mila ist wieder da – mit neuem Wunsch!'], wait: 'Darf ich mal am Lavendel schnuppern?', thanks: 'Die ist ja zum Anbeißen schön!' },
  Greta: { hi: ['Guten Tag, Kindchen! Deine Oma hätte sich gefreut.', 'Greta hier – ich war schon bei deiner Oma Stammkundin.'], wait: 'Ich setz mich so lange. Früher stand hier ein Schaukelstuhl.', thanks: 'Genau wie bei Lina damals. Danke dir!' },
  Ida: { hi: ['Hallo! Ich bring heute Kuchen-Laune mit.', 'Ida! Ich hab dir allen in der Bäckerei erzählt.'], wait: 'Ich zähl so lange die Seifen im Regal … 47!', thanks: 'Die duftet ja wie frisch gebacken!' },
  Sophie: { hi: ['Hallo! Meine Tochter will nur noch deine Seife.', 'Sophie hier – heute ist Geschenktag!'], wait: 'Ich warte gern – hier ist es so gemütlich.', thanks: 'Die wird ein wunderbares Geschenk!' },
  Emil: { hi: ['Servus! Ich hab Training, aber für dich hab ich Zeit.', 'Emil wieder! Nach dem Fußball brauch ich deine Seife.'], wait: 'Ich mach so lange Dehnübungen.', thanks: 'Top! Damit riech ich besser als die ganze Mannschaft.' },
  Ben: { hi: ['Hey! Ich hab Taschengeld gespart – nur für das hier.', 'Ben! Meine Mama sagt, ich soll mal was Schönes kaufen.'], wait: 'Darf ich zugucken, wie du schneidest?', thanks: 'Wow, die schenk ich Mama!' },
  Paul: { hi: ['Guten Tag. Ich habe meine Notizen dabei – wie letztes Mal.', 'Paul. Ich teste jede Woche eine neue Mischung.'], wait: 'Ich notiere mir so lange die Sorten.', thanks: 'Exakt wie bestellt. Hervorragend.' },
  Jonas: { hi: ['Hi! Meine Sommersprossen sagen Danke für die milde Seife.', 'Jonas! Ich hab meinem Mitbewohner auch eine versprochen.'], wait: 'Ich spiel so lange mit der Ladenglocke … nur kurz!', thanks: 'Mega! Die teile ich nicht mit dem Mitbewohner.' },
  Oskar: { hi: ['Moin! Der alte Oskar braucht wieder was für den Bart.', 'Na, Meisterin? Oskar ist wieder da.'], wait: 'Ich hab Zeit. In meinem Alter wartet man gern.', thanks: 'Ha! Mein Bart wird sich freuen.' },
  Nico: { hi: ['Hey! Ich hab eine Bandprobe, aber erst mal Seife.', 'Nico hier – du hast echt den schönsten Laden der Straße.'], wait: 'Ich summ so lange ein Lied.', thanks: 'Die ist so gut, da schreib ich ein Lied drüber.' },
  Theo: { hi: ['Yo! Skatepark kann warten.', 'Theo wieder – meine Hände sind schon ganz schmutzig.'], wait: 'Ich warte draußen … nee, doch drinnen. Hier riecht’s besser.', thanks: 'Läuft! Danke dir!' },
  Otto: { hi: ['Tach! Otto vom Hafen. Wie immer was Kräftiges.', 'Na, wieder fleißig? Otto ist da.'], wait: 'Ich gucke so lange aus dem Fenster. Schönes Glas übrigens.', thanks: 'Anständige Arbeit. Komm ich wieder.' },
};
export const voiceOf = (name) => VOICE[name] || null;


/** "Vanille" / "Vanille und Erdbeere – halb und halb" / "viel Vanille, etwas Erdbeere" */
export function mixPhrase(mix) {
  if (!mix || !mix.length) return 'eine Seife';
  const s = [...mix].sort((a, b) => b.pct - a.pct);
  const N = (m) => `<b>${m.soap.name}</b>`;
  if (s.length === 1) return `eine Seife ganz aus ${N(s[0])}`;
  if (s.length === 2) {
    const [a, b] = s;
    if (a.pct === b.pct) return `${N(a)} und ${N(b)} – halb und halb`;
    if (a.pct >= 70) return `viel ${N(a)} mit einem Hauch ${N(b)}`;
    return `${N(a)} mit etwas ${N(b)}`;
  }
  const head = s.slice(0, -1).map(N).join(', ');
  return `${head} und ein bisschen ${N(s[s.length - 1])}`;
}

/** Wunsch-Sprechblase für einen Auftrag (HTML mit <b>). */
export function wishText(o) {
  if (!o) return '';
  const c = getCustomer(o.customer);
  const seed = seedOf(o);
  const hearts = friendState(o.customer).hearts || 0;
  const v = VOICE[o.customer];
  const hello = v && hearts >= 1 && seed % 3 !== 0 ? pick(v.hi, seed) : hearts >= 2 ? pick(REGULAR, seed) : pick(HELLO[(c && c.temper) || 'steady'], seed);
  const items = o.items || [o];
  let body;
  if (items.length === 1) body = `Ich hätte gern ${mixPhrase(items[0].mix)}.`;
  else {
    const names = [...new Set(items.flatMap((it) => it.mix.map((m) => m.soap.name)))];
    const nw = items.length === 2 ? 'Zwei' : items.length === 3 ? 'Drei' : items.length === 4 ? 'Vier' : String(items.length);
    const B = (n) => `<b>${n}</b>`;
    const list = names.length <= 4 ? (names.length > 1 ? `${names.slice(0, -1).map(B).join(', ')} und ${B(names[names.length - 1])}` : B(names[0])) : `${names.slice(0, 3).map(B).join(', ')} und noch mehr`;
    body = `${nw} Seifen, bitte – mit ${list}. Die genauen Mischungen stehen auf meinem Bon.`;
  }
  const extra = [];
  const it0 = items[0];
  if (it0.shape && it0.shape !== DEFAULT_SHAPE && it0.shape.id !== 'klassisch') extra.push(`In ${it0.shape.name === 'Herz' ? 'Herzform' : 'der Form „' + it0.shape.name + '“'}`);
  if (it0.additive) extra.push(`dazu ${it0.additive.name}`);
  if (it0.lux) extra.push(`und ein Hauch <b>${it0.lux.soap.name}</b>`);
  let tail = extra.length && items.length === 1 ? ' ' + extra.join(', ').replace(/^./, (ch) => ch.toUpperCase()) + '.' : '';
  if (o.kind === 'gift') tail += ' Es ist ein Geschenk – bitte besonders hübsch verpacken!';
  else if (o.kind === 'rush') tail += ' Und ich hab’s eilig!';
  else if (o.kind === 'bulk') tail += ' Für die ganze Familie!';
  if (o.cut) tail += ` Und bitte <b>${o.cut.need} glatte Schnitte</b> – jeder in einem Zug!`;
  return `${hello} ${body}${tail}`;
}

/** Warte-Satz, wenn der Auftrag schon läuft. */
export function waitText(o, step) {
  const c = getCustomer(o && o.customer);
  const hurried = c && c.temper === 'hurried';
  if (step === 'pack') return hurried ? 'Fertig? Super – jetzt nur noch einpacken!' : 'Oh, ist sie schon fertig? Ich bin gespannt!';
  if (step === 'shelf') return 'Hast du alle Sorten da? Ich warte hier.';
  const v = o && VOICE[o.customer];
  if (v && (friendState(o.customer).hearts || 0) >= 1) return v.wait;
  return hurried ? 'Ich warte … aber nicht zu lange, ja?' : 'Lass dir Zeit, ich schaue mich so lange um.';
}

/** Reaktion bei der Übergabe, je nach Sternen. */
export function thanksText(name, stars, seed = 0) {
  const s = stars || 0;
  const v = VOICE[name];
  if (v && s >= 3.75 && seed % 2 === 0) return v.thanks;
  if (s >= 4.75) return pick(['Wunderschön! Genau so hab ich sie mir vorgestellt!', 'Perfekt! Die zeige ich allen!', 'Wow – die riecht himmlisch!'], seed);
  if (s >= 3.75) return pick(['Die ist richtig toll, danke!', 'Sehr schön geworden, danke dir!', 'Oh, die gefällt mir!'], seed);
  if (s >= 2.75) return pick(['Ganz nett, danke.', 'Danke – fast wie gewünscht.', 'Passt schon, danke!'], seed);
  return pick(['Hm … beim nächsten Mal vielleicht genauer?', 'Nicht ganz, was ich wollte …', 'Na ja. Danke trotzdem.'], seed);
}
