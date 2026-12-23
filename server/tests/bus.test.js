// Module Bus : accès du parent à la position (matin / soir / absent), coupure après la descente,
// notifications sans doublon, trajet impossible à terminer avec un enfant à bord, hors connexion, rôles, isolation.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  demarrer, arreter, api, nouveauJardin, changerConfiguration, nouveauCompte, nouvelEleve, connexion, q, dansLeJardin, notifsDe
} from './aide.js';
import { suiviAutorise, heureEstimee, enfantsBloquants, arretsPasses, distance } from '../bus.js';

const MODULES = ['cours', 'travail', 'presence', 'declarations', 'bus'];
const JARDIN = { lat: 33.8800, lng: 10.1000 };
const A1 = { lat: 33.9000, lng: 10.1000 };      // ~2,2 km au nord du jardin
const A2 = { lat: 33.8950, lng: 10.1000 };
const loin = { lat: 33.9200, lng: 10.1000 };    // ~2,2 km après A1
let admin, chauffeur, autreChauffeur, p1, p2, p3, e1, e2, matin, soir, busId, p1Id, p2Id, adminId;
let t0 = Date.now();
const plusTard = s => new Date(t0 + s * 1000).toISOString();   // heures croissantes pour les positions

before(async () => {
  await demarrer();
  await nouveauJardin('busj', { interfaces: 'A', modules: MODULES });
  admin = (await connexion('busj', 'admin@busj.tn')).data.token;
  [{ id: adminId }] = await dansLeJardin('busj', () => q('SELECT id FROM users WHERE principal'));
  e1 = await nouvelEleve('busj', { nom: 'Yassine', telPere: '20 111 111' });
  e2 = await nouvelEleve('busj', { nom: 'Lina', telPere: '20 222 222' });
  await nouvelEleve('busj', { nom: 'Sans bus', telPere: '20 333 333' });
  p1Id = await nouveauCompte('busj', { role: 'parent', nom: 'Parent 1', telephone: '20 111 111' });
  p2Id = await nouveauCompte('busj', { role: 'parent', nom: 'Parent 2', telephone: '20 222 222' });
  await nouveauCompte('busj', { role: 'parent', nom: 'Parent 3', telephone: '20 333 333' });
  p1 = (await connexion('busj', '20 111 111')).data.token;
  p2 = (await connexion('busj', '20 222 222')).data.token;
  p3 = (await connexion('busj', '20 333 333')).data.token;
});
after(arreter);

describe('Calculs du bus', () => {
  it('règles de suivi : matin, soir, absent', () => {
    const cas = [
      [{ sens: 'matin', statut: null, enCours: true }, true],
      [{ sens: 'matin', statut: 'monte', enCours: true }, true],
      [{ sens: 'matin', statut: 'descendu', enCours: true }, false],
      [{ sens: 'matin', statut: 'absent', enCours: true }, false],
      [{ sens: 'matin', statut: null, absentSignale: true, enCours: true }, false],
      [{ sens: 'matin', statut: null, enCours: false }, false],
      [{ sens: 'soir', statut: null, enCours: true }, false],
      [{ sens: 'soir', statut: 'monte', enCours: true }, true],
      [{ sens: 'soir', statut: 'descendu', enCours: true }, false],
      [{ sens: 'soir', statut: 'absent', enCours: true }, false]
    ];
    for (const [entree, attendu] of cas) assert.equal(suiviAutorise(entree), attendu, JSON.stringify(entree));
  });
  it('heure estimée selon les arrêts restants', () => {
    const points = [{ id: 1, ...A1, heure: '07:30' }, { id: 2, ...A2, heure: '07:40' }, { id: 0, ...JARDIN, heure: '08:00' }];
    const eta1 = heureEstimee({ points, passes: [], position: loin, cibleId: 1 });
    assert.ok(eta1 >= 6 && eta1 <= 8, String(eta1));              // ~2,2 km à 20 km/h
    assert.equal(heureEstimee({ points, passes: [], position: loin, cibleId: 2 }), eta1 + 10);
    assert.equal(heureEstimee({ points, passes: [1], position: A1, cibleId: 1 }), null);   // déjà desservi
    assert.deepEqual(arretsPasses(points, [], A2), [1, 2]);
    assert.ok(distance(A1, loin) > 2000);
  });
  it('terminer : bloqué si à bord ou sans statut', () => {
    assert.equal(enfantsBloquants([{ statut: 'descendu' }, { statut: 'absent' }]).length, 0);
    assert.equal(enfantsBloquants([{ statut: 'monte' }, { statut: null }, { statut: 'absent' }]).length, 2);
  });
});

