/* =========================================================
   Documents PDF (pdfkit) : liste des élèves d'une classe
   Polices standard (Helvetica) : accents français OK, pas d'emoji.
   Texte en arabe (noms de classes, d'élèves) : police Amiri (dossier polices/).
   ========================================================= */
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { formatDinars } from './argent.js';

// Couleurs de Tefli : vert + bande de couleurs ; en-tête au nom et au logo du jardin d'enfants
const BLEU = '#2e7d32', NUIT = '#1d4630', GRIS = '#55615a', TRAIT = '#dfe9d8', FOND = '#f4f9f1';
const CASES = ['#4694c1', '#c8202a', '#e7892c', '#ae4488', '#f6c539', '#db1779', '#b6cb2e'];
// Couleurs du jardin (tirées de son logo) : en-tête = couleur principale très foncée, bande = ses couleurs
const fonce = (hex, f) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
function couleursPdf(doc) {
  const c = doc.jardin.couleurs;
  if (!c?.primaire) return { nuit: NUIT, cases: CASES };
  return { nuit: fonce(c.primaire, 0.42), cases: c.cases?.length ? c.cases : [c.primaire, c.accent] };
}
const MARGE = 40;
const ARABE = fileURLToPath(new URL('./polices/Amiri-Regular.ttf', import.meta.url));
const ARABE_GRAS = fileURLToPath(new URL('./polices/Amiri-Bold.ttf', import.meta.url));

// Police selon le texte : Amiri s'il contient de l'arabe (espaces entre les mots \u00E9largis), sinon Helvetica
const arabe = texte => /[\u0600-\u06FF]/.test(String(texte ?? ''));
const police = (doc, texte, gras = false) =>
  doc.font(arabe(texte) ? (gras ? 'Arabe-Gras' : 'Arabe') : (gras ? 'Helvetica-Bold' : 'Helvetica'));
const espaceMots = texte => (arabe(texte) ? 3 : 0);

// Espaces insécables du format français → espace simple (absents des polices standard).
// Arabe : pdfkit (fontkit) lie les lettres et affiche un texte arabe de droite à gauche ; un libellé qui mêle
// français et arabe garde un seul mot arabe (sinon l'ordre des mots arabes n'est pas fiable).
const net = t => String(t ?? '').replace(/[  ]/g, ' ');
const aujourdhui = () => net(new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Tunis' }));

// jardin = { nom, logo (Buffer PNG/JPEG ou null) }
function nouveauDocument(res, nomFichier, titre, jardin, layout = 'portrait') {
  const doc = new PDFDocument({ size: 'A4', layout, margin: MARGE, bufferPages: true, info: { Title: titre, Author: jardin.nom } });
  doc.jardin = jardin;
  res.setHeader('Content-Type', 'application/pdf');
  doc.registerFont('Arabe', ARABE);
  doc.registerFont('Arabe-Gras', ARABE_GRAS);
  // Nom en arabe : « filename » en ASCII, « filename* » avec le vrai nom
  res.setHeader('Content-Disposition',
    `inline; filename="${nomFichier.replace(/[^\w.-]+/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nomFichier)}`);
  res.setHeader('Cache-Control', 'no-store');
  doc.pipe(res);
  return doc;
}

function entete(doc, titre, sousTitre) {
  const l = doc.page.width;
  const { nuit, cases } = couleursPdf(doc);
  doc.rect(0, 0, l, 70).fill(nuit);
  // Bande aux couleurs des 7 cubes du logo sous l'en-tête
  cases.forEach((c, i) => doc.rect(i * l / cases.length, 70, l / cases.length + 1, 4).fill(c));
  // Logo du jardin (en largeur) dans un rectangle blanc arrondi
  let x = MARGE;
  const { nom, logo } = doc.jardin;
  if (logo) {
    try {
      doc.roundedRect(MARGE - 1, 8, 94, 54, 8).fill('#ffffff');
      doc.image(logo, MARGE + 1, 10, { fit: [90, 50], align: 'center', valign: 'center' });
      x = MARGE + 104;
    } catch { /* format d'image non lu par pdfkit (WEBP, GIF) : sans logo */ }
  }
  police(doc.fillColor('#ffffff'), nom, true).fontSize(18).text(net(nom), x, 18, { width: l - x - MARGE - 110, lineBreak: false, ellipsis: true,
    wordSpacing: espaceMots(nom) });
  doc.font('Helvetica').fontSize(9).fillColor('#cfe3d4').text("Jardin d'enfants · Tefli", x, 42);
  doc.fontSize(9).text(`Édité le ${aujourdhui()}`, MARGE, 42, { width: l - 2 * MARGE, align: 'right' });
  police(doc.fillColor(nuit), titre, true).fontSize(16).text(titre, MARGE, 90, { wordSpacing: espaceMots(titre) });
  if (sousTitre) doc.font('Helvetica').fontSize(10).fillColor(GRIS).text(sousTitre, MARGE, doc.y + 2);
  doc.moveDown(1);
}

// Numéros de page en bas de chaque page
function piedDePage(doc) {
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    const bas = doc.page.height - 28;
    doc.page.margins.bottom = 0;
    police(doc, doc.jardin.nom).fontSize(8).fillColor(GRIS)
      .text(`${net(doc.jardin.nom)} · page ${i + 1} / ${pages.count}`, MARGE, bas, { width: doc.page.width - 2 * MARGE, align: 'center' });
  }
}

