/* =========================================================
   Tefli — les jardins d'enfants de la plateforme
   - Inscription d'un jardin : son schéma « j_<code> » est créé avec toutes les tables (schema.sql)
     et son premier compte Administration.
   - Ancienne version (une seule école, tables dans « public ») : déplacée telle quelle dans le premier
     jardin, « Le P'tit Créatif ». Les comptes, mots de passe et sessions restent valables.
   ========================================================= */
import { readFileSync, existsSync } from 'node:fs';
import { qPlateforme, executer, transaction, schemaDe, CODE_VALIDE, PLATEFORME, parametre } from './db.js';

const SCHEMA_SQL = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const PLATEFORME_SQL = readFileSync(new URL('./plateforme.sql', import.meta.url), 'utf8');

const COLONNES = `id, code, nom, ville, telephone, email, facebook, instagram, actif, couleurs, statut, interfaces, modules,
  to_char(created_at AT TIME ZONE 'Africa/Tunis', 'DD/MM/YYYY HH24:MI') AS "demandeLe",
  logo IS NOT NULL AS "aLogo", coalesce(extract(epoch FROM logo_maj)::bigint, 0) AS "logoVersion",
  to_char(created_at AT TIME ZONE 'Africa/Tunis', 'DD/MM/YYYY') AS "inscritLe"`;

// Ce que l'application peut afficher avant la connexion (page de choix du jardin, en-tête…)
export const jardinPublic = j => j && {
  code: j.code, nom: j.nom, ville: j.ville || null, telephone: j.telephone || null,
  facebook: j.facebook || null, instagram: j.instagram || null,
  logo: j.aLogo ? `/api/jardins/${j.code}/logo?v=${j.logoVersion}` : null,
  couleurs: j.couleurs || null
};

// Couleurs envoyées par l'application (tirées du logo dans le téléphone) : vérifiées avant d'être gardées
const HEX = /^#[0-9a-f]{6}$/i;
export function lireCouleurs(v) {
  if (v == null || v === '') return null;
  let c;
  try { c = typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; }
  if (!c || !HEX.test(c.primaire) || !HEX.test(c.accent)) return null;
  const cases = (Array.isArray(c.cases) ? c.cases : []).filter(x => HEX.test(x)).slice(0, 7).map(x => x.toLowerCase());
  return { primaire: c.primaire.toLowerCase(), accent: c.accent.toLowerCase(), cases };
}

// ---- Recherche d'un jardin (avec un petit cache : chaque requête de l'application en a besoin) ----
const cache = new Map();
const DUREE_CACHE = 30e3;
export async function trouverJardin(code) {
  code = String(code ?? '').trim().toLowerCase();
  if (!CODE_VALIDE.test(code)) return null;
  const c = cache.get(code);
  if (c && Date.now() - c.t < DUREE_CACHE) return c.jardin;
  const [j] = await qPlateforme(`SELECT ${COLONNES} FROM jardins WHERE code = $1`, [code]);
  cache.set(code, { jardin: j || null, t: Date.now() });
  return j || null;
}
export const oublierJardin = code => cache.delete(code);
export const tousLesJardins = () => qPlateforme(`SELECT ${COLONNES} FROM jardins ORDER BY id`);

// Anciennes sessions et anciennes applications (APK installés avant Tefli) : sans code de jardin,
// c'est le jardin de l'ancienne version
export async function jardinHistorique() {
  const code = await parametre('jardin_historique', null);
  return code ? trouverJardin(code) : null;
}

// ---- Code d'un jardin (dans les liens, et nom de son schéma) ----
export function codeDepuisNom(nom) {
  const c = String(nom ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/^(jardin\s+d\W?\s*enfants?|creche|garderie|ecole|kindergarten)\s+/, '')
    .replace(/[^a-z0-9]/g, '').slice(0, 24);
  return c.length >= 3 ? c : 'jardin';
}
// Premier code libre : « lamarelle », sinon « lamarelle2 », « lamarelle3 »…
export async function codeLibre(base) {
  base = codeDepuisNom(base).slice(0, 26);
  for (let i = 1; i < 1000; i++) {
    const code = i === 1 ? base : base + i;
    const [pris] = await qPlateforme(`SELECT 1 FROM jardins WHERE code = $1
      UNION ALL SELECT 1 FROM pg_namespace WHERE nspname = $2`, [code, schemaDe(code)]);
    if (!pris) return code;
  }
  throw new Error('Aucun code libre pour ' + base);
}

