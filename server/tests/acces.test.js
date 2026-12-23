// Étape 1 : interfaces, modules, rôles et isolation entre jardins (contrôles côté serveur)
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {
  demarrer, arreter, api, formulaire, nouveauJardin, changerConfiguration, nouveauCompte, nouvelEleve, connexion,
  jetonDe, hier, q, qPlateforme, dansLeJardin, trouverJardin, mettreAJourJardin
} from './aide.js';
import { configuration, lireConfiguration, droits } from '../acces.js';

const TOUS = ['cours', 'travail', 'bus', 'presence', 'declarations', 'finance'];
let jetonAdminX, jetonAdminY;

before(async () => {
  await demarrer();
  // x : jardin « déjà inscrit » (configuration par défaut) ; y : autre jardin, pour l'isolation
  await nouveauJardin('jardinx');
  await nouveauJardin('jardiny');
  jetonAdminX = (await connexion('jardinx', 'admin@jardinx.tn')).data.token;
  jetonAdminY = (await connexion('jardiny', 'admin@jardiny.tn')).data.token;
  await nouvelEleve('jardinx', { nom: 'Enfant X1', telPere: '20 111 111' });
  await nouvelEleve('jardiny', { nom: 'Enfant Y1', telPere: '20 222 222' });
  await nouvelEleve('jardiny', { nom: 'Enfant Y2', telPere: '20 222 222' });
  await nouveauCompte('jardinx', { role: 'parent', nom: 'Parent X', telephone: '20 111 111' });
});
after(arreter);

describe('Configuration (acces.js)', () => {
  it('jardins existants : interface A, cours/travail/présence/déclarations, sans bus ni finance', async () => {
    const j = await trouverJardin('jardinx');
    assert.deepEqual(configuration(j), { interfaces: 'A', modules: ['cours', 'travail', 'presence', 'declarations'] });
  });
  it('Finance refusée sans Direction, acceptée avec C', () => {
    assert.ok(lireConfiguration('B', ['finance']).erreur);
    assert.ok(lireConfiguration('A', ['bus', 'finance']).erreur);
    assert.deepEqual(lireConfiguration('C', ['finance', 'bus']), { interfaces: 'C', modules: ['bus', 'finance'] });
    assert.deepEqual(lireConfiguration('A', ['bus']), { interfaces: 'A', modules: ['bus'] });
    assert.ok(lireConfiguration('D', []).erreur);
    assert.ok(lireConfiguration('A', ['piscine']).erreur);
  });
  it('la base refuse aussi Finance sans C', async () => {
    await assert.rejects(qPlateforme(`UPDATE jardins SET interfaces = 'B', modules = '{finance}' WHERE code = 'jardinx'`));
  });
  it('Finance lue dans une ancienne configuration incohérente : retirée', () => {
    assert.deepEqual(configuration({ interfaces: 'B', modules: TOUS }).modules, ['cours', 'travail', 'bus', 'presence', 'declarations']);
  });
});

describe('Isolation entre jardins', () => {
  it("l'admin de X ne voit que les élèves de X", async () => {
    const { status, data } = await api('/data', { token: jetonAdminX });
    assert.equal(status, 200);
    assert.deepEqual(data.eleves.map(e => e.nom), ['Enfant X1']);
    const y = await api('/data', { token: jetonAdminY });
    assert.deepEqual(y.data.eleves.map(e => e.nom).sort(), ['Enfant Y1', 'Enfant Y2']);
  });
  it("supprimer avec le jeton de X l'identifiant d'un élève de Y ne touche pas Y", async () => {
    const [y2] = await dansLeJardin('jardiny', () => q(`SELECT id FROM eleves WHERE nom = 'Enfant Y2'`));
    await api('/eleves/' + y2.id, { token: jetonAdminX, method: 'DELETE' });
    const [{ n }] = await dansLeJardin('jardiny', () => q('SELECT count(*)::int AS n FROM eleves'));
    assert.equal(n, 2);
  });
  it('un jeton signé avec une autre clé est refusé (impossible de changer de jardin)', async () => {
    const faux = jwt.sign({ id: '1', j: 'jardiny' }, 'une-autre-cle');
    assert.equal((await api('/data', { token: faux })).status, 401);
  });
  it("le parent de X ne peut pas se connecter dans Y", async () => {
    assert.equal((await connexion('jardiny', '20 111 111')).status, 401);
    assert.equal((await connexion('jardinx', '20 111 111')).status, 200);
  });
});

