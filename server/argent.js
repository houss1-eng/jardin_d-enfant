/* =========================================================
   Montants en dinars tunisiens : toujours en millimes entiers (1 DT = 1000 millimes), jamais de nombre à virgule.
   « 1 234,500 » ou « 1234.5 » → 1234500 ; 1234500 → « 1 234,500 DT »
   ========================================================= */

// Texte saisi → millimes (entier), ou null si invalide. Aucun calcul en virgule flottante : on découpe le texte.
export function versMillimes(v) {
  const t = String(v ?? '').trim().replace(/[\s  ]/g, '').replace(/(DT|TND|د\.?ت)$/i, '');
  const m = /^(\d{1,9})(?:[.,](\d{1,3}))?$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 1000 + Number((m[2] || '').padEnd(3, '0'));
}

// Millimes → « 1 234,500 DT » (3 décimales). Entier exigé : un montant faux se voit tout de suite.
export function formatDinars(millimes, { unite = true } = {}) {
  const n = Number(millimes);
  if (!Number.isSafeInteger(n)) throw new Error('Montant invalide : ' + millimes);
  const signe = n < 0 ? '-' : '', a = Math.abs(n);
  const dinars = String(Math.trunc(a / 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${signe}${dinars},${String(a % 1000).padStart(3, '0')}${unite ? ' DT' : ''}`;
}

// Somme renvoyée par PostgreSQL (BIGINT → texte) → nombre entier
export const entierBase = v => (v == null ? 0 : Number(v));

// « 2026-09 » ou « 2026-09-01 » → « 2026-09-01 » (premier du mois), ou null
export function moisValide(v) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])(?:-01)?$/.exec(String(v ?? '').trim());
  return m ? `${m[1]}-${m[2]}-01` : null;
}
// Mois suivant (« 2026-12-01 » → « 2027-01-01 »)
export function moisSuivant(mois) {
  const [a, m] = mois.split('-').map(Number);
  return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`;
}
// Mois de l'année scolaire ? (début septembre, fin juin par défaut : juillet et août ne sont pas facturés)
export function moisScolaire(mois, debut = 9, fin = 6) {
  const m = Number(mois.slice(5, 7));
  return debut <= fin ? m >= debut && m <= fin : m >= debut || m <= fin;
}
// Mois facturés de « depuis » à « jusqua » inclus
export function moisFactures(depuis, jusqua, debut = 9, fin = 6) {
  const liste = [];
  for (let m = depuis; m <= jusqua && liste.length < 600; m = moisSuivant(m)) if (moisScolaire(m, debut, fin)) liste.push(m);
  return liste;
}
