/* =========================================================
   Bilan financier en Excel (.xlsx) : résumé, paiements (qui a payé, qui a encaissé), dépenses, impayés.
   Les montants sont écrits en dinars à 3 décimales (format « 0.000 »), calculés depuis les millimes entiers.
   ========================================================= */
import ExcelJS from 'exceljs';

const dinars = m => Number(m) / 1000;   // affichage seulement (le calcul reste en millimes)
const FORMAT = '#,##0.000 "DT"';

export async function excelBilan(res, { bilan, nomPeriode, jardin, modes, categories }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Tefli';
  wb.title = `Bilan ${nomPeriode} — ${jardin.nom}`;
  const style = ws => {
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4630' } };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };

  const r = wb.addWorksheet('Résumé');
  r.columns = [{ header: 'Bilan', key: 'k', width: 28 }, { header: `${jardin.nom} · ${nomPeriode}`, key: 'v', width: 22 }];
  style(r);
  [['Revenus · المداخيل', bilan.revenus], ['Dépenses · المصاريف', bilan.depenses], ['Résultat · النتيجة', bilan.resultat],
    ['Impayés · المتخلدات', bilan.impayes]].forEach(([k, v]) => { r.addRow({ k, v: dinars(v) }).getCell('v').numFmt = FORMAT; });
  r.addRow({});
  for (const c of bilan.parCategorie) r.addRow({ k: `Dépenses — ${categories[c.categorie] || c.categorie}`, v: dinars(c.total) }).getCell('v').numFmt = FORMAT;

  const p = wb.addWorksheet('Paiements');
  p.columns = [
    { header: 'Date', key: 'date', width: 12 }, { header: 'Enfant', key: 'eleve', width: 26 }, { header: 'Classe', key: 'classe', width: 12 },
    { header: 'Mois', key: 'mois', width: 10 }, { header: 'Montant', key: 'montant', width: 16 }, { header: 'Mode', key: 'mode', width: 12 },
    { header: 'Payé par', key: 'payePar', width: 22 }, { header: 'Encaissé par', key: 'encaissePar', width: 22 },
    { header: 'Saisi le', key: 'saisiLe', width: 17 }, { header: 'Statut', key: 'statut', width: 12 },
    { header: 'Annulé par', key: 'annulePar', width: 20 }, { header: 'Annulé le', key: 'annuleLe', width: 17 }, { header: 'Motif', key: 'motif', width: 30 }
  ];
  style(p);
  for (const x of bilan.listePaiements) {
    const row = p.addRow({ date: x.date, eleve: x.eleveNom, classe: x.classe, mois: x.mois, montant: dinars(x.montant), mode: modes[x.mode] || x.mode,
      payePar: x.payePar, encaissePar: x.encaissePar, saisiLe: x.saisiLe, statut: x.annule ? 'Annulé' : 'Valide',
      annulePar: x.annulePar || '', annuleLe: x.annuleLe || '', motif: x.motifAnnulation || '' });
    row.getCell('montant').numFmt = FORMAT;
    if (x.annule) row.font = { color: { argb: 'FF94A3B8' }, strike: true };
  }
  p.addRow({ eleve: 'Total (hors annulations)', montant: dinars(bilan.revenus) }).font = { bold: true };
  p.lastRow.getCell('montant').numFmt = FORMAT;

  const d = wb.addWorksheet('Dépenses');
  d.columns = [
    { header: 'Date', key: 'date', width: 12 }, { header: 'Catégorie', key: 'categorie', width: 18 }, { header: 'Bénéficiaire', key: 'beneficiaire', width: 24 },
    { header: 'Mois', key: 'mois', width: 10 }, { header: 'Montant', key: 'montant', width: 16 }, { header: 'Mode', key: 'mode', width: 12 },
    { header: 'Description', key: 'description', width: 28 }, { header: 'Saisi par', key: 'saisiPar', width: 20 }, { header: 'Saisi le', key: 'saisiLe', width: 17 },
    { header: 'Statut', key: 'statut', width: 12 }, { header: 'Annulé par', key: 'annulePar', width: 20 }, { header: 'Motif', key: 'motif', width: 30 }
  ];
  style(d);
  for (const x of bilan.listeDepenses) {
    const row = d.addRow({ date: x.date, categorie: categories[x.categorie] || x.categorie, beneficiaire: x.beneficiaire || '', mois: x.mois,
      montant: dinars(x.montant), mode: modes[x.mode] || x.mode, description: x.description || '', saisiPar: x.saisiPar, saisiLe: x.saisiLe,
      statut: x.annule ? 'Annulée' : 'Valide', annulePar: x.annulePar || '', motif: x.motifAnnulation || '' });
    row.getCell('montant').numFmt = FORMAT;
    if (x.annule) row.font = { color: { argb: 'FF94A3B8' }, strike: true };
  }
  d.addRow({ beneficiaire: 'Total (hors annulations)', montant: dinars(bilan.depenses) }).font = { bold: true };
  d.lastRow.getCell('montant').numFmt = FORMAT;

  const i = wb.addWorksheet('Impayés');
  i.columns = [{ header: 'Enfant', key: 'nom', width: 26 }, { header: 'Classe', key: 'classe', width: 12 }, { header: 'Mois', key: 'mois', width: 10 },
    { header: 'Dû', key: 'du', width: 16 }, { header: 'Payé', key: 'paye', width: 16 }, { header: 'Reste à payer', key: 'reste', width: 16 }];
  style(i);
  for (const s of bilan.listeImpayes) for (const l of s.mois) {
    const row = i.addRow({ nom: s.nom, classe: s.classe, mois: l.mois, du: dinars(l.du), paye: dinars(l.paye), reste: dinars(l.reste) });
    ['du', 'paye', 'reste'].forEach(k => { row.getCell(k).numFmt = FORMAT; });
  }
  i.addRow({ nom: 'Total', reste: dinars(bilan.impayes) }).font = { bold: true };
  i.lastRow.getCell('reste').numFmt = FORMAT;

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="bilan-${nomPeriode}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  await wb.xlsx.write(res);
  res.end();
}