// ---- Tables ----
export const creerPlateforme = () => executer(PLATEFORME, PLATEFORME_SQL);
// Tables d'un jardin créées ou mises à jour (au démarrage du serveur, pour chaque jardin)
export const mettreAJourJardin = jardin => executer(schemaDe(jardin.code), SCHEMA_SQL);

// ---- Inscription d'un nouveau jardin : tout ou rien (une seule transaction) ----
// admin = { nom, email, telephone, motDePasseHache } ; logo = { contenu, type } ou null
// statut : 'en_attente' (demande faite depuis l'application) ou 'accepte' (ajouté par le propriétaire)
// configuration = { interfaces, modules } (lireConfiguration) ; absente : celle des jardins déjà inscrits
// Le compte du directeur est l'admin principal (seul à changer les interfaces et les modules).
export async function creerJardin({ code, nom, ville, telephone, email, facebook, instagram, logo, couleurs, admin, statut = 'accepte',
  configuration = null }) {
  const schema = schemaDe(code);
  const id = await transaction(async c => {
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.query(`SET LOCAL search_path TO "${schema}"`);
    await c.query(SCHEMA_SQL);
    await c.query(`INSERT INTO users (nom, email, telephone, password, role, principal) VALUES ($1, $2, $3, $4, 'admin', true)`,
      [admin.nom, admin.email, admin.telephone, admin.motDePasseHache]);
    const { rows: [j] } = await c.query(`INSERT INTO plateforme.jardins
      (code, nom, ville, telephone, email, facebook, instagram, logo, logo_type, logo_maj, couleurs, statut, decide_le,
       interfaces, modules)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $8::bytea IS NULL THEN NULL ELSE now() END, $10, $11,
        CASE WHEN $11 = 'accepte' THEN now() END, coalesce($12, 'A'), coalesce($13::text[], '{cours,travail,presence,declarations}'))
      RETURNING id`,
      [code, nom, ville, telephone, email, facebook, instagram, logo?.contenu || null, logo?.type || null,
        couleurs ? JSON.stringify(couleurs) : null, statut, configuration?.interfaces || null, configuration?.modules || null]);
    return j.id;
  });
  oublierJardin(code);
  return id;
}

// ---- Suppression d'une demande en attente ou refusée (le jardin n'a jamais été utilisé) ----
// Un jardin accepté n'est jamais supprimé ici : on le suspend (ses données sont gardées).
export async function supprimerDemande(code) {
  const j = await trouverJardin(code);
  if (!j || j.statut === 'accepte') return false;
  await transaction(async c => {
    await c.query(`DROP SCHEMA IF EXISTS "${schemaDe(j.code)}" CASCADE`);
    await c.query('DELETE FROM plateforme.jardins WHERE code = $1', [j.code]);
  });
  oublierJardin(j.code);
  return true;
}

