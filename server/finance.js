/* =========================================================
   Tefli — module Finance (seulement avec l'interface C : espace Direction)
   - Tarif mensuel par enfant, remise, supplément bus (si le module Bus est actif et l'enfant affecté à un trajet).
   - Paiements (partiels acceptés) : qui a payé, qui a encaissé (compte connecté). Impayés calculés.
   - Dépenses (Direction) : salaires des profs et chauffeurs, loyer, électricité, eau, carburant, autres.
   - Rien ne se supprime : annulation avec motif, auteur et date, exclue des totaux.
   - Administration : tarifs et paiements, sans dépenses, salaires ni bilan. Parent : ses paiements.
     Direction : tout, tableau de bord, bilan PDF et Excel.
   Montants en millimes (argent.js), jamais en virgule flottante.
   ========================================================= */
import { versMillimes, entierBase, moisValide, moisSuivant, moisFactures } from './argent.js';

export const MODES = { especes: 'Espèces', cheque: 'Chèque', virement: 'Virement', autre: 'Autre' };
export const CATEGORIES = {
  salaire_prof: 'Salaire prof', salaire_chauffeur: 'Salaire chauffeur', loyer: 'Loyer', electricite: 'Électricité',
  eau: 'Eau', carburant: 'Carburant', autre: 'Autre'
};
const DATE_FR = col => `to_char(${col} AT TIME ZONE 'Africa/Tunis', 'DD/MM/YYYY HH24:MI')`;

