// Module Finance : totaux exacts après paiement partiel et annulation, droits (administration, direction, parent),
// Finance seulement avec l'interface C, bilan PDF et Excel. Montants en millimes.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  demarrer, arreter, api, nouveauJardin, changerConfiguration, nouveauCompte, nouvelEleve, connexion, q, dansLeJardin, aujourdhuiTunis
} from './aide.js';
import { versMillimes, formatDinars, moisFactures, moisScolaire } from '../argent.js';

const MOIS = aujourdhuiTunis().slice(0, 7);
let direction, admin2, parent1, parent2, e1, e2, depuis;

before(async () => {
  await demarrer();
  await nouveauJardin('finj', { interfaces: 'C', modules: ['cours', 'travail', 'presence', 'declarations', 'finance'] });
  direction = (await connexion('finj', 'admin@finj.tn')).data.token;
  await nouveauCompte('finj', { role: 'admin', nom: 'Secrétaire', email: 'secretaire@finj.tn' });
  admin2 = (await connexion('finj', 'secretaire@finj.tn')).data.token;
  e1 = await nouvelEleve('finj', { nom: 'Adam', telPere: '20 100 100' });
  e2 = await nouvelEleve('finj', { nom: 'آدم الطرابلسي', telPere: '20 200 200' });
  await nouveauCompte('finj', { role: 'parent', nom: 'Père Adam', telephone: '20 100 100' });
  await nouveauCompte('finj', { role: 'parent', nom: 'Père 2', telephone: '20 200 200' });
  parent1 = (await connexion('finj', '20 100 100')).data.token;
  parent2 = (await connexion('finj', '20 200 200')).data.token;
  // Le mois en cours est toujours facturé dans ces tests : année scolaire de janvier à décembre
  await api('/finance/parametres', { token: direction, method: 'PUT', body: { supplementBus: '0', moisDebut: 1, moisFin: 12 } });
  depuis = MOIS;
});
after(arreter);

describe('Montants en millimes (jamais de virgule flottante)', () => {
  it('lecture et affichage', () => {
    assert.equal(versMillimes('1 234,5'), 1234500);
    assert.equal(versMillimes('150.250'), 150250);
    assert.equal(versMillimes('0,1') + versMillimes('0,2'), versMillimes('0,3'));   // 0.1 + 0.2 = 0.3 exactement
    assert.equal(versMillimes('12,3456'), null);
    assert.equal(versMillimes('-5'), null);
    assert.equal(formatDinars(1234500), '1 234,500 DT');
    assert.equal(formatDinars(5), '0,005 DT');
    assert.throws(() => formatDinars(1.5));
  });
  it('mois facturés : année scolaire septembre → juin', () => {
    assert.equal(moisScolaire('2026-07-01'), false);
    assert.deepEqual(moisFactures('2026-05-01', '2026-10-01'), ['2026-05-01', '2026-06-01', '2026-09-01', '2026-10-01']);
  });
});