function sousTitreSection(doc, texte) {
  place(doc, 40);
  doc.moveDown(0.6).font('Helvetica-Bold').fontSize(12).fillColor(couleursPdf(doc).nuit).text(texte, MARGE);
  doc.moveDown(0.3);
}

// Nouvelle page si la place manque
function place(doc, hauteur) {
  if (doc.y + hauteur > doc.page.height - MARGE - 20) { doc.addPage(); doc.y = MARGE; }
}

// Tableau : colonnes [{ titre, largeur (fraction), align }], lignes [[...]] ; en-tête répété sur chaque page
function tableau(doc, colonnes, lignes, { total, couleurs } = {}) {
  const largeurTotale = doc.page.width - 2 * MARGE;
  const larg = colonnes.map(c => c.largeur * largeurTotale);
  const H = 20;
  const ligne = (cellules, y, style) => {
    let x = MARGE;
    if (style.fond) doc.rect(MARGE, y, largeurTotale, H).fill(style.fond);
    cellules.forEach((c, i) => {
      police(doc, c, style.gras).fontSize(style.taille || 9)
        .fillColor(style.couleurs?.[i] || style.couleur || '#1e293b')
        .text(net(c), x + 5, y + 6, { width: larg[i] - 10, height: H - 8, align: colonnes[i].align || 'left', lineBreak: false, ellipsis: true,
          wordSpacing: espaceMots(c) });
      x += larg[i];
    });
    doc.moveTo(MARGE, y + H).lineTo(MARGE + largeurTotale, y + H).lineWidth(0.5).strokeColor(TRAIT).stroke();
  };
  // doc.text() déplace doc.y : on part toujours de la position mémorisée avant la ligne
  const ecrire = (cellules, style) => { const y = doc.y; ligne(cellules, y, style); doc.y = y + H; };
  const titres = () => { place(doc, H * 2); ecrire(colonnes.map(c => c.titre), { fond: '#e8eeff', gras: true, couleur: '#334155', taille: 8.5 }); };
  titres();
  lignes.forEach((l, k) => {
    if (doc.y + H > doc.page.height - MARGE - 20) { doc.addPage(); doc.y = MARGE; titres(); }
    ecrire(l, { fond: k % 2 ? '#fafbff' : null, couleurs: couleurs?.[k] });
  });
  if (total) { place(doc, H); ecrire(total, { fond: FOND, gras: true }); }
  doc.x = MARGE;
  doc.moveDown(0.5);
}

// ================= LISTE DES ÉLÈVES D'UNE CLASSE =================
export function pdfListeClasse(res, { classe, eleves, jardin }) {
  const d = new Date(), an = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  const doc = nouveauDocument(res, `liste-${classe.replace(/\s+/g, '-')}.pdf`, `Liste des élèves — ${classe}`, jardin);
  entete(doc, classe, `Liste des élèves · ${eleves.length} élève(s) · Année scolaire ${an}-${an + 1}`);
  if (!eleves.length) {
    doc.font('Helvetica-Oblique').fontSize(11).fillColor(GRIS).text('Aucun élève dans cette classe.', MARGE);
  } else {
    tableau(doc, [
      { titre: 'N°', largeur: 0.07, align: 'center' },
      { titre: 'Nom et prénom', largeur: 0.30 },
      { titre: 'Né(e) le', largeur: 0.13 },
      { titre: 'Tél. père', largeur: 0.17 },
      { titre: 'Tél. mère', largeur: 0.17 },
      { titre: 'Observations', largeur: 0.16 }
    ], eleves.map((e, i) => [i + 1, e.nom, e.naissance || '—', e.tel_pere || '—', e.tel_mere || '—', '']));
  }
  piedDePage(doc);
  doc.end();
}

