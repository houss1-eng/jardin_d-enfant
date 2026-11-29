// Connexion PostgreSQL partagée — Tefli (plusieurs jardins d'enfants)
//
// Chaque jardin d'enfants a sa propre base : un schéma PostgreSQL « j_<code> » avec toutes ses tables
// (élèves, parents, absences…). Aucune donnée n'est partagée entre deux jardins.
// Le schéma « plateforme » contient seulement la liste des jardins (nom, logo, code) et les réglages communs.
//
// Une requête s'exécute toujours dans le schéma du jardin de la requête en cours (contexte), choisi
// par le serveur à partir du jeton de connexion : sans jardin, q() refuse de s'exécuter.
import './env.js';
import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

// Les colonnes DATE sont renvoyées telles quelles ("2026-09-28") au lieu d'objets Date
pg.types.setTypeParser(1082, v => v);

// Neon : l'adresse « -pooler » (PgBouncer en mode transaction) ne garde pas le schéma choisi d'une requête
// à l'autre. On utilise donc la connexion directe (même base, même mot de passe).
function adresseBase(url) {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (u.hostname.includes('-pooler.')) {
      u.hostname = u.hostname.replace('-pooler.', '.');
      console.log('ℹ Neon : connexion directe utilisée (sans « -pooler »), nécessaire pour séparer les jardins');
      return u.toString();
    }
  } catch { /* adresse non standard : utilisée telle quelle */ }
  return url;
}

export const pool = new pg.Pool({
  connectionString: adresseBase(process.env.DATABASE_URL),
  // Sans DATABASE_SSL, on suit l'URL (ex. "?sslmode=require" pour Neon)
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  // Vercel : chaque instance (fonction) a ses propres connexions → peu par instance
  max: Number(process.env.DATABASE_MAX) || (process.env.VERCEL ? 3 : 10)
});

// Connexion inactive coupée par la base (Neon en veille, redémarrage…) : sans ce gestionnaire, le serveur
// s'arrêtait. La connexion est simplement retirée ; la requête suivante en ouvre une nouvelle.
pool.on('error', err => console.error('⚠ Connexion PostgreSQL coupée :', err.message));

export const PLATEFORME = 'plateforme';
// Code d'un jardin : lettres minuscules et chiffres (3 à 30) → nom de son schéma
export const CODE_VALIDE = /^[a-z0-9]{3,30}$/;
export function schemaDe(code) {
  if (!CODE_VALIDE.test(String(code))) throw new Error('Code de jardin invalide : ' + code);
  return 'j_' + code;
}

// Jardin de la requête en cours : { schema, jardin: { id, code, nom… } }
export const contexte = new AsyncLocalStorage();
export const jardinActuel = () => contexte.getStore()?.jardin || null;
// Exécute fn dans le schéma du jardin (démarrage, ménage périodique, scripts)
export const dansJardin = (jardin, fn) => contexte.run({ schema: schemaDe(jardin.code), jardin }, fn);

// Requête dans un schéma donné. Le schéma choisi reste sur la connexion : on ne le change que si besoin.
async function requete(schema, sql, params) {
  const client = await pool.connect();
  let casse = false;
  try {
    if (client.schemaActuel !== schema) {
      client.schemaActuel = null;
      await client.query(`SET search_path TO "${schema}"`);
      client.schemaActuel = schema;
    }
    return await client.query(sql, params);
  } catch (e) {
    // Connexion perdue (pas une erreur SQL) : on la jette, sinon elle reviendrait dans le pool
    casse = !(e instanceof pg.DatabaseError);
    throw e;
  } finally {
    client.release(casse || undefined);
  }
}

// Requête dans la base du jardin en cours (refusée hors d'un jardin : jamais de données mélangées)
export function q(sql, params) {
  const store = contexte.getStore();
  if (!store?.schema) return Promise.reject(new Error('Requête sans jardin d\'enfants (contexte manquant)'));
  return requete(store.schema, sql, params).then(r => r.rows);
}
// Requête sur la plateforme (liste des jardins, réglages communs)
export const qPlateforme = (sql, params) => requete(PLATEFORME, sql, params).then(r => r.rows);

// Plusieurs instructions d'un coup (fichier schema.sql), dans un schéma donné
export const executer = (schema, sql) => requete(schema, sql);

// Transaction sur une seule connexion (création d'un jardin, migration)
export async function transaction(fn) {
  const client = await pool.connect();
  client.schemaActuel = null;   // fn peut changer search_path : on le refixera à la prochaine requête
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.schemaActuel = null;
    client.release();
  }
}

// Réglages communs à tous les jardins (clé → valeur JSON) : clés des notifications Web Push…
export async function parametre(cle, defaut) {
  const [r] = await qPlateforme('SELECT valeur FROM parametres WHERE cle = $1', [cle]);
  return r ? r.valeur : defaut;
}
export async function definirParametre(cle, valeur) {
  await qPlateforme(`INSERT INTO parametres (cle, valeur) VALUES ($1, $2::jsonb)
    ON CONFLICT (cle) DO UPDATE SET valeur = $2::jsonb`, [cle, JSON.stringify(valeur)]);
}