describe('Paiements partiels, annulation, totaux exacts', () => {
  let premier;
  it('tarif avec remise : dû = tarif − remise', async () => {
    assert.equal((await api('/finance/tarifs/' + e1, { token: admin2, method: 'PUT',
      body: { mensuel: '150', remise: '10,500', depuis } })).status, 200);
    await api('/finance/tarifs/' + e2, { token: direction, method: 'PUT', body: { mensuel: '120,750', depuis } });
    const { data } = await api('/finance/donnees', { token: admin2 });
    const adam = data.situation.find(s => s.nom === 'Adam');
    assert.equal(adam.du, 139500);
    assert.equal(adam.totalReste, 139500);
    assert.equal((await api('/finance/tarifs/' + e1, { token: admin2, method: 'PUT', body: { mensuel: '10', remise: '20' } })).status, 400);
  });
  it('paiement partiel : reste à payer ; jamais plus que le reste', async () => {
    const r1 = await api('/finance/paiements', { token: admin2, method: 'POST',
      body: { eleveId: e1, mois: MOIS, montant: '100', mode: 'especes', payePar: 'Père Adam' } });
    assert.equal(r1.status, 201);
    assert.equal(r1.data.reste, 39500);
    premier = r1.data.id;
    const trop = await api('/finance/paiements', { token: admin2, method: 'POST',
      body: { eleveId: e1, mois: MOIS, montant: '39,501', mode: 'especes', payePar: 'Père Adam' } });
    assert.equal(trop.status, 400);
    const r2 = await api('/finance/paiements', { token: direction, method: 'POST',
      body: { eleveId: e1, mois: MOIS, montant: '39,5', mode: 'cheque', payePar: 'Mère Adam' } });
    assert.equal(r2.data.reste, 0);
    const deja = await api('/finance/paiements', { token: direction, method: 'POST',
      body: { eleveId: e1, mois: MOIS, montant: '1', mode: 'especes', payePar: 'X' } });
    assert.equal(deja.status, 400);
    // Qui a encaissé : le compte connecté
    const { data } = await api('/finance/donnees', { token: direction });
    assert.deepEqual(data.paiements.map(p => p.encaissePar).sort(), ['Directeur finj', 'Secrétaire']);
  });
  it('annulation : motif obligatoire, auteur et date gardés, exclue des totaux', async () => {
    assert.equal((await api(`/finance/paiements/${premier}/annuler`, { token: admin2, method: 'POST', body: {} })).status, 400);
    assert.equal((await api(`/finance/paiements/${premier}/annuler`, { token: admin2, method: 'POST', body: { motif: 'Erreur de saisie' } })).status, 200);
    assert.equal((await api(`/finance/paiements/${premier}/annuler`, { token: admin2, method: 'POST', body: { motif: 'encore' } })).status, 404);
    const { data } = await api('/finance/donnees', { token: direction });
    const p = data.paiements.find(x => x.id === premier);
    assert.equal(p.annule, true);
    assert.equal(p.annulePar, 'Secrétaire');
    assert.ok(p.annuleLe);
    assert.equal(data.situation.find(s => s.nom === 'Adam').totalReste, 100000);   // reste remis à 100 DT
    const [{ n }] = await dansLeJardin('finj', () => q('SELECT count(*)::int AS n FROM finance_paiements'));
    assert.equal(n, 2);   // rien n'est supprimé
  });
  it('dépenses (Direction) et tableau : revenus, dépenses, résultat, impayés', async () => {
    const prof = await nouveauCompte('finj', { role: 'prof', nom: 'Prof Salma', email: 'salma@finj.tn' });
    const d1 = await api('/finance/depenses', { token: direction, method: 'POST',
      body: { categorie: 'salaire_prof', userId: prof, montant: '800', mois: MOIS, mode: 'virement' } });
    assert.equal(d1.status, 201);
    await api('/finance/depenses', { token: direction, method: 'POST', body: { categorie: 'loyer', montant: '500,250', beneficiaire: 'Propriétaire' } });
    await api(`/finance/depenses/${d1.data.id}/annuler`, { token: direction, method: 'POST', body: { motif: 'Payé deux fois' } });
    const annee = MOIS.slice(0, 4), mois = Number(MOIS.slice(5, 7));
    const { status, data } = await api(`/finance/apercu?annee=${annee}&mois=${mois}`, { token: direction });
    assert.equal(status, 200);
    assert.equal(data.revenus, 39500);                    // 100 annulé, 39,500 gardé
    assert.equal(data.depenses, 500250);                  // 800 annulé
    assert.equal(data.resultat, 39500 - 500250);
    assert.equal(data.impayes, 100000 + 120750);          // Adam 100 DT, آدم 120,750 DT
    assert.equal(data.listePaiements.length, 2);          // l'annulé reste listé
    assert.deepEqual(data.parCategorie, [{ categorie: 'loyer', total: 500250 }]);
  });
});

