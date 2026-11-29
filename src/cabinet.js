// CSS-Farbe einer Sorte (Bestellzettel, Menü). Das eigentliche Regal lebt in apothecary.js.
export const soapCss = (s) => `rgb(${s.base.map((c) => Math.round(c * 255)).join(',')})`;