describe('Modules désactivés : 403 et données masquées', () => {
  before(async () => {
    await nouveauJardin('jardinm');
    await nouvelEleve('jardinm', { nom: 'Enfant M', telPere: '20 333 333' });
    await nouveauCompte('jardinm', { role: 'parent', nom: 'Parent M', telephone: '20 333 333' });
    await dansLeJardin('jardinm', async () => {
      const [e] = await q(`SELECT id FROM eleves LIMIT 1`);
      await q(`INSERT INTO absences (eleve_id, classe, date, creneau) VALUES ($1, 'Classe A', $2, 'Journée')`, [e.id, hier()]);
      await q(`INSERT INTO publications (type, classe, matiere, date) VALUES ('cours', 'Classe A', 'Arabe', CURRENT_DATE),
        ('travail', 'Classe A', 'Français', CURRENT_DATE + 1)`);
      await q(`INSERT INTO notes_eleves (eleve_id, type, sujet, message) VALUES ($1, 'Santé', 'Fièvre', 'Un peu de fièvre')`, [e.id]);
      await q(`INSERT INTO notifications (pour, type, texte) VALUES ('admin', 'absence', 'abs'), ('admin', 'cours', 'cours'),
        ('admin', 'evenement', 'fête')`);
    });
    // Présence, cours et déclarations désactivés : seul le travail à la maison reste
    await changerConfiguration('jardinm', 'A', ['travail']);
  });

  it("appel refusé quand Présence est désactivée", async () => {
    const t = (await connexion('jardinm', 'admin@jardinm.tn')).data.token;
    const r = await api('/appel', { token: t, method: 'POST', body: { classe: 'Classe A', date: hier(), creneau: 'Journée', absents: [] } });
    assert.equal(r.status, 403);
  });
  it('cours refusés, déclarations refusées (admin et parent)', async () => {
    const t = (await connexion('jardinm', 'admin@jardinm.tn')).data.token;
    const pub = await api('/publications', { token: t, method: 'POST',
      body: formulaire({ type: 'cours', classe: 'Classe A', matiere: 'Arabe', description: 'x' }) });
    assert.equal(pub.status, 403);
    const [e] = await dansLeJardin('jardinm', () => q('SELECT id FROM eleves LIMIT 1'));
    const note = await api('/notes-eleves', { token: t, method: 'POST',
      body: formulaire({ eleveId: e.id, type: 'Santé', sujet: 's', message: 'm' }) });
    assert.equal(note.status, 403);
    const tp = (await connexion('jardinm', '20 333 333')).data.token;
    const rec = await api('/reclamations', { token: tp, method: 'POST', body: formulaire({ type: 'Autre', sujet: 's', message: 'm' }) });
    assert.equal(rec.status, 403);
  });
  it('les données et notifications des modules désactivés ne sont pas renvoyées (mais gardées)', async () => {
    const t = (await connexion('jardinm', 'admin@jardinm.tn')).data.token;
    const { data } = await api('/data', { token: t });
    assert.equal(data.absences.length, 0);
    assert.deepEqual(data.publications.map(p => p.type), ['travail']);
    assert.equal(data.notesEleves.length, 0);
    assert.deepEqual(data.notifications.map(n => n.type), ['evenement']);
    assert.deepEqual(data.droits.modules, ['travail']);
    const tp = (await connexion('jardinm', '20 333 333')).data.token;
    const parent = (await api('/data', { token: tp })).data;
    assert.equal(parent.absences.length, 0);
    assert.equal(parent.notesEleves.length, 0);
    assert.deepEqual(parent.publications.map(p => p.type), ['travail']);
    // Rien n'a été supprimé
    const [{ n }] = await dansLeJardin('jardinm', () => q('SELECT count(*)::int AS n FROM absences'));
    assert.equal(n, 1);
  });
  it('réactiver le module fait réapparaître les données', async () => {
    await changerConfiguration('jardinm', 'A', ['cours', 'travail', 'presence', 'declarations']);
    const t = (await connexion('jardinm', 'admin@jardinm.tn')).data.token;
    const { data } = await api('/data', { token: t });
    assert.equal(data.absences.length, 1);
    assert.equal(data.notesEleves.length, 1);
  });
});

