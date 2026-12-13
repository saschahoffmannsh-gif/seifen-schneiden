// SS-37: Kunden sprechen. Wunsch in der eigenen Stimme (aus dem echten Auftrag gebaut)
// und eine Reaktion bei der Übergabe. Rein textlich – die genauen Anteile stehen auf dem Bon.
import { getCustomer, friendState } from './customers.js';
import { DEFAULT_SHAPE } from './shapes.js';

const pick = (a, seed) => a[Math.abs(seed | 0) % a.length];
function seedOf(o) { return (o && (o.id * 7 + (o.customer || '').length * 13)) || 0; }

const HELLO = {
  calm: ['Guten Tag! Ganz in Ruhe:', 'Hallo, schön warm hier drin!', 'Grüß dich!'],
  steady: ['Hallo! Ich hätte gern …', 'Hi! Kannst du mir was zaubern?', 'Hallo! Ich weiß genau, was ich will:'],
  hurried: ['Hi, schnell gesagt:', 'Hallo! Kurz und knapp:', 'Hey! Ich hab nicht viel Zeit:'],
};
const REGULAR = ['Da bin ich wieder!', 'Hallo, du schon wieder – wie schön!', 'Mein Lieblingsladen!'];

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
  const hello = hearts >= 2 ? pick(REGULAR, seed) : pick(HELLO[(c && c.temper) || 'steady'], seed);
  const items = o.items || [o];
  let body;
  if (items.length === 1) body = `Ich hätte gern ${mixPhrase(items[0].mix)}.`;
  else {
    const names = [...new Set(items.flatMap((it) => it.mix.map((m) => m.soap.name)))];
    const nw = items.length === 2 ? 'Zwei' : items.length === 3 ? 'Drei' : items.length === 4 ? 'Vier' : String(items.length);
    body = `${nw} Seifen, bitte – mit ${names.slice(0, 3).map((n) => `<b>${n}</b>`).join(', ')}${names.length > 3 ? ' und mehr' : ''}. Die genauen Mischungen stehen auf meinem Bon.`;
  }
  const extra = [];
  const it0 = items[0];
  if (it0.shape && it0.shape !== DEFAULT_SHAPE && it0.shape.id !== 'klassisch') extra.push(`In ${it0.shape.name === 'Herz' ? 'Herzform' : 'der Form „' + it0.shape.name + '“'}`);
  if (it0.additive) extra.push(`dazu ${it0.additive.name}`);
  if (it0.lux) extra.push(`und ein Hauch <b>${it0.lux.soap.name}</b>`);
  let tail = extra.length && items.length === 1 ? ' ' + extra.join(', ') + '.' : '';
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
  return hurried ? 'Ich warte … aber nicht zu lange, ja?' : 'Lass dir Zeit, ich schaue mich so lange um.';
}

/** Reaktion bei der Übergabe, je nach Sternen. */
export function thanksText(name, stars, seed = 0) {
  const s = stars || 0;
  if (s >= 4.75) return pick(['Wunderschön! Genau so hab ich sie mir vorgestellt!', 'Perfekt! Die zeige ich allen!', 'Wow – die riecht himmlisch!'], seed);
  if (s >= 3.75) return pick(['Die ist richtig toll, danke!', 'Sehr schön geworden, danke dir!', 'Oh, die gefällt mir!'], seed);
  if (s >= 2.75) return pick(['Ganz nett, danke.', 'Danke – fast wie gewünscht.', 'Passt schon, danke!'], seed);
  return pick(['Hm … beim nächsten Mal vielleicht genauer?', 'Nicht ganz, was ich wollte …', 'Na ja. Danke trotzdem.'], seed);
}
