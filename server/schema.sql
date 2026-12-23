-- ================= SCHÉMA POSTGRESQL – Tefli : les tables D'UN jardin d'enfants =================
-- Exécuté dans le schéma du jardin (« j_<code> », search_path) : chaque jardin a sa propre copie de toutes
-- ces tables, ses données ne sont jamais mélangées avec celles d'un autre jardin.
-- Deux espaces : Administration, Parents.
-- Les élèves (petits) n'ont pas de compte : leurs parents se connectent avec leur numéro de téléphone.

-- Numéro de téléphone → clé de comparaison (chiffres seuls, sans « 00 » ni « 216 » devant un numéro tunisien)
-- « +216 20 100 200 », « 0021620100200 » et « 20 100 200 » donnent tous « 20100200 »
CREATE OR REPLACE FUNCTION tel_cle(t TEXT) RETURNS TEXT IMMUTABLE LANGUAGE sql AS $$
  SELECT NULLIF(CASE WHEN d ~ '^216\d{8}$' THEN substr(d, 4) ELSE d END, '')
  FROM (SELECT regexp_replace(regexp_replace(coalesce(t, ''), '\D', '', 'g'), '^00', '') AS d) x
$$;

-- Fichiers envoyés depuis l'appareil (photos, PDF), stockés dans la base
-- (le disque des hébergeurs gratuits est effacé à chaque redémarrage)
CREATE TABLE IF NOT EXISTS fichiers (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nom        TEXT NOT NULL,
  type       TEXT NOT NULL,
  taille     INTEGER NOT NULL,
  contenu    BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Comptes : administration et direction (email), parents et chauffeurs (numéro de téléphone), profs (l'un ou l'autre).
-- Un compte dont l'interface ou le module a été retiré par le directeur est bloqué (403), jamais supprimé.
CREATE TABLE IF NOT EXISTS users (
  id         SERIAL PRIMARY KEY,
  nom        TEXT NOT NULL,
  email      TEXT UNIQUE,                              -- administration, direction, profs
  telephone  TEXT,
  tel_cle    TEXT,                                     -- parents, chauffeurs, profs : identifiant de connexion
  password   TEXT NOT NULL,                            -- haché avec bcrypt
  role       TEXT NOT NULL,
  photo_id   UUID REFERENCES fichiers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_parent_tel ON users(tel_cle) WHERE role = 'parent';

-- Classes : « Classe A », « Classe B », « Classe C »… (page « Classes »)
CREATE TABLE IF NOT EXISTS classes (
  nom        TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Profil de l'élève, rempli par l'administration. Ses parents = les comptes dont le numéro
-- est celui du père ou de la mère (un même numéro sur 3 élèves → 3 enfants dans le même espace)
CREATE TABLE IF NOT EXISTS eleves (
  id             SERIAL PRIMARY KEY,
  nom            TEXT NOT NULL,
  classe         TEXT NOT NULL REFERENCES classes(nom) ON UPDATE CASCADE,
  date_naissance DATE,
  nom_pere       TEXT,
  tel_pere       TEXT,
  nom_mere       TEXT,
  tel_mere       TEXT,
  infos          TEXT,                                 -- santé, allergies, personne autorisée à récupérer l'enfant…
  photo_id       UUID REFERENCES fichiers(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (tel_pere IS NOT NULL OR tel_mere IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_eleves_pere ON eleves(tel_cle(tel_pere));
CREATE INDEX IF NOT EXISTS idx_eleves_mere ON eleves(tel_cle(tel_mere));
CREATE INDEX IF NOT EXISTS idx_eleves_classe ON eleves(classe);

-- Emploi du temps : une photo (ou un PDF) par classe, envoyée par l'administration aux parents de la classe
CREATE TABLE IF NOT EXISTS emplois (
  classe     TEXT PRIMARY KEY REFERENCES classes(nom) ON UPDATE CASCADE ON DELETE CASCADE,
  photo_id   UUID NOT NULL REFERENCES fichiers(id),
  cree_par   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Appel fait par l'administration ; chaque absence part dans l'Espace Parents (+ notification)
CREATE TABLE IF NOT EXISTS absences (
  id               SERIAL PRIMARY KEY,
  eleve_id         INTEGER NOT NULL REFERENCES eleves(id) ON DELETE CASCADE,
  classe           TEXT NOT NULL,
  date             DATE NOT NULL,
  creneau          TEXT NOT NULL,                      -- « Journée » ou un créneau (08:00-10:00…)
  faite_par        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (eleve_id, date, creneau)
);
CREATE INDEX IF NOT EXISTS idx_absences_date ON absences(date);

-- Cours du jour et travail à la maison : photos prises par l'administration, envoyées aux parents de la classe
CREATE TABLE IF NOT EXISTS publications (
  id          SERIAL PRIMARY KEY,
  type        TEXT NOT NULL CHECK (type IN ('cours', 'travail')),
  classe      TEXT NOT NULL REFERENCES classes(nom) ON UPDATE CASCADE ON DELETE CASCADE,
  matiere     TEXT NOT NULL,
  date        DATE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cree_par    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_publications ON publications(classe, type, date DESC);
-- Plusieurs photos par publication (une par page du cahier)
CREATE TABLE IF NOT EXISTS publication_fichiers (
  publication_id INTEGER NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  fichier_id     UUID NOT NULL REFERENCES fichiers(id) ON DELETE CASCADE,
  ordre          INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (publication_id, fichier_id)
);

CREATE TABLE IF NOT EXISTS evenements (
  id         SERIAL PRIMARY KEY,
  nom        TEXT NOT NULL,
  lieu       TEXT NOT NULL,
  date       DATE NOT NULL,
  heure      TEXT NOT NULL,
  image_id   UUID REFERENCES fichiers(id) ON DELETE SET NULL,
  cree_par   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Messages des parents (réclamation, certificat médical…) → administration
-- Note de l'administration sur un élève (comportement, santé, félicitations…), envoyée seulement à ses parents
CREATE TABLE IF NOT EXISTS notes_eleves (
  id          SERIAL PRIMARY KEY,
  eleve_id    INTEGER NOT NULL REFERENCES eleves(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  sujet       TEXT NOT NULL,
  message     TEXT NOT NULL,
  piece_id    UUID REFERENCES fichiers(id) ON DELETE SET NULL,
  cree_par    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notes_eleves ON notes_eleves(eleve_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reclamations (
  id            SERIAL PRIMARY KEY,
  parent_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  eleve_id      INTEGER REFERENCES eleves(id) ON DELETE SET NULL,
  type          TEXT NOT NULL,
  sujet         TEXT NOT NULL,
  message       TEXT NOT NULL,
  piece_id      UUID REFERENCES fichiers(id) ON DELETE SET NULL,
  statut        TEXT NOT NULL DEFAULT 'En attente',
  reponse       TEXT,
  traitee_par   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ================= CANTINE SCOLAIRE =================
-- Menu de la semaine : une seule photo (ou un PDF), envoyée à tous les parents ; un nouveau menu remplace l'ancien.
-- Il dit quelle semaine (son lundi) et quels jours la cantine est ouverte (1 = lundi … 6 = samedi)
CREATE TABLE IF NOT EXISTS cantine_semaines (
  photo_id   UUID PRIMARY KEY REFERENCES fichiers(id),
  cree_par   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Repas réservés : le parent choisit, d'après le menu de la semaine, les jours où son enfant mange à la cantine
CREATE TABLE IF NOT EXISTS cantine_reservations (
  eleve_id   INTEGER NOT NULL REFERENCES eleves(id) ON DELETE CASCADE,
  jour       DATE NOT NULL,
  parent_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- parent qui a réservé
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (eleve_id, jour)
);
CREATE INDEX IF NOT EXISTS idx_cantine_reservations_jour ON cantine_reservations(jour);

-- "pour" = un rôle ('admin', 'parent') ou l'id d'un utilisateur
CREATE TABLE IF NOT EXISTS notifications (
  id         SERIAL PRIMARY KEY,
  pour       TEXT NOT NULL,
  type       TEXT NOT NULL,
  texte      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_pour ON notifications(pour);
CREATE TABLE IF NOT EXISTS notifications_lues (
  notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lu_at           TIMESTAMPTZ NOT NULL DEFAULT now(),   -- lue depuis plus de 3 jours → effacée
  PRIMARY KEY (notification_id, user_id)
);

-- Notifications dans la barre du téléphone : Web Push et Firebase
CREATE TABLE IF NOT EXISTS push_abonnements (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('web', 'fcm')),
  cle        TEXT NOT NULL UNIQUE,                     -- adresse Web Push, ou jeton Firebase
  donnees    JSONB,                                    -- abonnement Web Push complet (clés de chiffrement)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_abonnements(user_id);

-- Réglages simples (clé → valeur JSON) : clés des notifications Web Push…
CREATE TABLE IF NOT EXISTS parametres (
  cle    TEXT PRIMARY KEY,
  valeur JSONB NOT NULL
);

-- ================= MISE À JOUR DES ANCIENNES BASES =================
-- Une seule fois (première version de Tefli) : les comptes de l'ancien espace Direction deviennent des comptes
-- Administration. Le rôle « direction » existe de nouveau depuis les interfaces (voir plus bas) : plus jamais rejoué.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM parametres WHERE cle = 'ancienne_direction_vers_admin') THEN
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    UPDATE users SET role = 'admin' WHERE role = 'direction';
    DELETE FROM notifications WHERE pour = 'direction';
    INSERT INTO parametres (cle, valeur) VALUES ('ancienne_direction_vers_admin', 'true');
  END IF;
END $$;
ALTER TABLE reclamations DROP COLUMN IF EXISTS destinataires;
DROP TABLE IF EXISTS reunions;
-- Plus de WhatsApp : file d'envoi, session et réglages supprimés
DROP TABLE IF EXISTS wa_messages, wa_auth;
ALTER TABLE absences DROP COLUMN IF EXISTS parents_prevenus;
DELETE FROM parametres WHERE cle LIKE 'wa\_%';
-- Cantine : plus de validation par l'administration, de règlement ni de « NB » ; plus de menu jour par jour.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'cantine_inscriptions' AND column_name = 'statut') THEN
    DELETE FROM cantine_inscriptions WHERE statut = 'Refusée';
  END IF;
END $$;
ALTER TABLE IF EXISTS cantine_inscriptions DROP COLUMN IF EXISTS allergenes, DROP COLUMN IF EXISTS allergies,
  DROP COLUMN IF EXISTS non_manges, DROP COLUMN IF EXISTS remarques, DROP COLUMN IF EXISTS statut,
  DROP COLUMN IF EXISTS reponse, DROP COLUMN IF EXISTS traitee_par, DROP COLUMN IF EXISTS nb, DROP COLUMN IF EXISTS accepte_at;
DROP TABLE IF EXISTS cantine_menus;
-- Menu de la semaine : un seul menu (le dernier envoyé) ; plus de colonne « semaine »
DELETE FROM cantine_semaines WHERE created_at < (SELECT max(created_at) FROM cantine_semaines);
ALTER TABLE cantine_semaines DROP COLUMN IF EXISTS semaine;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'cantine_semaines'::regclass AND contype = 'p') THEN
    ALTER TABLE cantine_semaines ADD PRIMARY KEY (photo_id);
  END IF;
END $$;
-- Cantine : plus de suivi des repas (photo de l'assiette, a mangé / un peu / rien)
DROP TABLE IF EXISTS cantine_repas;
-- Emploi du temps : plus de grille (jour, créneau, enseignant), seulement une photo par classe (table emplois)
DROP TABLE IF EXISTS seances;
-- Plus d'enseignants
DROP TABLE IF EXISTS enseignants;
-- Classes : plus de niveaux (Petite, Moyenne, Grande section). Une seule fois : les 3 classes préparatoires
-- remplacent les anciennes classes vides (une classe qui a encore des élèves est gardée)
ALTER TABLE classes DROP COLUMN IF EXISTS niveau;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM parametres WHERE cle = 'classes_preparatoires') THEN
    INSERT INTO classes (nom) VALUES ('Classe A'), ('Classe B'), ('Classe C') ON CONFLICT DO NOTHING;
    DELETE FROM classes c WHERE nom NOT IN ('Classe A', 'Classe B', 'Classe C')
      AND NOT EXISTS (SELECT 1 FROM eleves e WHERE e.classe = c.nom);
    INSERT INTO parametres (cle, valeur) VALUES ('classes_preparatoires', 'true');
  END IF;
END $$;
-- Une seule fois : élèves, appels, cours et emplois du temps des anciennes classes déplacés dans les
-- classes préparatoires (Grande section A → Classe A, Moyenne section A → Classe B, Petite section A → Classe C),
-- puis les anciennes classes supprimées
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM parametres WHERE cle = 'anciennes_sections_deplacees') THEN
    CREATE TEMP TABLE deplacement (ancienne TEXT, nouvelle TEXT) ON COMMIT DROP;
    INSERT INTO deplacement VALUES ('Grande section A', 'Classe A'), ('Moyenne section A', 'Classe B'),
      ('Petite section A', 'Classe C');
    UPDATE eleves e SET classe = d.nouvelle FROM deplacement d WHERE e.classe = d.ancienne;
    UPDATE absences a SET classe = d.nouvelle FROM deplacement d WHERE a.classe = d.ancienne;
    UPDATE publications p SET classe = d.nouvelle FROM deplacement d WHERE p.classe = d.ancienne;
    -- Emploi du temps : gardé seulement si la nouvelle classe n'en a pas encore
    UPDATE emplois em SET classe = d.nouvelle FROM deplacement d
      WHERE em.classe = d.ancienne AND NOT EXISTS (SELECT 1 FROM emplois x WHERE x.classe = d.nouvelle);
    DELETE FROM classes WHERE nom IN (SELECT ancienne FROM deplacement);
    INSERT INTO parametres (cle, valeur) VALUES ('anciennes_sections_deplacees', 'true');
  END IF;
END $$;
-- Notifications lues : date de lecture (effacées 3 jours après ; les anciennes lectures comptent à partir d'aujourd'hui)
ALTER TABLE notifications_lues ADD COLUMN IF NOT EXISTS lu_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- Une seule fois : classes renommées Classe A, Classe B, Classe C (élèves, cours et emplois du temps suivent
-- grâce à ON UPDATE CASCADE ; les absences gardent le nom de la classe, mises à jour à la main)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM parametres WHERE cle = 'classes_lettres') THEN
    CREATE TEMP TABLE renommage (ancien TEXT, nouveau TEXT) ON COMMIT DROP;
    INSERT INTO renommage VALUES ('قسم تحضيري ياسمين', 'Classe A'), ('قسم تحضيري فل', 'Classe B'),
      ('قسم تحضيري أقحوان', 'Classe C');
    DELETE FROM renommage r WHERE EXISTS (SELECT 1 FROM classes c WHERE c.nom = r.nouveau);
    UPDATE absences a SET classe = r.nouveau FROM renommage r WHERE a.classe = r.ancien;
    UPDATE classes c SET nom = r.nouveau FROM renommage r WHERE c.nom = r.ancien;
    INSERT INTO parametres (cle, valeur) VALUES ('classes_lettres', 'true');
  END IF;
END $$;
-- Cantine : semaine du menu (son lundi) et jours d'ouverture ; un menu déjà envoyé vaut pour sa semaine, du lundi au vendredi
ALTER TABLE cantine_semaines ADD COLUMN IF NOT EXISTS lundi DATE,
  ADD COLUMN IF NOT EXISTS jours SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5}';
UPDATE cantine_semaines SET lundi = date_trunc('week', created_at AT TIME ZONE 'Africa/Tunis')::date WHERE lundi IS NULL;
-- Cantine : plus d'inscription « à l'année » ; le parent réserve les jours (table cantine_reservations)
DROP TABLE IF EXISTS cantine_inscriptions;

-- ================= INTERFACES ET MODULES (choisis par le directeur) =================
-- Rôles : admin, parent, prof (interfaces B et C), direction (C), chauffeur (module Bus).
-- Les anciennes contraintes sans nom (users_check, users_check1) sont remplacées par des contraintes nommées.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_check;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_check1;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'parent', 'prof', 'direction', 'chauffeur'));
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_requis;
ALTER TABLE users ADD CONSTRAINT users_email_requis CHECK (role NOT IN ('admin', 'direction') OR email IS NOT NULL);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_tel_requis;
ALTER TABLE users ADD CONSTRAINT users_tel_requis CHECK (role NOT IN ('parent', 'chauffeur') OR tel_cle IS NOT NULL);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_identifiant_requis;
ALTER TABLE users ADD CONSTRAINT users_identifiant_requis CHECK (email IS NOT NULL OR tel_cle IS NOT NULL);
-- Un numéro = un compte par rôle (un parent peut aussi être prof ou chauffeur avec le même numéro)
CREATE UNIQUE INDEX IF NOT EXISTS uq_equipe_tel ON users(role, tel_cle) WHERE role IN ('prof', 'chauffeur') AND tel_cle IS NOT NULL;

-- Admin principal : le compte créé à l'inscription. Lui seul change les interfaces et les modules (« Paramètres ») ;
-- avec l'interface C, il a aussi l'espace Direction. Un seul par jardin, jamais supprimé.
ALTER TABLE users ADD COLUMN IF NOT EXISTS principal BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_principal_admin;
ALTER TABLE users ADD CONSTRAINT users_principal_admin CHECK (NOT principal OR role = 'admin');
CREATE UNIQUE INDEX IF NOT EXISTS uq_principal ON users((true)) WHERE principal;
-- Jardins existants (ou principal absent) : le compte Administration le plus ancien
UPDATE users SET principal = true
  WHERE id = (SELECT min(id) FROM users WHERE role = 'admin') AND NOT EXISTS (SELECT 1 FROM users WHERE principal);

-- Classes d'un prof : il publie, fait l'appel et envoie des déclarations seulement pour elles
CREATE TABLE IF NOT EXISTS prof_classes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  classe  TEXT NOT NULL REFERENCES classes(nom) ON UPDATE CASCADE ON DELETE CASCADE,
  PRIMARY KEY (user_id, classe)
);
CREATE INDEX IF NOT EXISTS idx_prof_classes_classe ON prof_classes(classe);

-- Déclaration sur un élève : aux parents (comme avant) ou à l'administration (envoyée par un prof)
ALTER TABLE notes_eleves ADD COLUMN IF NOT EXISTS destinataire TEXT NOT NULL DEFAULT 'parents';
ALTER TABLE notes_eleves DROP CONSTRAINT IF EXISTS notes_eleves_destinataire_check;
ALTER TABLE notes_eleves ADD CONSTRAINT notes_eleves_destinataire_check CHECK (destinataire IN ('parents', 'administration'));

-- ================= MODULE BUS =================
-- Bus du jardin, conduit par un compte chauffeur (créé par l'administration)
CREATE TABLE IF NOT EXISTS bus (
  id           SERIAL PRIMARY KEY,
  numero       TEXT NOT NULL,
  matricule    TEXT NOT NULL,
  chauffeur_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  telephone    TEXT,
  capacite     INTEGER NOT NULL CHECK (capacite BETWEEN 1 AND 100),
  actif        BOOLEAN NOT NULL DEFAULT true,          -- false : retiré (son historique est gardé)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_bus_numero ON bus(lower(numero)) WHERE actif;

-- Trajet du matin (maison → jardin) ou du soir (jardin → maison). Le jardin : position et heure
-- (arrivée prévue le matin, départ le soir) ; les arrêts dans l'ordre (bus_arrets)
CREATE TABLE IF NOT EXISTS bus_trajets (
  id           SERIAL PRIMARY KEY,
  bus_id       INTEGER NOT NULL REFERENCES bus(id),
  sens         TEXT NOT NULL CHECK (sens IN ('matin', 'soir')),
  nom          TEXT NOT NULL,
  jardin_lat   DOUBLE PRECISION NOT NULL,
  jardin_lng   DOUBLE PRECISION NOT NULL,
  heure_jardin TIME NOT NULL,
  actif        BOOLEAN NOT NULL DEFAULT true,          -- false : retiré (son historique est gardé)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bus_arrets (
  id        SERIAL PRIMARY KEY,
  trajet_id INTEGER NOT NULL REFERENCES bus_trajets(id) ON DELETE CASCADE,
  ordre     INTEGER NOT NULL,
  nom       TEXT NOT NULL,
  lat       DOUBLE PRECISION NOT NULL,
  lng       DOUBLE PRECISION NOT NULL,
  heure     TIME NOT NULL,                             -- passage prévu
  UNIQUE (trajet_id, ordre) DEFERRABLE INITIALLY DEFERRED
);
-- Enfant affecté à un trajet, à un arrêt (un seul trajet du matin et un seul du soir par enfant : vérifié par l'API)
CREATE TABLE IF NOT EXISTS bus_affectations (
  eleve_id  INTEGER NOT NULL REFERENCES eleves(id) ON DELETE CASCADE,
  trajet_id INTEGER NOT NULL REFERENCES bus_trajets(id) ON DELETE CASCADE,
  arret_id  INTEGER NOT NULL REFERENCES bus_arrets(id) ON DELETE CASCADE,
  PRIMARY KEY (eleve_id, trajet_id)
);
CREATE INDEX IF NOT EXISTS idx_bus_affectations_trajet ON bus_affectations(trajet_id);

-- Un trajet fait un jour donné : de « Démarrer le trajet » à « Terminer le trajet »
CREATE TABLE IF NOT EXISTS bus_courses (
  id                SERIAL PRIMARY KEY,
  trajet_id         INTEGER NOT NULL REFERENCES bus_trajets(id),
  date              DATE NOT NULL,
  chauffeur_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  demarree_le       TIMESTAMPTZ NOT NULL DEFAULT now(),
  terminee_le       TIMESTAMPTZ,
  bus_vide_confirme BOOLEAN NOT NULL DEFAULT false,
  alerte_retard_le  TIMESTAMPTZ,                       -- alerte « pas terminé 30 min après l'heure prévue » envoyée
  arrets_passes     INTEGER[] NOT NULL DEFAULT '{}',   -- arrêts déjà desservis (heure estimée)
  -- Dernière position (lecture rapide pour les parents) : effacée avec les positions, après 24 heures
  derniere_lat      DOUBLE PRECISION,
  derniere_lng      DOUBLE PRECISION,
  derniere_position_le TIMESTAMPTZ,
  UNIQUE (trajet_id, date)
);
CREATE INDEX IF NOT EXISTS idx_bus_courses_date ON bus_courses(date);

-- Montée, descente, absence : historique complet (une correction ajoute une ligne, rien n'est modifié).
-- heure = heure réelle du marquage (sur le téléphone, même hors connexion) ; uuid : un marquage renvoyé n'est compté qu'une fois
CREATE TABLE IF NOT EXISTS bus_marquages (
  id         SERIAL PRIMARY KEY,
  course_id  INTEGER NOT NULL REFERENCES bus_courses(id) ON DELETE CASCADE,
  eleve_id   INTEGER REFERENCES eleves(id) ON DELETE SET NULL,
  statut     TEXT NOT NULL CHECK (statut IN ('monte', 'descendu', 'absent')),
  heure      TIMESTAMPTZ NOT NULL,
  saisi_le   TIMESTAMPTZ NOT NULL DEFAULT now(),
  par        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  par_nom    TEXT NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('chauffeur', 'administration', 'parent')),
  correction BOOLEAN NOT NULL DEFAULT false,
  motif      TEXT,
  uuid       UUID UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_bus_marquages_course ON bus_marquages(course_id, eleve_id, heure DESC, id DESC);

-- « Mon enfant ne prend pas le bus aujourd'hui » (parent) : marqué absent pour ce trajet
CREATE TABLE IF NOT EXISTS bus_absences_parent (
  eleve_id   INTEGER NOT NULL REFERENCES eleves(id) ON DELETE CASCADE,
  date       DATE NOT NULL,
  sens       TEXT NOT NULL CHECK (sens IN ('matin', 'soir')),
  parent_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (eleve_id, date, sens)
);

-- Positions envoyées par le téléphone du chauffeur, seulement pendant un trajet. Supprimées après 24 heures
-- (les heures de montée et de descente restent dans bus_marquages)
CREATE TABLE IF NOT EXISTS bus_positions (
  id        BIGSERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES bus_courses(id) ON DELETE CASCADE,
  lat       DOUBLE PRECISION NOT NULL,
  lng       DOUBLE PRECISION NOT NULL,
  precision REAL,
  vitesse   REAL,
  heure     TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bus_positions_heure ON bus_positions(heure);
CREATE INDEX IF NOT EXISTS idx_bus_positions_course ON bus_positions(course_id, heure DESC);

-- Notifications du bus déjà envoyées : chacune une seule fois par trajet, par enfant et par parent
CREATE TABLE IF NOT EXISTS bus_notifications_envoyees (
  course_id  INTEGER NOT NULL REFERENCES bus_courses(id) ON DELETE CASCADE,
  eleve_id   INTEGER NOT NULL REFERENCES eleves(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  envoyee_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, eleve_id, user_id, type)
);
-- Délai de la notification « le bus arrive dans environ X min », choisi par le parent
ALTER TABLE users ADD COLUMN IF NOT EXISTS bus_delai SMALLINT NOT NULL DEFAULT 10;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_bus_delai_check;
ALTER TABLE users ADD CONSTRAINT users_bus_delai_check CHECK (bus_delai IN (5, 10, 15));

-- ================= MODULE FINANCE (interface C) =================
-- Montants en millimes (BIGINT) : 1 dinar = 1000 millimes, jamais de nombre à virgule.
-- Rien ne se supprime : une annulation garde motif, auteur et date, et sort des totaux.
-- Tarif mensuel d'un enfant, avec remise ; le supplément bus (réglage du jardin) s'ajoute s'il est affecté à un trajet
CREATE TABLE IF NOT EXISTS finance_tarifs (
  eleve_id   INTEGER PRIMARY KEY REFERENCES eleves(id) ON DELETE CASCADE,
  mensuel    BIGINT NOT NULL CHECK (mensuel >= 0),
  remise     BIGINT NOT NULL DEFAULT 0 CHECK (remise >= 0),
  depuis     DATE NOT NULL,                            -- premier mois facturé (1er du mois)
  modifie_par_nom TEXT,
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (remise <= mensuel),
  CHECK (extract(day FROM depuis) = 1)
);
-- Paiement d'un mois (partiel accepté) : qui a payé, qui a encaissé (le compte connecté)
-- Nom et classe de l'enfant gardés : le paiement reste lisible même si l'enfant est retiré
CREATE TABLE IF NOT EXISTS finance_paiements (
  id               SERIAL PRIMARY KEY,
  eleve_id         INTEGER REFERENCES eleves(id) ON DELETE SET NULL,
  eleve_nom        TEXT NOT NULL,
  eleve_classe     TEXT,
  mois             DATE NOT NULL CHECK (extract(day FROM mois) = 1),
  montant          BIGINT NOT NULL CHECK (montant > 0),
  date             DATE NOT NULL,
  mode             TEXT NOT NULL CHECK (mode IN ('especes', 'cheque', 'virement', 'autre')),
  paye_par         TEXT NOT NULL,
  encaisse_par     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  encaisse_par_nom TEXT NOT NULL,
  note             TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  annule_le        TIMESTAMPTZ,
  annule_par       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  annule_par_nom   TEXT,
  motif_annulation TEXT,
  CHECK ((annule_le IS NULL) = (motif_annulation IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_finance_paiements_eleve ON finance_paiements(eleve_id, mois);
CREATE INDEX IF NOT EXISTS idx_finance_paiements_date ON finance_paiements(date);
-- Dépenses : salaires (profs, chauffeurs), loyer, électricité, eau, carburant, autres
CREATE TABLE IF NOT EXISTS finance_depenses (
  id               SERIAL PRIMARY KEY,
  categorie        TEXT NOT NULL CHECK (categorie IN ('salaire_prof', 'salaire_chauffeur', 'loyer', 'electricite', 'eau',
                     'carburant', 'autre')),
  beneficiaire     TEXT,
  user_id          INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- prof ou chauffeur payé
  mois             DATE NOT NULL CHECK (extract(day FROM mois) = 1),
  montant          BIGINT NOT NULL CHECK (montant > 0),
  date             DATE NOT NULL,
  mode             TEXT NOT NULL CHECK (mode IN ('especes', 'cheque', 'virement', 'autre')),
  description      TEXT,
  saisi_par        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  saisi_par_nom    TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  annule_le        TIMESTAMPTZ,
  annule_par       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  annule_par_nom   TEXT,
  motif_annulation TEXT,
  CHECK ((annule_le IS NULL) = (motif_annulation IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_finance_depenses_date ON finance_depenses(date);