describe("Administration : bus, chauffeurs, trajets, affectations", () => {
  it('crée chauffeurs, bus, trajets matin et soir', async () => {
    const c = await api('/bus/chauffeurs', { token: admin, method: 'POST', body: { nom: 'Karim', telephone: '98 000 001' } });
    assert.equal(c.status, 201);
    assert.equal(c.data.password, '98000001');
    await api('/bus/chauffeurs', { token: admin, method: 'POST', body: { nom: 'Autre', telephone: '98 000 002' } });
    chauffeur = (await connexion('busj', '98 000 001', { password: '98000001' })).data.token;
    autreChauffeur = (await connexion('busj', '98 000 002', { password: '98000002' })).data.token;
    assert.ok(chauffeur && autreChauffeur);
    const b = await api('/bus/vehicules', { token: admin, method: 'POST',
      body: { numero: '01', matricule: '214 TU 4521', chauffeurId: c.data.id, telephone: '98 000 001', capacite: 1 } });
    assert.equal(b.status, 201);
    busId = b.data.id;
    const m = await api('/bus/trajets', { token: admin, method: 'POST', body: { busId, sens: 'matin', nom: 'Matin A',
      jardinLat: JARDIN.lat, jardinLng: JARDIN.lng, heureJardin: '08:00',
      arrets: [{ nom: 'Arrêt 1', ...A1, heure: '07:30' }, { nom: 'Arrêt 2', ...A2, heure: '07:40' }] } });
    assert.equal(m.status, 201, JSON.stringify(m.data));
    matin = m.data.id;
    const s = await api('/bus/trajets', { token: admin, method: 'POST', body: { busId, sens: 'soir', nom: 'Soir A',
      jardinLat: JARDIN.lat, jardinLng: JARDIN.lng, heureJardin: '16:00',
      arrets: [{ nom: 'Arrêt 2', ...A2, heure: '16:15' }, { nom: 'Arrêt 1', ...A1, heure: '16:25' }] } });
    soir = s.data.id;
    // Heures dans le désordre : refusé
    const faux = await api('/bus/trajets', { token: admin, method: 'POST', body: { busId, sens: 'matin', nom: 'Faux',
      jardinLat: JARDIN.lat, jardinLng: JARDIN.lng, heureJardin: '08:00',
      arrets: [{ nom: 'X', ...A1, heure: '07:50' }, { nom: 'Y', ...A2, heure: '07:40' }] } });
    assert.equal(faux.status, 400);
  });
  it('affecte les enfants ; alerte si la capacité est dépassée', async () => {
    const g = (await api('/bus/gestion', { token: admin })).data;
    const arretsDe = t => g.arrets.filter(a => a.trajetId === t);
    const [m1, m2] = arretsDe(matin), [s2, s1] = arretsDe(soir);
    const r = await api(`/bus/trajets/${matin}/affectations`, { token: admin, method: 'PUT',
      body: { affectations: [{ eleveId: e1, arretId: m1.id }, { eleveId: e2, arretId: m2.id }] } });
    assert.equal(r.status, 200);
    assert.equal(r.data.depassement, 1);
    assert.ok(r.data.alerte.includes('Capacité dépassée'));
    await api(`/bus/trajets/${soir}/affectations`, { token: admin, method: 'PUT',
      body: { affectations: [{ eleveId: e1, arretId: s1.id }, { eleveId: e2, arretId: s2.id }] } });
    await api('/bus/vehicules/' + busId, { token: admin, method: 'PATCH',
      body: { numero: '01', matricule: '214 TU 4521', chauffeurId: g.chauffeurs.find(c => c.nom === 'Karim').id, capacite: 30 } });
  });
  it("le parent, le chauffeur et les autres rôles n'ont pas accès à la gestion", async () => {
    assert.equal((await api('/bus/gestion', { token: p1 })).status, 403);
    assert.equal((await api('/bus/gestion', { token: chauffeur })).status, 403);
    assert.equal((await api('/bus/vehicules', { token: chauffeur, method: 'POST', body: {} })).status, 403);
    assert.equal((await api('/bus/suivi', { token: chauffeur })).status, 403);
    assert.equal((await api('/data', { token: chauffeur })).status, 403);
  });
});

