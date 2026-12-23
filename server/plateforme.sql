-- ================= PLATEFORME TEFLI : liste des jardins d'enfants =================
-- Chaque jardin a ses propres tables dans le schéma « j_<code> » (voir schema.sql).
-- Ici : seulement ce qu'il faut AVANT la connexion (nom, logo, code à choisir) et les réglages communs.
CREATE SCHEMA IF NOT EXISTS plateforme;

CREATE TABLE IF NOT EXISTS plateforme.jardins (
  id         SERIAL PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{3,30}$'),   -- identifiant court (schéma j_<code>)
  nom        TEXT NOT NULL,
  ville      TEXT,
  telephone  TEXT,
  email      TEXT,
  facebook   TEXT,
  instagram  TEXT,
  logo       BYTEA,                                   -- photo / logo du jardin (affiché avant la connexion)
  logo_type  TEXT,
  logo_maj   TIMESTAMPTZ,                             -- version du logo (le navigateur garde l'ancien en cache sinon)
  actif      BOOLEAN NOT NULL DEFAULT true,           -- false : jardin suspendu par le propriétaire de Tefli
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Couleurs du jardin, tirées de son logo : { primaire, accent, cases: [7 couleurs] } (« #rrggbb »).
-- L'application en fait son thème (menu, boutons, page de connexion, PDF). NULL : couleurs de Tefli.
ALTER TABLE plateforme.jardins ADD COLUMN IF NOT EXISTS couleurs JSONB;

-- Inscription = demande : le propriétaire de Tefli appelle le directeur, puis accepte ou refuse.
-- Seul un jardin « accepte » apparaît dans la recherche et peut se connecter.
-- (Les jardins créés avant cette colonne, et ceux ajoutés par le propriétaire, sont « accepte ».)
ALTER TABLE plateforme.jardins ADD COLUMN IF NOT EXISTS statut TEXT NOT NULL DEFAULT 'accepte'
  CHECK (statut IN ('en_attente', 'accepte', 'refuse'));
ALTER TABLE plateforme.jardins ADD COLUMN IF NOT EXISTS decide_le TIMESTAMPTZ;

-- Interfaces et modules choisis par le directeur (inscription, puis « Paramètres ») : l'application n'affiche
-- que ceux-là et le serveur refuse (403) tout ce qui n'est pas activé.
--   interfaces : 'A' = Administration + Parents ; 'B' = + Profs ; 'C' = + Profs + Direction
--   modules    : cours, travail, bus, presence, declarations, finance (finance seulement avec 'C')
-- Jardins déjà inscrits : 'A' avec ce qu'ils utilisaient (cours, travail, présence, déclarations) ; bus et finance désactivés.
ALTER TABLE plateforme.jardins ADD COLUMN IF NOT EXISTS interfaces TEXT NOT NULL DEFAULT 'A';
ALTER TABLE plateforme.jardins ADD COLUMN IF NOT EXISTS modules TEXT[] NOT NULL DEFAULT '{cours,travail,presence,declarations}';
ALTER TABLE plateforme.jardins DROP CONSTRAINT IF EXISTS jardins_interfaces_check;
ALTER TABLE plateforme.jardins ADD CONSTRAINT jardins_interfaces_check CHECK (interfaces IN ('A', 'B', 'C'));
ALTER TABLE plateforme.jardins DROP CONSTRAINT IF EXISTS jardins_modules_check;
ALTER TABLE plateforme.jardins ADD CONSTRAINT jardins_modules_check
  CHECK (modules <@ ARRAY['cours', 'travail', 'bus', 'presence', 'declarations', 'finance']::text[]);
-- Finance : uniquement avec l'espace Direction
ALTER TABLE plateforme.jardins DROP CONSTRAINT IF EXISTS jardins_finance_check;
ALTER TABLE plateforme.jardins ADD CONSTRAINT jardins_finance_check CHECK (interfaces = 'C' OR NOT ('finance' = ANY(modules)));

-- Réglages communs (clé → valeur JSON) : clés des notifications Web Push, jardin de l'ancienne version…
CREATE TABLE IF NOT EXISTS plateforme.parametres (
  cle    TEXT PRIMARY KEY,
  valeur JSONB NOT NULL
);

-- « Contactez-nous » (page de connexion) : une personne laisse son nom et son numéro,
-- le propriétaire de Tefli la rappelle pour faire l'inscription de son jardin (page plateforme.html).
CREATE TABLE IF NOT EXISTS plateforme.contacts (
  id         SERIAL PRIMARY KEY,
  nom        TEXT NOT NULL,
  telephone  TEXT NOT NULL,
  jardin     TEXT,                                    -- nom du jardin d'enfants (facultatif)
  ville      TEXT,
  message    TEXT,
  traite     BOOLEAN NOT NULL DEFAULT false,          -- true : le propriétaire a rappelé
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Demande de prix (carte « Formule Jardin ») : seulement un numéro, le nom n'est plus obligatoire
ALTER TABLE plateforme.contacts ALTER COLUMN nom DROP NOT NULL;
ALTER TABLE plateforme.contacts ADD COLUMN IF NOT EXISTS motif TEXT;   -- 'prix' : « Contactez-nous pour connaître le prix »