// ---- Ancienne version : une seule école, tables dans le schéma « public » ----
// Tout est déplacé (pas copié) dans le schéma du jardin « Le P'tit Créatif », en une transaction.
const ANCIEN = {
  code: 'lepetitcreatif',
  nom: "Le P'tit Créatif",
  instagram: 'https://www.instagram.com/jardindenfantslamarellekids',
  facebook: 'https://www.facebook.com/jardin.d.enfants.la.marellekids',
  logo: new URL('./logo.png', import.meta.url)
};
export async function migrerAncienneVersion() {
  const [ancienne] = await qPlateforme(`SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'users'`);
  if (!ancienne) return null;
  // Version école primaire (comptes élèves) : jamais modifiée sans demande
  const [primaire] = await qPlateforme(`SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'code_parent'`);
  if (primaire) throw new Error("cette base contient l'ancienne version de l'application (école primaire). "
    + 'Pour la remplacer (toutes les données seront effacées) : cd server ; node seed.js --reset');

  const code = await codeLibre(ANCIEN.code);
  const schema = schemaDe(code);
  const logo = existsSync(ANCIEN.logo) ? readFileSync(ANCIEN.logo) : null;
  // Objets créés par une extension (PostGIS, pgcrypto…) : ils restent dans « public »
  const horsExtension = `NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')`;
  await transaction(async c => {
    await c.query(`CREATE SCHEMA "${schema}"`);
    const { rows: tables } = await c.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm') AND ${horsExtension}`);
    for (const t of tables) await c.query(`ALTER TABLE public."${t.relname}" SET SCHEMA "${schema}"`);
    // Les séquences des colonnes SERIAL suivent leur table ; il ne reste que les séquences indépendantes
    const { rows: sequences } = await c.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'S' AND ${horsExtension}`);
    for (const s of sequences) await c.query(`ALTER SEQUENCE public."${s.relname}" SET SCHEMA "${schema}"`);
    const { rows: fonctions } = await c.query(`SELECT format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)) AS sig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`);
    for (const f of fonctions) await c.query(`ALTER FUNCTION ${f.sig} SET SCHEMA "${schema}"`);

    await c.query(`INSERT INTO plateforme.jardins (code, nom, facebook, instagram, logo, logo_type, logo_maj)
      VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $5::bytea IS NULL THEN NULL ELSE now() END)`,
      [code, ANCIEN.nom, ANCIEN.facebook, ANCIEN.instagram, logo, logo && 'image/png']);
    await c.query(`INSERT INTO plateforme.parametres (cle, valeur) VALUES ('jardin_historique', $1::jsonb)
      ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur`, [JSON.stringify(code)]);
    // Clés des notifications Web Push : les téléphones déjà abonnés continuent de les recevoir
    const { rows: [aParametres] } = await c.query(`SELECT 1 FROM pg_tables WHERE schemaname = $1 AND tablename = 'parametres'`, [schema]);
    if (aParametres) await c.query(`INSERT INTO plateforme.parametres (cle, valeur)
      SELECT cle, valeur FROM "${schema}".parametres WHERE cle = 'vapid' ON CONFLICT (cle) DO NOTHING`);
  });
  oublierJardin(code);
  console.log(`✔ Ancienne version déplacée dans le jardin « ${ANCIEN.nom} » (code ${code}, schéma ${schema})`);
  return code;
}

// ---- Tout effacer (node seed.js --reset) : tous les jardins et l'ancienne version ----
// Les clés des notifications Web Push sont conservées.
const ANCIENNES_TABLES = `push_abonnements, notifications_lues, notifications, notes_eleves, reclamations, evenements,
  cantine_reservations, cantine_semaines, cantine_menus, cantine_inscriptions,
  publication_fichiers, publications, absences, emplois, eleves, classes, users, fichiers, parametres,
  enseignants, wa_messages, wa_auth, reunions, cantine_repas, seances,
  coefficients, notes, evaluations, calendrier_devoirs, devoirs, absences_profs, convocations, charges, paiements,
  salaires_mois, cours`;
export async function toutEffacer() {
  const schemas = await qPlateforme(`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'j\\_%'`);
  for (const s of schemas) await qPlateforme(`DROP SCHEMA "${s.nspname}" CASCADE`);
  await qPlateforme('DROP TABLE IF EXISTS plateforme.jardins CASCADE');
  const [p] = await qPlateforme(`SELECT to_regclass('plateforme.parametres') IS NOT NULL AS existe`);
  if (p.existe) await qPlateforme(`DELETE FROM plateforme.parametres WHERE cle <> 'vapid'`);
  await qPlateforme(`DROP TABLE IF EXISTS ${ANCIENNES_TABLES.split(',').map(t => 'public.' + t.trim()).join(', ')} CASCADE`);
  await qPlateforme('DROP FUNCTION IF EXISTS public.tel_cle(text)');
  cache.clear();
}