describe('Trajet du matin', () => {
  let course;
  it('avant le démarrage : aucun accès à la position', async () => {
    const { data } = await api('/bus/suivi', { token: p1 });
    assert.equal(data.enfants.length, 2);   // matin et soir
    assert.ok(data.enfants.every(e => !e.visible && !e.enCours));
    assert.deepEqual((await api('/bus/suivi', { token: p3 })).data.enfants, []);   // enfant sans bus
  });
  it("un autre chauffeur ne peut ni démarrer ni voir le trajet", async () => {
    assert.equal((await api(`/chauffeur/trajets/${matin}/demarrer`, { token: autreChauffeur, method: 'POST' })).status, 403);
    assert.deepEqual((await api('/chauffeur/donnees', { token: autreChauffeur })).data.trajets, []);
  });
  it('« Démarrer » : notification « le bus a démarré » une seule fois', async () => {
    const r = await api(`/chauffeur/trajets/${matin}/demarrer`, { token: chauffeur, method: 'POST' });
    assert.equal(r.status, 201);
    course = r.data.courseId;
    t0 = Date.now();
    const encore = await api(`/chauffeur/trajets/${matin}/demarrer`, { token: chauffeur, method: 'POST' });
    assert.equal(encore.status, 200);
    assert.equal(encore.data.courseId, course);
    assert.equal(await notifsDe('busj', p1Id, '%a démarré%'), 1);
    assert.equal(await notifsDe('busj', p2Id, '%a démarré%'), 1);
    assert.equal((await api('/chauffeur/courses/' + course, { token: autreChauffeur })).status, 403);
  });
  it("le chauffeur voit ses arrêts, les noms des enfants et le téléphone du parent", async () => {
    const { data } = await api('/chauffeur/courses/' + course, { token: chauffeur });
    assert.deepEqual(data.arrets.map(a => a.nom), ['Arrêt 1', 'Arrêt 2']);
    assert.deepEqual(data.arrets[0].enfants.map(e => [e.nom, e.telephone]), [['Yassine', '20 111 111']]);
  });
  it('position du bus : visible pour le parent, heure estimée, notification « arrive » une seule fois', async () => {
    const r = await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST',
      body: { positions: [{ ...loin, precision: 10, heure: plusTard(-55) }] } });
    assert.equal(r.data.acceptees, 1);
    // Même seconde : ignorée
    const double = await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST',
      body: { positions: [{ ...loin, precision: 10, heure: plusTard(-54.5) }] } });
    assert.equal(double.data.acceptees, 0);
    const { data } = await api('/bus/suivi', { token: p1 });
    const m = data.enfants.find(e => e.sens === 'matin');
    assert.equal(m.visible, true);
    assert.equal(m.aJour, true);
    assert.ok(m.etaMinutes >= 6 && m.etaMinutes <= 8);
    assert.deepEqual(Object.keys(m.arret).sort(), ['heure', 'lat', 'lng', 'nom']);
    assert.equal(JSON.stringify(data).includes('Lina'), false);          // jamais les autres enfants
    assert.equal(JSON.stringify(data).includes('Arrêt 2'), false);       // ni leurs arrêts
    assert.equal(await notifsDe('busj', p1Id, '%arrive dans environ%'), 1);
    assert.equal(await notifsDe('busj', p2Id, '%arrive dans environ%'), 0);   // 17 min > 10 min
    const r2 = await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST',
      body: { positions: [{ lat: 33.91, lng: 10.1, precision: 10, heure: plusTard(-20) }] } });
    assert.equal(r2.data.acceptees, 1);
    assert.equal(await notifsDe('busj', p1Id, '%arrive dans environ%'), 1);   // pas de doublon
  });
  it("saut de position impossible ignoré ; « presque arrivé » une seule fois", async () => {
    const saut = await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST',
      body: { positions: [{ lat: 35, lng: 10.1, heure: plusTard(-10) }] } });
    assert.equal(saut.data.acceptees, 0);
    for (const s of [20, 30]) assert.equal((await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST',
      body: { positions: [{ ...A1, precision: 8, heure: plusTard(s) }] } })).data.acceptees, 1);
    assert.equal(await notifsDe('busj', p1Id, '%presque arrivé%'), 1);
  });
  it('marquage renvoyé (hors connexion) : compté une fois, une seule notification', async () => {
    const m = { uuid: randomUUID(), eleveId: e1, statut: 'monte', heure: new Date(Date.now() - 30e3).toISOString() };
    const r1 = await api(`/chauffeur/courses/${course}/marquages`, { token: chauffeur, method: 'POST', body: { marquages: [m] } });
    const r2 = await api(`/chauffeur/courses/${course}/marquages`, { token: chauffeur, method: 'POST', body: { marquages: [m] } });
    assert.equal(r1.data.resultats[0].nouveau, true);
    assert.equal(r2.data.resultats[0].nouveau, false);
    assert.equal(await notifsDe('busj', p1Id, '%monté(e) dans le bus%'), 1);
    const [h] = await dansLeJardin('busj', () => q('SELECT heure FROM bus_marquages WHERE uuid = $1', [m.uuid]));
    assert.equal(new Date(h.heure).toISOString(), m.heure);      // heure réelle gardée
    // Heure impossible (bien avant le démarrage) : refusé
    const vieux = await api(`/chauffeur/courses/${course}/marquages`, { token: chauffeur, method: 'POST',
      body: { marquages: [{ uuid: randomUUID(), eleveId: e2, statut: 'monte', heure: new Date(Date.now() - 3600e3).toISOString() }] } });
    assert.equal(vieux.data.resultats[0].ok, false);
  });
  it('le parent signale « ne prend pas le bus » : absent, sans accès à la position', async () => {
    const r = await api('/bus/absence', { token: p2, method: 'POST', body: { eleveId: e2, sens: 'matin' } });
    assert.equal(r.status, 201);
    const lina = (await api('/bus/suivi', { token: p2 })).data.enfants.find(e => e.sens === 'matin');
    assert.equal(lina.statut, 'absent');
    assert.equal(lina.visible, false);
    assert.equal(lina.position, undefined);
  });
  it("« Terminer » refusé tant qu'un enfant est à bord", async () => {
    const r = await api(`/chauffeur/courses/${course}/terminer`, { token: chauffeur, method: 'POST', body: { busVide: true } });
    assert.equal(r.status, 409);
    assert.ok(r.data.erreur.includes('Yassine'));
  });
  it('descendu au jardin : accès coupé ; terminer exige « bus vide »', async () => {
    await api(`/chauffeur/courses/${course}/marquages`, { token: chauffeur, method: 'POST',
      body: { marquages: [{ uuid: randomUUID(), eleveId: e1, statut: 'descendu', heure: new Date().toISOString() }] } });
    const y = (await api('/bus/suivi', { token: p1 })).data.enfants.find(e => e.sens === 'matin');
    assert.equal(y.visible, false);
    assert.equal(y.position, undefined);
    assert.equal(await notifsDe('busj', p1Id, '%arrivé(e) au jardin%'), 1);
    assert.equal((await api(`/chauffeur/courses/${course}/terminer`, { token: chauffeur, method: 'POST', body: {} })).status, 400);
    assert.equal((await api(`/chauffeur/courses/${course}/terminer`, { token: chauffeur, method: 'POST', body: { busVide: true } })).status, 200);
    // Après la fin : plus de position ni de marquage du chauffeur
    assert.equal((await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST', body: { ...A1 } })).status, 409);
    assert.equal((await api(`/chauffeur/trajets/${matin}/demarrer`, { token: chauffeur, method: 'POST' })).status, 409);
  });
  it("l'administration corrige un statut : motif obligatoire, auteur et heure gardés", async () => {
    const sans = await api(`/bus/courses/${course}/corrections`, { token: admin, method: 'POST', body: { eleveId: e2, statut: 'monte' } });
    assert.equal(sans.status, 400);
    const r = await api(`/bus/courses/${course}/corrections`, { token: admin, method: 'POST',
      body: { eleveId: e2, statut: 'descendu', motif: 'Déposée par sa mère au jardin' } });
    assert.equal(r.status, 201);
    const { data } = await api('/bus/courses/' + course, { token: admin });
    const c = data.historique.find(h => h.correction);
    assert.equal(c.par, 'Directeur busj');
    assert.equal(c.source, 'administration');
    assert.ok(c.heure);
    assert.equal(data.historique.length, 4);   // monté, absent (parent), descendu, correction : rien n'est remplacé
  });
});