export function routesFinance(app, o) {
  const { q, auth, exiger, texte, entier, optionnel, aujourdhui, exigerModule, exigerRole, aLeRole, MES_ENFANTS, moduleActif,
    authPdf, pdfBilan, excelBilan, enTetePdf } = o;
  const finance = exigerModule('finance');
  const caisse = [auth, finance, exigerRole('admin', 'direction')];
  const direction = [auth, finance, exigerRole('direction')];
  const moisCourant = () => aujourdhui().slice(0, 7) + '-01';

  async function parametres() {
    const [r] = await q(`SELECT valeur FROM parametres WHERE cle = 'finance'`);
    return { supplementBus: 0, moisDebut: 9, moisFin: 6, ...(r?.valeur || {}) };
  }
  const montant = (v, nom = 'Montant', min = 1) => {
    const m = versMillimes(v);
    exiger(m != null && m >= min, `${nom} invalide (ex : 150 ou 150,500)`);
    return m;
  };
  const mois = (v, nom = 'Mois') => { const m = moisValide(v); exiger(m, `${nom} invalide`); return m; };
  const date = (v, nom = 'Date') => { exiger(/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')), `${nom} invalide`); exiger(v <= aujourdhui(), `${nom} : pas après aujourd'hui`); return v; };
  const mode = v => { exiger(MODES[v], 'Mode de paiement invalide'); return v; };

  // Période choisie (Direction) : une année, ou un mois de cette année
  function periode(query) {
    const annee = Number.parseInt(query.annee, 10) || Number(aujourdhui().slice(0, 4));
    exiger(annee >= 2000 && annee <= 2100, 'Année invalide');
    const m = query.mois ? Number.parseInt(query.mois, 10) : null;
    exiger(m == null || (m >= 1 && m <= 12), 'Mois invalide');
    const de = `${annee}-${String(m || 1).padStart(2, '0')}-01`;
    const fin = m ? moisSuivant(de) : `${annee + 1}-01-01`;
    return { annee, mois: m, de, fin, dernierMois: m ? de : `${annee}-12-01` };
  }

  // ----- Dû, payé et reste par enfant et par mois (jusqu'au mois en cours) -----
  async function situation(jardin, { eleveIds = null, de = null, a = moisCourant() } = {}) {
    const p = await parametres();
    const busActif = moduleActif(jardin, 'bus');
    const filtre = eleveIds ? 'WHERE t.eleve_id = ANY($1::int[])' : '';
    const [tarifs, payes] = await Promise.all([
      q(`SELECT t.eleve_id, e.nom, e.classe, t.mensuel, t.remise, to_char(t.depuis, 'YYYY-MM-DD') AS depuis,
          EXISTS (SELECT 1 FROM bus_affectations a JOIN bus_trajets bt ON bt.id = a.trajet_id AND bt.actif WHERE a.eleve_id = t.eleve_id) AS bus
        FROM finance_tarifs t JOIN eleves e ON e.id = t.eleve_id ${filtre} ORDER BY e.nom`, eleveIds ? [eleveIds] : []),
      q(`SELECT eleve_id, to_char(mois, 'YYYY-MM-DD') AS mois, sum(montant) AS total FROM finance_paiements
        WHERE annule_le IS NULL AND eleve_id IS NOT NULL ${eleveIds ? 'AND eleve_id = ANY($1::int[])' : ''} GROUP BY eleve_id, mois`,
        eleveIds ? [eleveIds] : [])
    ]);
    const paye = new Map(payes.map(r => [`${r.eleve_id}|${r.mois}`, entierBase(r.total)]));
    return tarifs.map(t => {
      const supplement = busActif && t.bus ? entierBase(p.supplementBus) : 0;
      const du = entierBase(t.mensuel) - entierBase(t.remise) + supplement;
      const debut = de && de > t.depuis ? de : t.depuis;
      const lignes = moisFactures(debut, a, p.moisDebut, p.moisFin).map(m => {
        const pa = paye.get(`${t.eleve_id}|${m}`) || 0;
        return { mois: m.slice(0, 7), du, paye: pa, reste: Math.max(0, du - pa) };
      });
      return { eleveId: String(t.eleve_id), nom: t.nom, classe: t.classe, mensuel: entierBase(t.mensuel), remise: entierBase(t.remise),
        supplementBus: supplement, du, depuis: t.depuis.slice(0, 7), mois: lignes,
        totalReste: lignes.reduce((s, l) => s + l.reste, 0) };
    });
  }
  // Reste à payer d'un mois pour un enfant
  async function resteDuMois(jardin, eleveId, m) {
    const [s] = await situation(jardin, { eleveIds: [eleveId], de: m, a: m });
    exiger(s, "Définissez d'abord le tarif mensuel de cet enfant.");
    const ligne = s.mois.find(l => l.mois === m.slice(0, 7));
    exiger(ligne, 'Ce mois n\'est pas facturé pour cet enfant (avant son premier mois, ou hors année scolaire).');
    return ligne.reste;
  }

  const SQL_PAIEMENTS = `SELECT p.id::text AS id, p.eleve_id::text AS "eleveId", p.eleve_nom AS "eleveNom", p.eleve_classe AS classe,
      to_char(p.mois, 'YYYY-MM') AS mois, p.montant, to_char(p.date, 'YYYY-MM-DD') AS date, p.mode, p.paye_par AS "payePar",
      p.encaisse_par_nom AS "encaissePar", p.note, ${DATE_FR('p.created_at')} AS "saisiLe",
      p.annule_le IS NOT NULL AS annule, p.annule_par_nom AS "annulePar", ${DATE_FR('p.annule_le')} AS "annuleLe",
      p.motif_annulation AS "motifAnnulation" FROM finance_paiements p`;
  const SQL_DEPENSES = `SELECT d.id::text AS id, d.categorie, d.beneficiaire, d.user_id::text AS "userId", to_char(d.mois, 'YYYY-MM') AS mois,
      d.montant, to_char(d.date, 'YYYY-MM-DD') AS date, d.mode, d.description, d.saisi_par_nom AS "saisiPar",
      ${DATE_FR('d.created_at')} AS "saisiLe", d.annule_le IS NOT NULL AS annule, d.annule_par_nom AS "annulePar",
      ${DATE_FR('d.annule_le')} AS "annuleLe", d.motif_annulation AS "motifAnnulation" FROM finance_depenses d`;
  const montants = l => l.map(x => ({ ...x, montant: entierBase(x.montant) }));

  // ----- Bilan d'une période (tableau de bord, PDF, Excel). Revenus et dépenses : par date de paiement ;
  // impayés : mois de la période (jusqu'au mois en cours). Les annulations sont listées mais hors totaux.
  async function bilan(jardin, per) {
    const [paiements, depenses, sit] = await Promise.all([
      q(`${SQL_PAIEMENTS} WHERE p.date >= $1 AND p.date < $2 ORDER BY p.date, p.id`, [per.de, per.fin]).then(montants),
      q(`${SQL_DEPENSES} WHERE d.date >= $1 AND d.date < $2 ORDER BY d.date, d.id`, [per.de, per.fin]).then(montants),
      per.de <= moisCourant() ? situation(jardin, { de: per.de, a: per.dernierMois < moisCourant() ? per.dernierMois : moisCourant() }) : []
    ]);
    const somme = l => l.filter(x => !x.annule).reduce((s, x) => s + x.montant, 0);
    const revenus = somme(paiements), totalDepenses = somme(depenses);
    const impayes = sit.map(s => ({ ...s, mois: s.mois.filter(l => l.reste > 0) })).filter(s => s.mois.length)
      .map(s => ({ ...s, totalReste: s.mois.reduce((t, l) => t + l.reste, 0) }));
    const parCategorie = Object.keys(CATEGORIES).map(c => ({ categorie: c, total: somme(depenses.filter(d => d.categorie === c)) }))
      .filter(x => x.total);
    return { periode: { annee: per.annee, mois: per.mois }, revenus, depenses: totalDepenses, resultat: revenus - totalDepenses,
      impayes: impayes.reduce((t, s) => t + s.totalReste, 0), parCategorie, listePaiements: paiements, listeDepenses: depenses,
      listeImpayes: impayes };
  }

  // ================= ADMINISTRATION ET DIRECTION : tarifs, paiements, impayés =================
  app.get('/api/finance/donnees', ...caisse, async (req, res) => {
    const estDirection = aLeRole(req.jardin, req.user, 'direction');
    const [p, paiements, sit, tarifs, personnel] = await Promise.all([
      parametres(),
      q(`${SQL_PAIEMENTS} ORDER BY p.created_at DESC LIMIT 500`).then(montants),
      situation(req.jardin),
      q(`SELECT eleve_id::text AS "eleveId", mensuel, remise, to_char(depuis, 'YYYY-MM') AS depuis FROM finance_tarifs`)
        .then(l => l.map(t => ({ ...t, mensuel: entierBase(t.mensuel), remise: entierBase(t.remise) }))),
      estDirection ? q(`SELECT id::text AS id, nom, role FROM users WHERE role IN ('prof', 'chauffeur') ORDER BY role, nom`) : []
    ]);
    res.json({ parametres: p, paiements, situation: sit, tarifs, personnel, modes: MODES, categories: estDirection ? CATEGORIES : undefined });
  });

  app.put('/api/finance/tarifs/:eleveId', ...caisse, async (req, res) => {
    const eleveId = entier(req.params.eleveId);
    exiger((await q('SELECT 1 FROM eleves WHERE id = $1', [eleveId])).length, 'Élève introuvable', 404);
    const mensuel = montant(req.body.mensuel, 'Tarif mensuel', 0);
    const remise = req.body.remise === '' || req.body.remise == null ? 0 : montant(req.body.remise, 'Remise', 0);
    exiger(remise <= mensuel, 'La remise ne peut pas dépasser le tarif');
    const depuis = mois(req.body.depuis || aujourdhui().slice(0, 7), 'Premier mois facturé');
    await q(`INSERT INTO finance_tarifs (eleve_id, mensuel, remise, depuis, modifie_par_nom) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (eleve_id) DO UPDATE SET mensuel = $2, remise = $3, depuis = $4, modifie_par_nom = $5, modifie_le = now()`,
      [eleveId, mensuel, remise, depuis, req.user.nom]);
    res.json({ ok: true });
  });

  // Paiement d'un mois : partiel accepté, jamais plus que le reste à payer
  app.post('/api/finance/paiements', ...caisse, async (req, res) => {
    const b = req.body;
    const [eleve] = await q('SELECT id, nom, classe FROM eleves WHERE id = $1', [entier(b.eleveId)]);
    exiger(eleve, 'Élève introuvable', 404);
    const m = mois(b.mois), somme = montant(b.montant);
    const reste = await resteDuMois(req.jardin, eleve.id, m);
    exiger(reste > 0, 'Ce mois est déjà entièrement payé.');
    exiger(somme <= reste, `Le montant dépasse le reste à payer de ce mois.`);
    const [p] = await q(`INSERT INTO finance_paiements (eleve_id, eleve_nom, eleve_classe, mois, montant, date, mode, paye_par,
        encaisse_par, encaisse_par_nom, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id::text AS id`,
      [eleve.id, eleve.nom, eleve.classe, m, somme, date(b.date || aujourdhui()), mode(b.mode || 'especes'),
        texte(b.payePar, 'Payé par').slice(0, 120), req.user.id, req.user.nom, optionnel(b.note, 300)]);
    res.status(201).json({ ok: true, id: p.id, reste: reste - somme });
  });
  // Annulation (motif obligatoire) : le paiement reste visible, hors totaux
  app.post('/api/finance/paiements/:id/annuler', ...caisse, async (req, res) => {
    const motif = texte(req.body.motif, "Motif de l'annulation").slice(0, 300);
    const r = await q(`UPDATE finance_paiements SET annule_le = now(), annule_par = $2, annule_par_nom = $3, motif_annulation = $4
      WHERE id = $1 AND annule_le IS NULL RETURNING id`, [entier(req.params.id), req.user.id, req.user.nom, motif]);
    exiger(r.length, 'Paiement introuvable ou déjà annulé', 404);
    res.json({ ok: true });
  });

  // ================= PARENT : ses paiements et le reste à payer de ses enfants =================
  app.get('/api/finance/mes-paiements', auth, finance, exigerRole('parent'), async (req, res) => {
    const ids = (await q(`SELECT id FROM eleves WHERE ${MES_ENFANTS}`, [req.user.telCle])).map(r => r.id);
    const [paiements, sit] = await Promise.all([
      q(`${SQL_PAIEMENTS} WHERE p.eleve_id = ANY($1::int[]) AND p.annule_le IS NULL ORDER BY p.date DESC, p.id DESC`, [ids]).then(montants),
      situation(req.jardin, { eleveIds: ids })
    ]);
    res.json({ paiements: paiements.map(({ annulePar, annuleLe, motifAnnulation, ...p }) => p), situation: sit, modes: MODES });
  });

  // ================= DIRECTION : réglages, dépenses, tableau de bord, bilan =================
  app.put('/api/finance/parametres', ...direction, async (req, res) => {
    const supplementBus = req.body.supplementBus === '' || req.body.supplementBus == null ? 0 : montant(req.body.supplementBus, 'Supplément bus', 0);
    const moisDebut = Number(req.body.moisDebut ?? 9), moisFin = Number(req.body.moisFin ?? 6);
    exiger([moisDebut, moisFin].every(m => Number.isInteger(m) && m >= 1 && m <= 12), 'Mois de l\'année scolaire invalides');
    await q(`INSERT INTO parametres (cle, valeur) VALUES ('finance', $1::jsonb) ON CONFLICT (cle) DO UPDATE SET valeur = $1::jsonb`,
      [JSON.stringify({ supplementBus, moisDebut, moisFin })]);
    res.json({ ok: true });
  });

  app.get('/api/finance/depenses', ...direction, async (req, res) => {
    const per = periode(req.query);
    res.json({ depenses: montants(await q(`${SQL_DEPENSES} WHERE d.date >= $1 AND d.date < $2 ORDER BY d.date DESC, d.id DESC`, [per.de, per.fin])) });
  });
  app.post('/api/finance/depenses', ...direction, async (req, res) => {
    const b = req.body;
    exiger(CATEGORIES[b.categorie], 'Catégorie invalide');
    let userId = null, beneficiaire = optionnel(b.beneficiaire, 120);
    if (b.categorie === 'salaire_prof' || b.categorie === 'salaire_chauffeur') {
      const role = b.categorie === 'salaire_prof' ? 'prof' : 'chauffeur';
      const [u] = await q('SELECT id, nom FROM users WHERE id = $1 AND role = $2', [entier(b.userId), role]);
      exiger(u, role === 'prof' ? 'Choisissez le prof' : 'Choisissez le chauffeur');
      userId = u.id; beneficiaire = u.nom;
    }
    const [d] = await q(`INSERT INTO finance_depenses (categorie, beneficiaire, user_id, mois, montant, date, mode, description, saisi_par, saisi_par_nom)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id::text AS id`,
      [b.categorie, beneficiaire, userId, mois(b.mois || aujourdhui().slice(0, 7)), montant(b.montant), date(b.date || aujourdhui()),
        mode(b.mode || 'especes'), optionnel(b.description, 300), req.user.id, req.user.nom]);
    res.status(201).json({ ok: true, id: d.id });
  });
  app.post('/api/finance/depenses/:id/annuler', ...direction, async (req, res) => {
    const motif = texte(req.body.motif, "Motif de l'annulation").slice(0, 300);
    const r = await q(`UPDATE finance_depenses SET annule_le = now(), annule_par = $2, annule_par_nom = $3, motif_annulation = $4
      WHERE id = $1 AND annule_le IS NULL RETURNING id`, [entier(req.params.id), req.user.id, req.user.nom, motif]);
    exiger(r.length, 'Dépense introuvable ou déjà annulée', 404);
    res.json({ ok: true });
  });

  app.get('/api/finance/apercu', ...direction, async (req, res) => {
    res.json(await bilan(req.jardin, periode(req.query)));
  });

  // Bilan PDF et Excel (lien avec jeton court, comme les autres PDF) : Direction seulement
  const exigerDirectionPdf = (req, res, next) => (moduleActif(req.jardin, 'finance') && aLeRole(req.jardin, req.user, 'direction')
    ? next() : res.status(403).type('text/plain; charset=utf-8').send('Bilan réservé à la Direction.'));
  const nomPeriode = per => per.mois ? `${per.annee}-${String(per.mois).padStart(2, '0')}` : String(per.annee);
  app.get('/api/finance/bilan.pdf', authPdf, exigerDirectionPdf, async (req, res) => {
    const per = periode(req.query);
    pdfBilan(res, { bilan: await bilan(req.jardin, per), nomPeriode: nomPeriode(per), jardin: await enTetePdf(req.jardin), modes: MODES, categories: CATEGORIES });
  });
  app.get('/api/finance/bilan.xlsx', authPdf, exigerDirectionPdf, async (req, res) => {
    const per = periode(req.query);
    await excelBilan(res, { bilan: await bilan(req.jardin, per), nomPeriode: nomPeriode(per), jardin: await enTetePdf(req.jardin), modes: MODES, categories: CATEGORIES });
  });

  return { situation, bilan };
}