describe('Rôles', () => {
  before(async () => {
    await nouveauJardin('jardinb', { interfaces: 'B', modules: ['cours', 'travail', 'presence', 'declarations'] });
    await nouvelEleve('jardinb', { nom: 'Élève A', classe: 'Classe A', telPere: '20 444 444' });
    await nouvelEleve('jardinb', { nom: 'Élève B', classe: 'Classe B', telPere: '20 555 555' });
    await nouveauCompte('jardinb', { role: 'parent', nom: 'Parent A', telephone: '20 444 444' });
    await nouveauCompte('jardinb', { role: 'prof', nom: 'Prof A', email: 'prof@jardinb.tn', classes: ['Classe A'] });
  });

  it('un parent ne peut pas gérer les élèves', async () => {
    const t = (await connexion('jardinx', '20 111 111')).data.token;
    const r = await api('/eleves', { token: t, method: 'POST', body: formulaire({ nom: 'Intrus', classe: 'Classe A', telPere: '20 999 999' }) });
    assert.equal(r.status, 403);
  });
  it("interface A : l'administration fait l'appel", async () => {
    const r = await api('/appel', { token: jetonAdminX, method: 'POST', body: { classe: 'Classe A', date: hier(), creneau: 'Journée', absents: [] } });
    assert.equal(r.status, 201);
  });
  it("interface B : l'appel et les cours sont faits par les profs, pour leurs classes seulement", async () => {
    const admin = (await connexion('jardinb', 'admin@jardinb.tn')).data.token;
    const appelAdmin = await api('/appel', { token: admin, method: 'POST', body: { classe: 'Classe A', date: hier(), creneau: 'Journée', absents: [] } });
    assert.equal(appelAdmin.status, 403);
    const prof = (await connexion('jardinb', 'prof@jardinb.tn')).data.token;
    assert.ok(prof);
    const ok = await api('/appel', { token: prof, method: 'POST', body: { classe: 'Classe A', date: hier(), creneau: 'Journée', absents: [] } });
    assert.equal(ok.status, 201);
    const autre = await api('/appel', { token: prof, method: 'POST', body: { classe: 'Classe B', date: hier(), creneau: 'Journée', absents: [] } });
    assert.equal(autre.status, 403);
    const cours = await api('/publications', { token: prof, method: 'POST',
      body: formulaire({ type: 'cours', classe: 'Classe A', matiere: 'Maths', description: 'Les chiffres' }) });
    assert.equal(cours.status, 201);
    const coursAutre = await api('/publications', { token: prof, method: 'POST',
      body: formulaire({ type: 'cours', classe: 'Classe B', matiere: 'Maths', description: 'x' }) });
    assert.equal(coursAutre.status, 403);
  });
  it('le prof ne voit que ses classes, sans les numéros des parents, et ne gère pas les élèves', async () => {
    const prof = (await connexion('jardinb', 'prof@jardinb.tn')).data.token;
    const { data } = await api('/data', { token: prof });
    assert.deepEqual(data.eleves.map(e => e.nom), ['Élève A']);
    assert.equal(data.eleves[0].telPere, undefined);
    assert.equal(data.parents, undefined);
    const r = await api('/eleves', { token: prof, method: 'POST', body: formulaire({ nom: 'X', classe: 'Classe A', telPere: '20 999 999' }) });
    assert.equal(r.status, 403);
  });
  it("déclaration du prof à l'administration : invisible pour les parents", async () => {
    const prof = (await connexion('jardinb', 'prof@jardinb.tn')).data.token;
    const [a] = await dansLeJardin('jardinb', () => q(`SELECT id FROM eleves WHERE nom = 'Élève A'`));
    const [b] = await dansLeJardin('jardinb', () => q(`SELECT id FROM eleves WHERE nom = 'Élève B'`));
    const r = await api('/notes-eleves', { token: prof, method: 'POST',
      body: formulaire({ eleveId: a.id, type: 'Comportement', sujet: 'Pour la direction', message: 'm', destinataire: 'administration' }) });
    assert.equal(r.status, 201);
    const horsClasse = await api('/notes-eleves', { token: prof, method: 'POST',
      body: formulaire({ eleveId: b.id, type: 'Comportement', sujet: 's', message: 'm' }) });
    assert.equal(horsClasse.status, 403);
    const parent = (await connexion('jardinb', '20 444 444')).data.token;
    assert.equal((await api('/data', { token: parent })).data.notesEleves.length, 0);
    const admin = (await connexion('jardinb', 'admin@jardinb.tn')).data.token;
    assert.deepEqual((await api('/data', { token: admin })).data.notesEleves.map(n => n.destinataire), ['administration']);
  });
  it("interface retirée : le compte prof est bloqué (connexion et session), pas supprimé", async () => {
    const prof = (await connexion('jardinb', 'prof@jardinb.tn')).data.token;
    await changerConfiguration('jardinb', 'A', ['cours', 'travail', 'presence', 'declarations']);
    const login = await connexion('jardinb', 'prof@jardinb.tn');
    assert.equal(login.status, 403);
    const me = await api('/me', { token: prof });
    assert.equal(me.status, 403);
    assert.equal(me.data.bloque, true);
    const [{ n }] = await dansLeJardin('jardinb', () => q(`SELECT count(*)::int AS n FROM users WHERE role = 'prof'`));
    assert.equal(n, 1);
    await changerConfiguration('jardinb', 'B', ['cours', 'travail', 'presence', 'declarations']);
    assert.equal((await api('/me', { token: prof })).status, 200);
  });
  it("chauffeur : bloqué sans le module Bus ; avec Bus, rien d'autre que son compte", async () => {
    await nouveauCompte('jardinx', { role: 'chauffeur', nom: 'Chauffeur', telephone: '98 000 001' });
    assert.equal((await connexion('jardinx', '98 000 001')).status, 403);
    await changerConfiguration('jardinx', 'A', ['cours', 'travail', 'presence', 'declarations', 'bus']);
    const { status, data } = await connexion('jardinx', '98 000 001');
    assert.equal(status, 200);
    const t = data.token;
    assert.equal((await api('/me', { token: t })).status, 200);
    for (const [chemin, method] of [['/data', 'GET'], ['/users', 'POST'], ['/classes', 'POST'], ['/appel', 'POST'], ['/pdf/jeton', 'POST']])
      assert.equal((await api(chemin, { token: t, method, body: method === 'POST' ? {} : undefined })).status, 403, chemin);
    await changerConfiguration('jardinx', 'A', ['cours', 'travail', 'presence', 'declarations']);
  });
  it('même numéro pour un parent et un prof : la connexion propose les deux espaces', async () => {
    await nouveauCompte('jardinb', { role: 'prof', nom: 'Prof Parent', telephone: '20 444 444', classes: ['Classe B'] });
    const r = await connexion('jardinb', '20 444 444');
    assert.equal(r.status, 200);
    assert.equal(r.data.token, undefined);
    assert.deepEqual(r.data.choix.map(c => c.role).sort(), ['parent', 'prof']);
    const prof = r.data.choix.find(c => c.role === 'prof');
    const ok = await connexion('jardinb', '20 444 444', { compte: prof.id });
    assert.equal(ok.data.user.role, 'prof');
    // Espace Profs retiré : connexion directe dans l'espace Parents
    await changerConfiguration('jardinb', 'A', ['cours', 'travail', 'presence', 'declarations']);
    const parent = await connexion('jardinb', '20 444 444');
    assert.equal(parent.data.user.role, 'parent');
    await changerConfiguration('jardinb', 'B', ['cours', 'travail', 'presence', 'declarations']);
  });
});