describe('Trajet du soir', () => {
  let course;
  it('le parent ne voit le bus qu\'une fois son enfant monté', async () => {
    course = (await api(`/chauffeur/trajets/${soir}/demarrer`, { token: chauffeur, method: 'POST' })).data.courseId;
    t0 = Date.now();
    await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST',
      body: { positions: [{ ...JARDIN, precision: 10, heure: plusTard(-55) }] } });
    let y = (await api('/bus/suivi', { token: p1 })).data.enfants.find(e => e.sens === 'soir');
    assert.equal(y.visible, false);
    assert.equal(await notifsDe('busj', p1Id, '%a démarré (Yassine)%'), 1);   // seulement celle du matin
    await api(`/chauffeur/courses/${course}/marquages`, { token: chauffeur, method: 'POST',
      body: { marquages: [{ uuid: randomUUID(), eleveId: e1, statut: 'monte', heure: new Date().toISOString() }] } });
    y = (await api('/bus/suivi', { token: p1 })).data.enfants.find(e => e.sens === 'soir');
    assert.equal(y.visible, true);
    assert.ok(y.position);
    const lina = (await api('/bus/suivi', { token: p2 })).data.enfants.find(e => e.sens === 'soir');
    assert.equal(lina.visible, false);
  });
  it("« arrive dans environ X min » pour un enfant à bord, une seule fois", async () => {
    // Bus à l'arrêt de Lina (1er arrêt), puis vers celui de Yassine (2e arrêt, prévu 10 min plus tard)
    for (const [s, pos] of [[-5, A2], [15, { lat: 33.8990, lng: 10.1 }], [25, { lat: 33.8995, lng: 10.1 }]])
      assert.equal((await api(`/chauffeur/courses/${course}/positions`, { token: chauffeur, method: 'POST', body: { positions: [{ ...pos, precision: 5, heure: plusTard(s) }] } })).data.acceptees, 1);
    assert.equal(await notifsDe('busj', p1Id, '%arrive dans environ % avec Yassine%'), 1);
  });
  it('terminer refusé avec un enfant sans statut ; descendu : accès coupé', async () => {
    const r = await api(`/chauffeur/courses/${course}/terminer`, { token: chauffeur, method: 'POST', body: { busVide: true } });
    assert.equal(r.status, 409);
    assert.ok(r.data.erreur.includes('Sans statut : Lina'));
    await api(`/chauffeur/courses/${course}/marquages`, { token: chauffeur, method: 'POST', body: { marquages: [
      { uuid: randomUUID(), eleveId: e2, statut: 'absent', heure: new Date().toISOString() },
      { uuid: randomUUID(), eleveId: e1, statut: 'descendu', heure: new Date(Date.now() + 1000).toISOString() }] } });
    const y = (await api('/bus/suivi', { token: p1 })).data.enfants.find(e => e.sens === 'soir');
    assert.equal(y.visible, false);
    assert.equal(await notifsDe('busj', p1Id, '%descendu(e) du bus%'), 1);
    assert.equal((await api(`/chauffeur/courses/${course}/terminer`, { token: chauffeur, method: 'POST', body: { busVide: true } })).status, 200);
  });
});

