/* =========================================================
   Tests Tefli : outils communs
   Les tests utilisent une base À PART, sur ce PC uniquement : « tefli_test » (même serveur PostgreSQL que
   DATABASE_URL de server/.env, autre base). Elle est entièrement effacée à chaque lancement.
   Créer la base une fois :  docker exec lepetitcreatif-db createdb -U lepetitcreatif tefli_test
   Lancer :                  npm test   (dossier server)
   ========================================================= */
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const url = new URL(process.env.DATABASE_URL_TEST || process.env.DATABASE_URL || 'postgres://localhost/tefli_test');
if (!process.env.DATABASE_URL_TEST) url.pathname = '/tefli_test';
// Sécurité : jamais une base distante ni une base qui ne finit pas par « _test »
if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname) || !url.pathname.endsWith('_test'))
  throw new Error(`Base de test refusée (${url.hostname}${url.pathname}) : seule une base locale « …_test » est acceptée.`);
process.env.DATABASE_URL = url.toString();
process.env.DATABASE_SSL = 'false';
process.env.TEFLI_TEST = '1';          // le serveur n'écoute pas de port tout seul
process.env.JWT_SECRET = 'secret-des-tests-tefli-0123456789';
process.env.PLATEFORME_CLE = '';
process.env.CRON_SECRET = 'cron-secret-des-tests-0123456789';

const { default: app } = await import('../index.js');
const { pool, q, qPlateforme, dansJardin } = await import('../db.js');
const { creerJardin, trouverJardin, oublierJardin, mettreAJourJardin } = await import('../jardins.js');
const { initialiser } = await import('../seed.js');

export { q, qPlateforme, dansJardin, trouverJardin, mettreAJourJardin };
export const MDP = 'motdepasse';
const hache = () => bcrypt.hash(MDP, 4);

let serveur, base;
export async function demarrer() {
  await initialiser({ reset: true });
  await new Promise(r => { serveur = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${serveur.address().port}/api`;
}
export async function arreter() {
  await new Promise(r => serveur.close(r));
  await pool.end();
}

// Requête HTTP vers l'API : { status, data }
export async function api(chemin, { token, method = 'GET', body, headers: entetes = {} } = {}) {
  const headers = { ...entetes };
  if (token) headers.Authorization = 'Bearer ' + token;
  let corps;
  if (body instanceof FormData) corps = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; corps = JSON.stringify(body); }
  const res = await fetch(base + chemin, { method, headers, body: corps });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
export const formulaire = champs => { const f = new FormData(); for (const [k, v] of Object.entries(champs)) f.append(k, v); return f; };

// Jardin de test accepté, avec son admin principal (admin@<code>.tn)
export async function nouveauJardin(code, configuration = null) {
  await creerJardin({ code, nom: 'Jardin ' + code, ville: 'Gabès', telephone: '75 000 000', email: `admin@${code}.tn`,
    admin: { nom: 'Directeur ' + code, email: `admin@${code}.tn`, telephone: '75 000 000', motDePasseHache: await hache() },
    configuration });
  return trouverJardin(code);
}
export async function changerConfiguration(code, interfaces, modules) {
  await qPlateforme('UPDATE jardins SET interfaces = $2, modules = $3 WHERE code = $1', [code, interfaces, modules]);
  oublierJardin(code);
}
export const dansLeJardin = async (code, fn) => dansJardin(await trouverJardin(code), fn);

// Compte ajouté directement dans la base (les écrans de création viennent aux étapes suivantes)
export async function nouveauCompte(code, { role, nom = role, email = null, telephone = null, classes = [] }) {
  return dansLeJardin(code, async () => {
    const [u] = await q(`INSERT INTO users (nom, email, telephone, tel_cle, password, role) VALUES ($1, $2, $3, tel_cle($3), $4, $5)
      RETURNING id`, [nom, email, telephone, await hache(), role]);
    for (const c of classes) await q('INSERT INTO prof_classes (user_id, classe) VALUES ($1, $2)', [u.id, c]);
    return u.id;
  });
}
export async function nouvelEleve(code, { nom, classe = 'Classe A', telPere = null, telMere = null }) {
  return dansLeJardin(code, async () => (await q(`INSERT INTO eleves (nom, classe, tel_pere, tel_mere) VALUES ($1, $2, $3, $4)
    RETURNING id`, [nom, classe, telPere, telMere]))[0].id);
}

export async function connexion(code, identifiant, extra = {}) {
  return api('/login', { method: 'POST', body: { jardin: code, identifiant, password: MDP, ...extra } });
}
// Jeton d'un compte (sans passer par la connexion)
export const jetonDe = (code, id) => jwt.sign({ id: String(id), j: code }, process.env.JWT_SECRET);
export const notifsDe = async (code, userId, motif) => (await dansLeJardin(code, () => q(
  `SELECT count(*)::int AS n FROM notifications WHERE pour = $1 AND texte LIKE $2`, [String(userId), motif])))[0].n;
export const aujourdhuiTunis = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
export const hier = () => new Date(Date.now() - 86400e3).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
export const baseDeTest = () => base;
