// Jardin de démonstration dans la base LOCALE (essais à l'écran) : node demo-locale.mjs  (serveur lancé sur PORT)
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { creerJardin, trouverJardin } from './jardins.js';

const url = process.env.DATABASE_URL || '';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) { console.error('Base non locale : refusé.'); process.exit(1); }
const API = `http://localhost:${process.env.PORT_DEMO || 3010}/api`;
const code = 'demo';

if (!(await trouverJardin(code))) {
  await creerJardin({ code, nom: 'Jardin Démo', ville: 'Gabès', telephone: '75 000 000', email: 'admin@demo.tn',
    admin: { nom: 'Directrice Démo', email: 'admin@demo.tn', telephone: '75 000 000', motDePasseHache: await bcrypt.hash('motdepasse', 10) },
    configuration: { interfaces: 'C', modules: ['cours', 'travail', 'bus', 'presence', 'declarations', 'finance'] } });
}
const appel = async (chemin, { token, method = 'GET', body } = {}) => {
  const r = await fetch(API + chemin, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) console.log(method, chemin, r.status, d.erreur);
  return d;
};
const { token } = await appel('/login', { method: 'POST', body: { jardin: code, identifiant: 'admin@demo.tn', password: 'motdepasse' } });
const data = await appel('/data', { token });
if (!data.eleves.length) {

  const enfants = [['Adam Ben Ali', 'Classe A', '20 100 100'], ['Lina Trabelsi', 'Classe A', '20 200 200'],
    ['Youssef Gharbi', 'Classe B', '20 100 100'], ['Mariem Jaziri', 'Classe B', '20 300 300']];
  for (const [nom, classe, tel] of enfants) {
    const f = new FormData();
    f.append('nom', nom); f.append('classe', classe); f.append('telPere', tel); f.append('dateNaissance', '2021-03-10');
    const r = await fetch(API + '/eleves', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: f });
    if (!r.ok) console.log('eleve', r.status, (await r.json()).erreur);
  }
  await appel('/profs', { token, method: 'POST', body: { nom: 'Mme Salma', telephone: '22 333 444', classes: ['Classe A'] } });
  const ch = await appel('/bus/chauffeurs', { token, method: 'POST', body: { nom: 'Ali Chauffeur', telephone: '98 000 001' } });
  const bus = await appel('/bus/vehicules', { token, method: 'POST', body: { numero: '1', matricule: '123 TU 4567', chauffeurId: ch.id, telephone: '98 000 001', capacite: 3 } });
  const tr = await appel('/bus/trajets', { token, method: 'POST', body: { busId: bus.id, sens: 'matin', nom: 'Centre-ville', jardinLat: 33.8815, jardinLng: 10.0982,
    heureJardin: '08:00', arrets: [{ nom: 'Place du marché', lat: 33.889, lng: 10.105, heure: '07:30' }, { nom: 'Avenue Habib Bourguiba', lat: 33.885, lng: 10.101, heure: '07:40' }] } });
  const g = await appel('/bus/gestion', { token });
  const arrets = g.arrets.filter(a => a.trajetId === tr.id);
  const eleves = (await appel('/data', { token })).eleves;
  await appel(`/bus/trajets/${tr.id}/affectations`, { token, method: 'PUT', body: { affectations: eleves.slice(0, 3).map((e, i) => ({ eleveId: e.id, arretId: arrets[i % 2].id })) } });
  for (const e of eleves) await appel('/finance/tarifs/' + e.id, { token, method: 'PUT', body: { mensuel: '120,500', remise: e.nom.startsWith('Lina') ? '20' : '', depuis: '2026-09' } });
  await appel('/finance/paiements', { token, method: 'POST', body: { eleveId: eleves[0].id, mois: '2026-09', montant: '120,500', payePar: 'Le père', mode: 'especes' } });
}
console.log('Jardin démo prêt : admin@demo.tn / motdepasse ; parent 20 100 100 ; prof 22 333 444 ; chauffeur 98 000 001 (mot de passe = numéro)');
process.exit(0);