describe('Alerte de retard, ménage des positions, module désactivé, isolation', () => {
  it("alerte à l'administration 30 min après l'heure prévue, une seule fois", async () => {
    const t = await api('/bus/trajets', { token: admin, method: 'POST', body: { busId, sens: 'matin', nom: 'Très tôt',
      jardinLat: JARDIN.lat, jardinLng: JARDIN.lng, heureJardin: '00:01', arrets: [{ nom: 'Minuit', ...A1, heure: '00:00' }] } });
    await api(`/chauffeur/trajets/${t.data.id}/demarrer`, { token: chauffeur, method: 'POST' });
    const heure = new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Tunis', hourCycle: 'h23' });
    if (heure < '00:32') return;   // trop tôt dans la nuit pour ce test
    await api('/bus/en-cours', { token: admin });
    await api('/bus/en-cours', { token: admin });
    const [{ n }] = await dansLeJardin('busj', () => q(`SELECT count(*)::int AS n FROM notifications WHERE pour = 'admin' AND texte LIKE '%Très tôt%pas terminé%'`));
    assert.equal(n, 1);
    const { data } = await api('/bus/en-cours', { token: admin });
    assert.equal(data.courses.find(c => c.trajet === 'Très tôt').retard, true);
  });
  it('positions de plus de 24 heures supprimées ; heures de montée et descente gardées', async () => {
    await dansLeJardin('busj', async () => {
      const [c] = await q('SELECT id FROM bus_courses ORDER BY id LIMIT 1');
      await q(`INSERT INTO bus_positions (course_id, lat, lng, heure) VALUES ($1, 33.9, 10.1, now() - interval '25 hours')`, [c.id]);
    });
    assert.equal((await api('/cron/bus', {})).status, 401);   // sans le secret
    const res = await api('/cron/bus', { headers: { Authorization: 'Bearer ' + process.env.CRON_SECRET } });
    assert.equal(res.status, 200);
    const [{ vieilles, recentes, marquages }] = await dansLeJardin('busj', () => q(`SELECT
      (SELECT count(*)::int FROM bus_positions WHERE heure < now() - interval '24 hours') AS vieilles,
      (SELECT count(*)::int FROM bus_positions) AS recentes, (SELECT count(*)::int FROM bus_marquages) AS marquages`));
    assert.equal(vieilles, 0);
    assert.ok(recentes > 0);
    assert.ok(marquages > 0);
  });
  it('module Bus désactivé : 403 partout, chauffeur bloqué, données gardées', async () => {
    await changerConfiguration('busj', 'A', ['cours', 'travail', 'presence', 'declarations']);
    assert.equal((await api('/bus/gestion', { token: admin })).status, 403);
    assert.equal((await api('/bus/suivi', { token: p1 })).status, 403);
    assert.equal((await api('/chauffeur/donnees', { token: chauffeur })).status, 403);
    assert.equal((await connexion('busj', '98 000 001', { password: '98000001' })).status, 403);
    const [{ n }] = await dansLeJardin('busj', () => q('SELECT count(*)::int AS n FROM bus'));
    assert.equal(n, 1);
    await changerConfiguration('busj', 'A', MODULES);
  });
  it("isolation : l'admin d'un autre jardin ne voit pas ces trajets", async () => {
    await nouveauJardin('busk', { interfaces: 'A', modules: MODULES });
    const autre = (await connexion('busk', 'admin@busk.tn')).data.token;
    assert.deepEqual((await api('/bus/gestion', { token: autre })).data.vehicules, []);
    assert.equal((await api('/bus/courses/1', { token: autre })).status, 404);
    assert.equal((await api('/bus/en-cours', { token: autre })).data.courses.length, 0);
  });
});

