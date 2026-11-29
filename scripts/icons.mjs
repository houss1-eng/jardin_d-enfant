// Génère les images de Tefli (طفلي) à partir du logo de l'application (assets/tefli-logo.png) :
//   icônes PWA (www/icons), logo de la page d'accueil (www/img/tefli-logo.png),
//   sources Capacitor (assets/icon-*.png, splash*.png) → puis « npx capacitor-assets generate » pour Android / iOS.
// server/logo.png n'est PAS touché : c'est le logo du jardin « Le P'tit Créatif » (ancienne version).
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const SOURCE = 'assets/tefli-logo.png';
const BLANC = { r: 255, g: 255, b: 255, alpha: 1 };
const VIDE = { r: 0, g: 0, b: 0, alpha: 0 };
mkdirSync('www/icons', { recursive: true });
mkdirSync('www/img', { recursive: true });

// Logo sans les marges blanches de l'image d'origine
const LOGO = await sharp(SOURCE).trim({ background: '#ffffff', threshold: 12 }).png().toBuffer();

// Logo centré sur un carré blanc, avec une marge (icônes « maskable » et Android : rien n'est coupé)
const carre = async (taille, logoTaille, fond = BLANC) => sharp({ create: { width: taille, height: taille, channels: 4, background: fond } })
  .composite([{ input: await sharp(LOGO).resize(logoTaille, logoTaille, { fit: 'contain', background: VIDE }).png().toBuffer(), gravity: 'center' }]);

// Navigateur / PWA
await (await carre(192, 184)).png().toFile('www/icons/icon-192.png');
await (await carre(512, 492)).png().toFile('www/icons/icon-512.png');
await (await carre(512, 400)).png().toFile('www/icons/icon-maskable-512.png');

// Page d'accueil (choix du jardin) : logo en largeur, fond blanc rendu transparent
// (« couleur vers alpha » : le blanc devient transparent, les bords restent doux sur la carte crème)
const { data, info } = await sharp(LOGO).resize({ width: 640 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const alpha = Buffer.alloc(info.width * info.height * 4);
for (let k = 0; k < info.width * info.height; k++) {
  const c = [data[k * 3], data[k * 3 + 1], data[k * 3 + 2]];
  const a = (255 - Math.min(...c)) / 255;
  for (let j = 0; j < 3; j++) alpha[k * 4 + j] = a ? Math.round((c[j] - (1 - a) * 255) / a) : 0;
  alpha[k * 4 + 3] = Math.round(a * 255);
}
await sharp(alpha, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ palette: true, quality: 92, effort: 10, compressionLevel: 9 }).toFile('www/img/tefli-logo.png');

// Sources Capacitor : icône adaptative Android = premier plan (logo) + arrière-plan (blanc)
await (await carre(1024, 960)).png().toFile('assets/icon-only.png');
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: BLANC } }).png().toFile('assets/icon-background.png');
await (await carre(1024, 660, VIDE)).png().toFile('assets/icon-foreground.png');

// Écran de démarrage : fond blanc + logo au centre
for (const nom of ['splash.png', 'splash-dark.png']) await (await carre(2732, 1400)).png().toFile('assets/' + nom);
console.log('Images de Tefli générées ✔  (Android / iOS : npx capacitor-assets generate --iconBackgroundColor "#ffffff" --splashBackgroundColor "#ffffff")');
