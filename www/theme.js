/* =========================================================
   Tefli – thème d'un jardin d'enfants : les couleurs de l'application viennent de son logo.
   Utilisé par l'application (index.html) et par la page du propriétaire (plateforme.html).
   Compatibilité : ES2018 (anciens iPhone), comme app.js.
   ========================================================= */
// Le logo est analysé dans le téléphone (paletteDuLogo) ; le serveur garde { primaire, accent, cases }.
// appliquerTheme() en tire toutes les variables CSS, avec des contrastes lisibles (texte blanc ≥ 4,6:1).
const NOMS_CASES = ['--case-bleu', '--case-rouge', '--case-orange', '--case-violet', '--case-jaune', '--case-rose', '--case-vert'];
const VARIABLES_THEME = ['--primary', '--primary-dark', '--primary-light', '--primary-rgb', '--accent', '--accent-dark',
  '--accent-light', '--accent-rgb', '--sidebar', '--sidebar-hover', '--sidebar-texte'].concat(NOMS_CASES);
const COULEURS_TEFLI = { primaire: '#2e7d32', accent: '#2b6ca8' };
function hexVersRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbVersHex(r, g, b) {
  return '#' + [r, g, b].map(x => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('');
}
function rgbVersHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2;
  if (M === m) return [0, 0, l];
  const d = M - m, s = l > 0.5 ? d / (2 - M - m) : d / (M + m);
  const h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslVersHex(h, s, l) {
  const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return rgbVersHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
function luminance(hex) {
  return hexVersRgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function contraste(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// Même teinte, assez foncée pour du texte blanc dessus
function lisible(h, s) {
  let l = 0.5, c = hslVersHex(h, s, l);
  while (contraste(c, '#fffdf3') < 4.6 && l > 0.05) { l -= 0.02; c = hslVersHex(h, s, l); }
  return { c, l };
}
const borne = (v, min, max) => Math.min(max, Math.max(min, v));
function themeDepuis(couleurs) {
  const [h, s0] = rgbVersHsl(...hexVersRgb(couleurs.primaire));
  const [h2, s20] = rgbVersHsl(...hexVersRgb(couleurs.accent));
  const s = borne(s0, 0.4, 0.85), s2 = borne(s20, 0.4, 0.85);
  const p = lisible(h, s), a = lisible(h2, s2);
  const vives = (couleurs.cases && couleurs.cases.length ? couleurs.cases : [couleurs.primaire, couleurs.accent])
    .map(x => { const c = rgbVersHsl(...hexVersRgb(x)); return hslVersHex(c[0], borne(c[1], 0.5, 0.85), 0.56); });
  const t = {
    '--primary': p.c, '--primary-dark': hslVersHex(h, s, Math.max(0.08, p.l - 0.09)),
    '--primary-light': hslVersHex(h, Math.min(s, 0.6), 0.93), '--primary-rgb': hexVersRgb(p.c).join(', '),
    '--accent': a.c, '--accent-dark': hslVersHex(h2, s2, Math.max(0.08, a.l - 0.09)),
    '--accent-light': hslVersHex(h2, Math.min(s2, 0.6), 0.93), '--accent-rgb': hexVersRgb(a.c).join(', '),
    '--sidebar': hslVersHex(h, Math.min(s, 0.55), 0.17), '--sidebar-hover': hslVersHex(h, Math.min(s, 0.5), 0.24),
    // Texte clair sur le menu foncé : teinte secondaire, très claire (contraste ≥ 7:1)
    '--sidebar-texte': hslVersHex(h2, 0.9, 0.8)
  };
  NOMS_CASES.forEach((v, i) => { t[v] = vives[i % vives.length]; });
  return t;
}
// couleurs = { primaire, accent, cases } du jardin ; null = couleurs de Tefli
function appliquerTheme(couleurs) {
  const style = document.documentElement.style;
  VARIABLES_THEME.forEach(v => style.removeProperty(v));
  let barre = '#1d4630';
  if (couleurs && couleurs.primaire && couleurs.accent) {
    const t = themeDepuis(couleurs);
    Object.keys(t).forEach(v => style.setProperty(v, t[v]));
    barre = t['--sidebar'];
  }
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = barre;
  const barreEtat = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.StatusBar;
  if (barreEtat) barreEtat.setBackgroundColor({ color: barre }).catch(() => {});
}
// Couleurs dominantes du logo (fichier choisi ou adresse du logo) : teintes vives, du plus présent au moins présent.
// Le blanc, le gris, le noir et les contours sont ignorés. null si le logo n'a pas de couleur vive.
async function paletteDuLogo(source) {
  try {
    const img = source instanceof Blob ? await createImageBitmap(source) : await new Promise((ok, ko) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => ok(i);
      i.onerror = ko;
      i.src = source;
    });
    const T = 96, canvas = document.createElement('canvas');
    canvas.width = canvas.height = T;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, T, T);
    const px = ctx.getImageData(0, 0, T, T).data;
    const bacs = Array.from({ length: 36 }, () => ({ poids: 0, h: 0, s: 0, l: 0 }));
    let total = 0;
    for (let k = 0; k < px.length; k += 4) {
      if (px[k + 3] < 200) continue;
      const [h, s, l] = rgbVersHsl(px[k], px[k + 1], px[k + 2]);
      if (s < 0.35 || l < 0.2 || l > 0.85) continue;
      const b = bacs[Math.floor(h / 10) % 36], w = s * (1 - Math.abs(l - 0.5));
      b.poids += w; b.h += h * w; b.s += s * w; b.l += l * w; total += w;
    }
    if (!total) return null;
    const choisies = [];
    bacs.filter(b => b.poids > total * 0.02).sort((a, b) => b.poids - a.poids).forEach(b => {
      const c = { h: b.h / b.poids, s: b.s / b.poids, l: b.l / b.poids };
      const ecart = x => { const d = Math.abs(x.h - c.h) % 360; return Math.min(d, 360 - d); };
      if (choisies.length < 7 && choisies.every(x => ecart(x) >= 28)) choisies.push(c);
    });
    if (!choisies.length) return null;
    const hex = c => hslVersHex(c.h, c.s, c.l);
    const second = choisies[1] || { h: (choisies[0].h + 150) % 360, s: choisies[0].s, l: choisies[0].l };
    return { primaire: hex(choisies[0]), accent: hex(second), cases: choisies.map(hex) };
  } catch (e) {
    return null;   // image illisible : couleurs de Tefli
  }
}
