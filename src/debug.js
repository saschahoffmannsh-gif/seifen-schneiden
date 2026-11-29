// Test-Hooks nur im Dev-Server oder mit ?debug=1 — nicht für Produktiv-Spieler.
export const DEBUG = !!(import.meta.env && import.meta.env.DEV)
  || (typeof location !== 'undefined' && /(?:^|[?&])debug=1(?:&|$)/.test(location.search));

export function isDebug() { return DEBUG; }

export function installDebug(hooks) {
  if (!DEBUG || typeof window === 'undefined') return;
  Object.assign(window, hooks);
}
