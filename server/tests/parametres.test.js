// Inscription avec interfaces et modules, Paramètres (admin principal seulement), comptes des profs
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, arreter, api, formulaire, nouveauJardin, nouveauCompte, connexion, trouverJardin, q, dansLeJardin } from './aide.js';

let principal, second;
before(async () => {
  await demarrer();
  await nouveauJardin('parj', { interfaces: 'C', modules: ['cours', 'travail', 'presence', 'declarations', 'bus', 'finance'] });
  principal = (await connexion('parj', 'admin@parj.tn')).data.token;
  await nouveauCompte('parj', { role: 'admin', nom: 'Second', email: 'second@parj.tn' });
  second = (await connexion('parj', 'second@parj.tn')).data.token;
});
after(arreter);

const demande = champs => formulaire({ nom: 'Les Petits Lions', adminNom: 'Mme Directrice', email: 'dir@lions.tn',
  telephone: '75 111 222', password: 'secret12', ...champs });

describe("Inscription d'un jardin", () => {
  it('Finance refusée sans Direction', async () => {
    const r = await api('/jardins', { method: 'POST', body: demande({ interfaces: 'B', modules: JSON.stringify(['bus', 'finance']) }) });
    assert.equal(r.status, 400);
    assert.ok(r.data.erreur.includes('Direction'));
  });
  it('interfaces et modules gardés ; le directeur est l\'admin principal', async () => {
    const r = await api('/jardins', { method: 'POST', body: demande({ code: 'lions', interfaces: 'C', modules: JSON.stringify(['bus', 'finance', 'cours']) }) });
    assert.equal(r.status, 201);
    const j = await trouverJardin('lions');
    assert.equal(j.interfaces, 'C');
    assert.deepEqual(j.modules, ['cours', 'bus', 'finance']);
    const [u] = await dansLeJardin('lions', () => q('SELECT principal FROM users'));
    assert.equal(u.principal, true);
  });
  it('ancienne application (sans choix) : configuration des jardins déjà inscrits', async () => {
    const r = await api('/jardins', { method: 'POST', body: demande({ code: 'ancienne', email: 'x@y.tn' }) });
    assert.equal(r.status, 201);
    const j = await trouverJardin('ancienne');
    assert.equal(j.interfaces, 'A');
    assert.deepEqual(j.modules, ['cours', 'travail', 'presence', 'declarations']);
  });
});

describe('Paramètres', () => {
  it("seul l'admin principal change les interfaces et les modules", async () => {
    const r = await api('/jardin/configuration', { token: second, method: 'PATCH', body: { interfaces: 'A', modules: [] } });
    assert.equal(r.status, 403);
    const parent = await nouveauCompte('parj', { role: 'parent', nom: 'P', telephone: '20 000 001' });
    void parent;
    const tp = (await connexion('parj', '20 000 001')).data.token;
    assert.equal((await api('/jardin/configuration', { token: tp, method: 'PATCH', body: { interfaces: 'A', modules: [] } })).status, 403);
  });
  it('retirer la Direction retire la Finance ; comptes concernés comptés comme bloqués', async () => {
    await nouveauCompte('parj', { role: 'prof', nom: 'Prof', email: 'prof@parj.tn' });
    await nouveauCompte('parj', { role: 'chauffeur', nom: 'Chauffeur', telephone: '98 111 111' });
    const r = await api('/jardin/configuration', { token: principal, method: 'PATCH',
      body: { interfaces: 'A', modules: ['cours', 'bus', 'finance'] } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.droits.modules, ['cours', 'bus']);
    assert.equal(r.data.bloques, 1);            // le prof (le chauffeur garde le Bus)
    const j = await trouverJardin('parj');
    assert.deepEqual([j.interfaces, j.modules], ['A', ['cours', 'bus']]);
    assert.equal((await connexion('parj', 'prof@parj.tn')).status, 403);
    const r2 = await api('/jardin/configuration', { token: principal, method: 'PATCH', body: { interfaces: 'C', modules: ['finance'] } });
    assert.equal(r2.data.bloques, 1);           // le chauffeur (Bus retiré)
    assert.deepEqual(r2.data.droits.espaces, ['administration', 'direction']);
    assert.equal((await api('/jardin/configuration', { token: principal, method: 'PATCH', body: { interfaces: 'Z' } })).status, 400);
  });
});

describe('Comptes des profs', () => {
  it("interface A : pas d'espace Profs (403)", async () => {
    await api('/jardin/configuration', { token: principal, method: 'PATCH', body: { interfaces: 'A', modules: ['cours'] } });
    const r = await api('/profs', { token: principal, method: 'POST', body: { nom: 'X', telephone: '22 222 222', classes: [] } });
    assert.equal(r.status, 403);
  });
  it("interface B : l'administration crée un prof et lui affecte ses classes", async () => {
    await api('/jardin/configuration', { token: principal, method: 'PATCH', body: { interfaces: 'B', modules: ['cours', 'presence'] } });
    const r = await api('/profs', { token: second, method: 'POST', body: { nom: 'Salma', telephone: '22 333 444', classes: ['Classe B'] } });
    assert.equal(r.status, 201);
    assert.equal(r.data.password, '22333444');
    const login = await connexion('parj', '22 333 444', { password: '22333444' });
    assert.equal(login.data.user.role, 'prof');
    const data = (await api('/data', { token: login.data.token })).data;
    assert.deepEqual(data.mesClasses, ['Classe B']);
    assert.equal((await api('/profs/' + r.data.id, { token: second, method: 'PATCH',
      body: { nom: 'Salma', telephone: '22 333 444', classes: ['Classe A', 'Classe C'] } })).status, 200);
    assert.deepEqual((await api('/data', { token: login.data.token })).data.mesClasses, ['Classe A', 'Classe C']);
    assert.equal((await api('/profs', { token: login.data.token, method: 'POST', body: { nom: 'Y', telephone: '22 999 999' } })).status, 403);
    assert.equal((await api('/profs', { token: second, method: 'POST', body: { nom: 'Z', classes: ['Inconnue'], telephone: '22 000 111' } })).status, 400);
  });
});