describe('Admin principal et Direction', () => {
  it("le compte créé à l'inscription est le seul principal ; il ne peut pas être supprimé", async () => {
    const autre = await nouveauCompte('jardinx', { role: 'admin', nom: 'Second admin', email: 'second@jardinx.tn' });
    const principaux = await dansLeJardin('jardinx', () => q('SELECT email FROM users WHERE principal'));
    assert.deepEqual(principaux.map(p => p.email), ['admin@jardinx.tn']);
    const [p] = await dansLeJardin('jardinx', () => q('SELECT id FROM users WHERE principal'));
    const r = await api('/users/' + p.id, { token: jetonDe('jardinx', autre), method: 'DELETE' });
    assert.equal(r.status, 403);
  });
  it("interface C : le principal a aussi l'espace Direction, pas les autres admins", async () => {
    const c = await nouveauJardin('jardinc', { interfaces: 'C', modules: ['finance'] });
    const t = (await connexion('jardinc', 'admin@jardinc.tn')).data;
    assert.deepEqual(t.droits.roles, ['admin', 'direction']);
    assert.deepEqual(t.droits.espaces, ['administration', 'direction']);
    assert.equal(t.droits.principal, true);
    assert.deepEqual(droits(c, { role: 'admin', principal: false }).roles, ['admin']);
    // En A ou B : seulement l'espace Administration
    const x = (await connexion('jardinx', 'admin@jardinx.tn')).data;
    assert.deepEqual(x.droits.espaces, ['administration']);
  });
  it('migration : sans principal, le plus ancien admin le devient ; un compte direction reste direction', async () => {
    const j = await trouverJardin('jardinc');
    await nouveauCompte('jardinc', { role: 'direction', nom: 'Co-directrice', email: 'codir@jardinc.tn' });
    await dansLeJardin('jardinc', () => q('UPDATE users SET principal = false'));
    await dansLeJardin('jardinc', () => mettreAJourJardin(j));
    const [p] = await dansLeJardin('jardinc', () => q('SELECT email FROM users WHERE principal'));
    assert.equal(p.email, 'admin@jardinc.tn');
    const [d] = await dansLeJardin('jardinc', () => q(`SELECT role FROM users WHERE email = 'codir@jardinc.tn'`));
    assert.equal(d.role, 'direction');
  });
});