describe('Droits', () => {
  it("l'administration enregistre les paiements, sans dépenses, salaires ni bilan", async () => {
    assert.equal((await api('/finance/depenses', { token: admin2 })).status, 403);
    assert.equal((await api('/finance/depenses', { token: admin2, method: 'POST', body: { categorie: 'loyer', montant: '1' } })).status, 403);
    assert.equal((await api('/finance/apercu', { token: admin2 })).status, 403);
    assert.equal((await api('/finance/parametres', { token: admin2, method: 'PUT', body: {} })).status, 403);
    const { data } = await api('/finance/donnees', { token: admin2 });
    assert.deepEqual(data.personnel, []);
    assert.equal(data.categories, undefined);
  });
  it('le parent voit seulement ses paiements, sans les annulations', async () => {
    const { status, data } = await api('/finance/mes-paiements', { token: parent1 });
    assert.equal(status, 200);
    assert.deepEqual(data.paiements.map(p => p.montant), [39500]);
    assert.deepEqual(data.situation.map(s => s.nom), ['Adam']);
    assert.equal((await api('/finance/mes-paiements', { token: parent2 })).data.paiements.length, 0);
    assert.equal((await api('/finance/donnees', { token: parent1 })).status, 403);
    assert.equal((await api('/finance/paiements', { token: parent1, method: 'POST', body: {} })).status, 403);
  });
  it('sans Direction (interface B) : Finance désactivée, aucune donnée de paiement', async () => {
    await changerConfiguration('finj', 'B', ['cours', 'travail', 'presence', 'declarations']);
    assert.equal((await api('/finance/donnees', { token: direction })).status, 403);
    assert.equal((await api('/finance/mes-paiements', { token: parent1 })).status, 403);
    const me = await api('/me', { token: direction });
    assert.deepEqual(me.data.droits.espaces, ['administration']);
    await changerConfiguration('finj', 'C', ['cours', 'travail', 'presence', 'declarations', 'finance']);
  });
  it("isolation : la Direction d'un autre jardin ne voit rien", async () => {
    await nouveauJardin('fink', { interfaces: 'C', modules: ['finance'] });
    const autre = (await connexion('fink', 'admin@fink.tn')).data.token;
    const { data } = await api('/finance/donnees', { token: autre });
    assert.deepEqual([data.paiements.length, data.situation.length], [0, 0]);
  });
});

describe('Bilan PDF et Excel (Direction)', () => {
  it('PDF : réservé à la Direction', async () => {
    const t = (await api('/pdf/jeton', { token: direction, method: 'POST' })).data.jeton;
    const annee = MOIS.slice(0, 4);
    const res = await fetch(`${await baseUrl()}/finance/bilan.pdf?t=${t}&annee=${annee}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    const pdf = Buffer.from(await res.arrayBuffer());
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    const t2 = (await api('/pdf/jeton', { token: admin2, method: 'POST' })).data.jeton;
    assert.equal((await fetch(`${await baseUrl()}/finance/bilan.pdf?t=${t2}&annee=${annee}`)).status, 403);
    if (process.env.BILAN_PDF) (await import('node:fs')).writeFileSync(process.env.BILAN_PDF, pdf);
  });
  it('Excel : totaux identiques au tableau de bord', async () => {
    const t = (await api('/pdf/jeton', { token: direction, method: 'POST' })).data.jeton;
    const annee = MOIS.slice(0, 4);
    const res = await fetch(`${await baseUrl()}/finance/bilan.xlsx?t=${t}&annee=${annee}`);
    assert.equal(res.status, 200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()));
    const resume = wb.getWorksheet('Résumé');
    const valeur = libelle => resume.getRows(2, 4).find(r => String(r.getCell(1).value).startsWith(libelle)).getCell(2).value;
    const { data } = await api(`/finance/apercu?annee=${annee}`, { token: direction });
    assert.equal(Math.round(valeur('Revenus') * 1000), data.revenus);
    assert.equal(Math.round(valeur('Dépenses') * 1000), data.depenses);
    assert.equal(Math.round(valeur('Impayés') * 1000), data.impayes);
    const paiements = wb.getWorksheet('Paiements');
    const lignes = paiements.getRows(2, data.listePaiements.length).map(r => [r.getCell(7).value, r.getCell(8).value]);
    assert.ok(lignes.some(([p, e]) => p === 'Père Adam' && e === 'Secrétaire'));
  });
});

async function baseUrl() { return (await import('./aide.js')).baseDeTest(); }