// ================= BILAN FINANCIER (Direction) =================
// bilan : voir finance.js (montants en millimes) ; qui a payé et qui a encaissé pour chaque paiement.
// Les opérations annulées sont listées (barrées en gris, motif) mais hors des totaux.
export function pdfBilan(res, { bilan, nomPeriode, jardin, modes, categories }) {
  const dt = m => formatDinars(m);
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const titrePeriode = bilan.periode.mois ? `${MOIS[bilan.periode.mois - 1]} ${bilan.periode.annee}` : `année ${bilan.periode.annee}`;
  const doc = nouveauDocument(res, `bilan-${nomPeriode}.pdf`, `Bilan financier — ${titrePeriode}`, jardin, 'landscape');
  entete(doc, 'Bilan financier', `Période : ${titrePeriode} · Montants en dinars (DT), 3 décimales`);
  // Titre arabe à part (texte entièrement arabe : affiché de droite à gauche), aligné à droite
  doc.font('Arabe-Gras').fontSize(16).fillColor(couleursPdf(doc).nuit)
    .text('الحصيلة المالية', MARGE, 88, { width: doc.page.width - 2 * MARGE, align: 'right', wordSpacing: 3 });
  doc.x = MARGE; doc.y = 130;

  // Résumé
  tableau(doc, [
    { titre: 'Revenus · المداخيل', largeur: 0.25, align: 'right' },
    { titre: 'Dépenses · المصاريف', largeur: 0.25, align: 'right' },
    { titre: 'Résultat · النتيجة', largeur: 0.25, align: 'right' },
    { titre: 'Impayés · المتخلدات', largeur: 0.25, align: 'right' }
  ], [[dt(bilan.revenus), dt(bilan.depenses), dt(bilan.resultat), dt(bilan.impayes)]],
  { couleurs: [[null, null, bilan.resultat < 0 ? '#c62828' : '#2e7d32', bilan.impayes ? '#c62828' : null]] });

  const gris = '#94a3b8';
  sousTitreSection(doc, `Paiements reçus (${bilan.listePaiements.filter(p => !p.annule).length})`);
  if (bilan.listePaiements.length) {
    tableau(doc, [
      { titre: 'Date', largeur: 0.08 }, { titre: 'Enfant', largeur: 0.17 }, { titre: 'Classe', largeur: 0.08 },
      { titre: 'Mois', largeur: 0.07 }, { titre: 'Montant', largeur: 0.1, align: 'right' }, { titre: 'Mode', largeur: 0.07 },
      { titre: 'Payé par', largeur: 0.14 }, { titre: 'Encaissé par', largeur: 0.13 }, { titre: 'Annulation', largeur: 0.16 }
    ], bilan.listePaiements.map(p => [p.date.split('-').reverse().join('/'), p.eleveNom, p.classe || '—', p.mois, dt(p.montant),
      modes[p.mode] || p.mode, p.payePar, p.encaissePar, p.annule ? `Annulé (${p.annulePar}) : ${p.motifAnnulation}` : '']),
    { total: ['Total', '', '', '', dt(bilan.revenus), '', '', '', ''],
      couleurs: bilan.listePaiements.map(p => p.annule ? Array(9).fill(gris) : null) });
  } else doc.font('Helvetica-Oblique').fontSize(10).fillColor(GRIS).text('Aucun paiement sur la période.', MARGE);

  sousTitreSection(doc, `Dépenses (${bilan.listeDepenses.filter(d => !d.annule).length})`);
  if (bilan.listeDepenses.length) {
    tableau(doc, [
      { titre: 'Date', largeur: 0.08 }, { titre: 'Catégorie', largeur: 0.13 }, { titre: 'Bénéficiaire', largeur: 0.17 },
      { titre: 'Mois', largeur: 0.07 }, { titre: 'Montant', largeur: 0.1, align: 'right' }, { titre: 'Mode', largeur: 0.07 },
      { titre: 'Saisi par', largeur: 0.14 }, { titre: 'Annulation', largeur: 0.24 }
    ], bilan.listeDepenses.map(d => [d.date.split('-').reverse().join('/'), categories[d.categorie] || d.categorie, d.beneficiaire || d.description || '—',
      d.mois, dt(d.montant), modes[d.mode] || d.mode, d.saisiPar, d.annule ? `Annulée (${d.annulePar}) : ${d.motifAnnulation}` : '']),
    { total: ['Total', '', '', '', dt(bilan.depenses), '', '', ''], couleurs: bilan.listeDepenses.map(d => d.annule ? Array(8).fill(gris) : null) });
  } else doc.font('Helvetica-Oblique').fontSize(10).fillColor(GRIS).text('Aucune dépense sur la période.', MARGE);

  sousTitreSection(doc, `Impayés (${bilan.listeImpayes.length} enfant(s))`);
  if (bilan.listeImpayes.length) {
    tableau(doc, [
      { titre: 'Enfant', largeur: 0.25 }, { titre: 'Classe', largeur: 0.12 }, { titre: 'Mois impayés', largeur: 0.48 },
      { titre: 'Reste à payer', largeur: 0.15, align: 'right' }
    ], bilan.listeImpayes.map(s => [s.nom, s.classe, s.mois.map(l => `${l.mois} (${formatDinars(l.reste, { unite: false })})`).join(', '), dt(s.totalReste)]),
    { total: ['Total', '', '', dt(bilan.impayes)] });
  } else doc.font('Helvetica-Oblique').fontSize(10).fillColor(GRIS).text('Aucun impayé.', MARGE);

  piedDePage(doc);
  doc.end();
}
