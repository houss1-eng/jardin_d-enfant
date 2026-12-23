/* =========================================================
   Tefli — module Bus (repris de l'application SchoolBus Connect, adapté à Tefli :
   une base par jardin, rôles Tefli, pas de Socket.IO — les téléphones interrogent le serveur toutes les ~8 s,
   ce qui marche aussi sur Vercel ; chaque requête revérifie les droits).
   - Administration : bus, chauffeurs, trajets matin / soir et leurs arrêts, enfants affectés, suivi, corrections.
   - Chauffeur : ses trajets seulement (arrêts, noms des enfants, téléphone du parent) ; Monté / Descendu / Absent,
     positions GPS entre « Démarrer » et « Terminer le trajet ».
   - Parent : position du bus selon les règles matin / soir, heure estimée, « ne prend pas le bus aujourd'hui ».
   ========================================================= */
import bcrypt from 'bcryptjs';

export const RAYON_ARRET = 120;          // m : le bus est à l'arrêt
export const RAYON_PROCHE = 300;         // m : « le bus est presque arrivé »
export const VITESSE_MOYENNE = 20;       // km/h en ville, pour l'heure estimée
export const POSITION_PERIMEE = 60;      // s : au-delà, « Position non à jour »
export const RETARD_ALERTE = 30;         // min après l'heure prévue de fin
export const PRECISION_MAX = 200;        // m : position trop imprécise ignorée
const VITESSE_MAX = 150;                 // km/h : saut impossible ignoré

// ================= CALCULS (sans base de données : testés à part) =================
export function distance(a, b) {
  const R = 6371e3, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const minutesDe = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
export const hhmm = t => String(t || '').slice(0, 5);

// Points du trajet dans l'ordre. Matin : arrêts puis le jardin (id 0) ; soir : départ du jardin puis les arrêts.
export function parcours(trajet, arrets) {
  const jardin = { id: 0, nom: 'Jardin', lat: trajet.jardin_lat, lng: trajet.jardin_lng, heure: trajet.heure_jardin };
  return trajet.sens === 'matin' ? [...arrets, jardin] : [...arrets];
}

// Heure estimée (minutes) jusqu'au point « cibleId », d'après les arrêts restants : temps de route jusqu'au prochain
// arrêt (vitesse moyenne), puis l'écart prévu entre ce prochain arrêt et la cible. null : déjà desservi.
export function heureEstimee({ points, passes, position, cibleId }) {
  const n = points.findIndex(p => !passes.includes(p.id));
  const c = points.findIndex(p => p.id === cibleId);
  if (n < 0 || c < 0 || c < n) return null;
  const route = distance(position, points[n]) / 1000 / VITESSE_MOYENNE * 60;
  const prevu = Math.max(0, minutesDe(points[c].heure) - minutesDe(points[n].heure));
  return Math.max(1, Math.round(route + prevu));
}

// Le parent peut-il voir le bus ? Matin : du démarrage jusqu'à « Descendu » au jardin.
// Soir : de « Monté » jusqu'à « Descendu » à son arrêt. Absent (ou signalé absent) : jamais.
export function suiviAutorise({ sens, statut, absentSignale, enCours }) {
  if (!enCours || statut === 'absent') return false;
  if (absentSignale && !statut) return false;
  return sens === 'matin' ? statut !== 'descendu' : statut === 'monte';
}

// Arrêts desservis après une nouvelle position : celui où se trouve le bus, et tous ceux d'avant
export function arretsPasses(points, passes, position) {
  let dernier = -1;
  points.forEach((p, i) => { if (distance(position, p) <= RAYON_ARRET) dernier = i; });
  if (dernier < 0) return passes;
  return [...new Set([...passes, ...points.slice(0, dernier + 1).map(p => p.id)])];
}

// « Terminer le trajet » : bloqué si un enfant est encore à bord ou n'a pas de statut
export function enfantsBloquants(enfants) {
  return enfants.filter(e => !e.statut || e.statut === 'monte');
}

// ================= ROUTES =================
export function routesBus(app, o) {
  const { q, auth, exiger, Erreur, texte, entier, optionnel, telephone, notifier, parentsDesEleves, aujourdhui,
    exigerModule, exigerRole, MES_ENFANTS, cleTel } = o;
  const bus = exigerModule('bus');
  const gestion = [auth, bus, exigerRole('admin', 'direction')];
  const chauffeur = [auth, bus, exigerRole('chauffeur')];
  const heureTunis = d => new Date(d).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' });

  const heureValide = (v, nom) => { const t = String(v ?? '').trim(); exiger(/^([01]\d|2[0-3]):[0-5]\d$/.test(t), `${nom} : heure invalide (HH:MM)`); return t; };
  function coordonnees(lat, lng, nom) {
    const a = Number(lat), b = Number(lng);
    exiger(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0),
      `${nom} : position sur la carte invalide`);
    return [a, b];
  }

  // ----- Lecture d'un trajet et de sa course -----
  const arretsDu = trajetId => q(`SELECT id, ordre, nom, lat, lng, heure::text AS heure FROM bus_arrets WHERE trajet_id = $1 ORDER BY ordre`, [trajetId]);
  const statutsDe = async courseId => new Map((await q(`SELECT DISTINCT ON (eleve_id) eleve_id, statut, heure FROM bus_marquages
    WHERE course_id = $1 AND eleve_id IS NOT NULL ORDER BY eleve_id, heure DESC, id DESC`, [courseId])).map(r => [r.eleve_id, r]));
  const enfantsDu = trajetId => q(`SELECT e.id, e.nom, e.classe, e.nom_pere, e.tel_pere, e.nom_mere, e.tel_mere, a.arret_id
    FROM bus_affectations a JOIN eleves e ON e.id = a.eleve_id WHERE a.trajet_id = $1 ORDER BY e.nom`, [trajetId]);
  async function course(id) {
    const [c] = await q(`SELECT c.*, t.sens, t.nom AS trajet_nom, t.bus_id, t.jardin_lat, t.jardin_lng, t.heure_jardin::text AS heure_jardin,
        b.numero AS bus_numero, b.chauffeur_id AS bus_chauffeur
      FROM bus_courses c JOIN bus_trajets t ON t.id = c.trajet_id JOIN bus b ON b.id = t.bus_id WHERE c.id = $1`, [id]);
    exiger(c, 'Trajet introuvable', 404);
    return c;
  }
  // Le chauffeur ne voit que les trajets de son bus
  async function courseDuChauffeur(req) {
    const c = await course(entier(req.params.id));
    exiger(String(c.bus_chauffeur) === req.user.id, "Ce trajet n'est pas le vôtre.", 403);
    return c;
  }

  // ----- Notifications aux parents : une seule fois par trajet, par enfant, par parent et par type -----
  async function notifierParents(c, eleve, type, texteMessage, filtre = null) {
    const parents = await q(`SELECT DISTINCT u.id, u.bus_delai FROM users u JOIN eleves e
      ON u.tel_cle IN (tel_cle(e.tel_pere), tel_cle(e.tel_mere)) WHERE u.role = 'parent' AND e.id = $1`, [eleve.id]);
    const cibles = parents.filter(p => !filtre || filtre(p));
    if (!cibles.length) return 0;
    const envoyes = (await q(`INSERT INTO bus_notifications_envoyees (course_id, eleve_id, user_id, type)
      SELECT $1, $2, unnest($3::int[]), $4 ON CONFLICT DO NOTHING RETURNING user_id`,
      [c.id, eleve.id, cibles.map(p => p.id), type])).map(r => r.user_id);
    if (typeof texteMessage === 'function') {
      for (const id of envoyes) await notifier(id, 'bus', texteMessage(parents.find(p => p.id === id)));
    } else if (envoyes.length) await notifier(envoyes, 'bus', texteMessage);
    return envoyes.length;
  }
  const MESSAGES = {
    demarre: (e, c) => `🚌 Le bus du trajet « ${c.trajet_nom} » a démarré (${e.nom}). · انطلقت الحافلة.`,
    approche: (e, c, eta) => c.sens === 'matin'
      ? `🚌 Le bus arrive dans environ ${eta} min, préparez ${e.nom}. · الحافلة تصل بعد حوالي ${eta} دقيقة، جهّزوا طفلكم.`
      : `🚌 Le bus arrive dans environ ${eta} min avec ${e.nom}. · الحافلة تصل بعد حوالي ${eta} دقيقة.`,
    proche: e => `🚌 Le bus est presque arrivé à l'arrêt de ${e.nom}. · الحافلة على وشك الوصول.`,
    monte: (e, c, h) => `✅ ${e.nom} est monté(e) dans le bus à ${h}. · صعد طفلكم إلى الحافلة.`,
    descendu: (e, c, h) => c.sens === 'matin'
      ? `🏫 ${e.nom} est bien arrivé(e) au jardin à ${h}. · وصل طفلكم إلى الروضة.`
      : `🏠 ${e.nom} est descendu(e) du bus à son arrêt à ${h}. · نزل طفلكم من الحافلة.`
  };

  // Heure estimée et notifications « arrive dans X min » / « presque arrivé » après une position.
  // « passes » : arrêts desservis AVANT cette position (sinon l'arrêt où le bus vient d'arriver serait déjà « passé »)
  async function notificationsApproche(c, position, passes) {
    const points = parcours(c, await arretsDu(c.trajet_id));
    const statuts = await statutsDe(c.id);
    for (const e of await enfantsDu(c.trajet_id)) {
      const s = statuts.get(e.id)?.statut;
      // Matin : enfant pas encore monté (ni absent) ; soir : enfant à bord
      if (c.sens === 'matin' ? s : s !== 'monte') continue;
      const eta = heureEstimee({ points, passes, position, cibleId: e.arret_id });
      const arret = points.find(p => p.id === e.arret_id);
      const proche = arret && distance(position, arret) <= RAYON_PROCHE;
      if (eta != null) await notifierParents(c, e, 'approche', p => MESSAGES.approche(e, c, Math.min(eta, p.bus_delai)), p => eta <= p.bus_delai);
      if (c.sens === 'matin' && (proche || (eta != null && eta <= 2))) await notifierParents(c, e, 'proche', MESSAGES.proche(e));
    }
  }

  // ----- Enregistrer un marquage (chauffeur, administration, parent) -----
  // Renvoie true si c'est un nouveau marquage (pas un renvoi du même uuid)
  async function marquer(c, eleve, { statut, heure, par, parNom, source, correction = false, motif = null, uuid = null }) {
    const [m] = await q(`INSERT INTO bus_marquages (course_id, eleve_id, statut, heure, par, par_nom, source, correction, motif, uuid)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (uuid) DO NOTHING RETURNING id`,
      [c.id, eleve.id, statut, heure, par, parNom, source, correction, motif, uuid]);
    if (!m) return false;
    // Seul le dernier statut de l'enfant compte (un marquage hors connexion peut arriver après une correction)
    const dernier = (await statutsDe(c.id)).get(eleve.id);
    if (dernier?.statut === statut && !c.terminee_le) {
      if (statut === 'monte' || statut === 'descendu') await notifierParents(c, eleve, statut, MESSAGES[statut](eleve, c, heureTunis(heure)));
      // L'arrêt de l'enfant est desservi (matin : monté ; soir : descendu)
      if ((c.sens === 'matin' && statut === 'monte') || (c.sens === 'soir' && statut === 'descendu'))
        await q(`UPDATE bus_courses SET arrets_passes = (SELECT array_agg(DISTINCT x) FROM unnest(arrets_passes || $2::int) x)
          WHERE id = $1`, [c.id, eleve.arret_id]);
    }
    return true;
  }

  // ----- Alerte « trajet pas terminé 30 min après l'heure prévue » et ménage des positions (24 h) -----
  async function verifierRetards() {
    const retards = await q(`UPDATE bus_courses c SET alerte_retard_le = now()
      FROM bus_trajets t, bus b
      WHERE t.id = c.trajet_id AND b.id = t.bus_id AND c.terminee_le IS NULL AND c.alerte_retard_le IS NULL
        AND c.date + CASE WHEN t.sens = 'matin' THEN t.heure_jardin
              ELSE coalesce((SELECT max(heure) FROM bus_arrets a WHERE a.trajet_id = t.id), t.heure_jardin) END
            + interval '${RETARD_ALERTE} minutes' < (now() AT TIME ZONE 'Africa/Tunis')
      RETURNING t.nom, b.numero, t.sens`);
    for (const r of retards)
      await notifier('admin', 'bus', `⚠️ Le trajet « ${r.nom} » (bus ${r.numero}) n'est pas terminé, ${RETARD_ALERTE} min après l'heure prévue. · الرحلة لم تنته بعد.`);
    return retards.length;
  }
  async function effacerPositions() {
    await q(`DELETE FROM bus_positions WHERE heure < now() - interval '24 hours'`);
    await q(`UPDATE bus_courses SET derniere_lat = NULL, derniere_lng = NULL, derniere_position_le = NULL
      WHERE derniere_position_le < now() - interval '24 hours'`);
  }

  // ================= ADMINISTRATION =================
  // Tout le module pour les pages de l'administration
  app.get('/api/bus/gestion', ...gestion, async (req, res) => {
    const [vehicules, chauffeurs, trajets, arrets, affectations] = await Promise.all([
      q(`SELECT b.id::text AS id, b.numero, b.matricule, b.chauffeur_id::text AS "chauffeurId", u.nom AS "chauffeurNom",
           b.telephone, b.capacite FROM bus b LEFT JOIN users u ON u.id = b.chauffeur_id WHERE b.actif ORDER BY b.numero`),
      q(`SELECT id::text AS id, nom, telephone FROM users WHERE role = 'chauffeur' ORDER BY nom`),
      q(`SELECT t.id::text AS id, t.bus_id::text AS "busId", t.sens, t.nom, t.jardin_lat AS "jardinLat", t.jardin_lng AS "jardinLng",
           to_char(t.heure_jardin, 'HH24:MI') AS "heureJardin" FROM bus_trajets t JOIN bus b ON b.id = t.bus_id
         WHERE t.actif AND b.actif ORDER BY t.sens, t.nom`),
      q(`SELECT a.id::text AS id, a.trajet_id::text AS "trajetId", a.ordre, a.nom, a.lat, a.lng, to_char(a.heure, 'HH24:MI') AS heure
         FROM bus_arrets a JOIN bus_trajets t ON t.id = a.trajet_id WHERE t.actif ORDER BY a.trajet_id, a.ordre`),
      q(`SELECT a.eleve_id::text AS "eleveId", a.trajet_id::text AS "trajetId", a.arret_id::text AS "arretId"
         FROM bus_affectations a JOIN bus_trajets t ON t.id = a.trajet_id WHERE t.actif`)
    ]);
    res.json({ vehicules, chauffeurs, trajets, arrets, affectations });
  });

  // ----- Bus -----
  async function lireBus(b) {
    const chauffeurId = b.chauffeurId ? entier(b.chauffeurId) : null;
    if (chauffeurId) exiger((await q(`SELECT 1 FROM users WHERE id = $1 AND role = 'chauffeur'`, [chauffeurId])).length, 'Chauffeur introuvable');
    const capacite = Number.parseInt(b.capacite, 10);
    exiger(capacite >= 1 && capacite <= 100, 'Capacité invalide (1 à 100 places)');
    return [texte(b.numero, 'Numéro du bus').slice(0, 20), texte(b.matricule, 'Matricule').slice(0, 30), chauffeurId,
      telephone(b.telephone, 'Téléphone'), capacite];
  }
  const busEnDouble = e => { if (e.code === '23505') throw new Erreur(409, 'Un bus porte déjà ce numéro'); throw e; };
  app.post('/api/bus/vehicules', ...gestion, async (req, res) => {
    const [b] = await q(`INSERT INTO bus (numero, matricule, chauffeur_id, telephone, capacite) VALUES ($1,$2,$3,$4,$5) RETURNING id::text AS id`,
      await lireBus(req.body)).catch(busEnDouble);
    res.status(201).json({ ok: true, id: b.id });
  });
  app.patch('/api/bus/vehicules/:id', ...gestion, async (req, res) => {
    const r = await q(`UPDATE bus SET numero = $2, matricule = $3, chauffeur_id = $4, telephone = $5, capacite = $6
      WHERE id = $1 AND actif RETURNING id`, [entier(req.params.id), ...await lireBus(req.body)]).catch(busEnDouble);
    exiger(r.length, 'Bus introuvable', 404);
    res.json({ ok: true });
  });
  // Retiré, pas supprimé : l'historique des trajets reste ; ses enfants ne sont plus affectés
  app.delete('/api/bus/vehicules/:id', ...gestion, async (req, res) => {
    const id = entier(req.params.id);
    const r = await q('UPDATE bus SET actif = false WHERE id = $1 AND actif RETURNING id', [id]);
    exiger(r.length, 'Bus introuvable', 404);
    await q(`DELETE FROM bus_affectations WHERE trajet_id IN (SELECT id FROM bus_trajets WHERE bus_id = $1)`, [id]);
    await q('UPDATE bus_trajets SET actif = false WHERE bus_id = $1', [id]);
    res.json({ ok: true });
  });

  // ----- Chauffeurs : comptes créés par l'administration (connexion par téléphone) -----
  app.post('/api/bus/chauffeurs', ...gestion, async (req, res) => {
    const nom = texte(req.body.nom, 'Nom').slice(0, 120);
    const tel = telephone(req.body.telephone, 'Téléphone', true);
    const password = String(req.body.password || '').trim() || cleTel(tel);
    exiger(password.length >= 4, 'Le mot de passe doit contenir au moins 4 caractères');
    try {
      const [u] = await q(`INSERT INTO users (nom, telephone, tel_cle, password, role) VALUES ($1, $2, tel_cle($2), $3, 'chauffeur')
        RETURNING id::text AS id`, [nom, tel, await bcrypt.hash(password, 10)]);
      res.status(201).json({ ok: true, id: u.id, telephone: tel, password });
    } catch (e) {
      if (e.code === '23505') throw new Erreur(409, 'Un chauffeur a déjà ce numéro');
      throw e;
    }
  });
  app.patch('/api/bus/chauffeurs/:id', ...gestion, async (req, res) => {
    const nom = texte(req.body.nom, 'Nom').slice(0, 120);
    const tel = telephone(req.body.telephone, 'Téléphone', true);
    const mdp = String(req.body.password || '').trim();
    exiger(!mdp || mdp.length >= 4, 'Le mot de passe doit contenir au moins 4 caractères');
    const r = await q(`UPDATE users SET nom = $2, telephone = $3, tel_cle = tel_cle($3) ${mdp ? ', password = $4' : ''}
      WHERE id = $1 AND role = 'chauffeur' RETURNING id`, [entier(req.params.id), nom, tel, ...(mdp ? [await bcrypt.hash(mdp, 10)] : [])])
      .catch(e => { if (e.code === '23505') throw new Erreur(409, 'Un chauffeur a déjà ce numéro'); throw e; });
    exiger(r.length, 'Chauffeur introuvable', 404);
    res.json({ ok: true });
  });
  // Le nom du chauffeur reste dans l'historique des marquages
  app.delete('/api/bus/chauffeurs/:id', ...gestion, async (req, res) => {
    const r = await q(`DELETE FROM users WHERE id = $1 AND role = 'chauffeur' RETURNING id`, [entier(req.params.id)]);
    exiger(r.length, 'Chauffeur introuvable', 404);
    res.json({ ok: true });
  });

  // ----- Trajets et arrêts -----
  async function lireTrajet(b) {
    const busId = entier(b.busId);
    exiger((await q('SELECT 1 FROM bus WHERE id = $1 AND actif', [busId])).length, 'Bus introuvable');
    exiger(['matin', 'soir'].includes(b.sens), 'Choisissez matin ou soir');
    const [jardinLat, jardinLng] = coordonnees(b.jardinLat, b.jardinLng, 'Jardin');
    const arrets = (Array.isArray(b.arrets) ? b.arrets : []).map((a, i) => {
      const [lat, lng] = coordonnees(a.lat, a.lng, `Arrêt ${i + 1}`);
      return { id: a.id ? entier(a.id) : null, nom: texte(a.nom, `Nom de l'arrêt ${i + 1}`).slice(0, 80), lat, lng,
        heure: heureValide(a.heure, `Arrêt ${i + 1}`) };
    });
    exiger(arrets.length >= 1 && arrets.length <= 60, 'Ajoutez au moins un arrêt (60 au maximum)');
    for (let i = 1; i < arrets.length; i++) exiger(arrets[i].heure >= arrets[i - 1].heure, 'Les heures des arrêts doivent suivre leur ordre');
    const heureJardin = heureValide(b.heureJardin, b.sens === 'matin' ? 'Arrivée au jardin' : 'Départ du jardin');
    exiger(b.sens === 'matin' ? heureJardin >= arrets.at(-1).heure : heureJardin <= arrets[0].heure,
      b.sens === 'matin' ? "L'arrivée au jardin doit être après le dernier arrêt" : 'Le départ du jardin doit être avant le premier arrêt');
    return { busId, sens: b.sens, nom: texte(b.nom, 'Nom du trajet').slice(0, 80), jardinLat, jardinLng, heureJardin, arrets };
  }
  // Arrêts remplacés : ceux qui gardent leur identifiant gardent leurs enfants
  async function enregistrerArrets(trajetId, arrets) {
    const garder = arrets.filter(a => a.id).map(a => a.id);
    await q('DELETE FROM bus_arrets WHERE trajet_id = $1 AND NOT (id = ANY($2::int[]))', [trajetId, garder]);
    await q('UPDATE bus_arrets SET ordre = ordre + 1000 WHERE trajet_id = $1', [trajetId]);
    for (const [i, a] of arrets.entries()) {
      const r = a.id ? await q(`UPDATE bus_arrets SET ordre = $3, nom = $4, lat = $5, lng = $6, heure = $7 WHERE id = $1 AND trajet_id = $2
        RETURNING id`, [a.id, trajetId, i + 1, a.nom, a.lat, a.lng, a.heure]) : [];
      if (!r.length) await q('INSERT INTO bus_arrets (trajet_id, ordre, nom, lat, lng, heure) VALUES ($1,$2,$3,$4,$5,$6)',
        [trajetId, i + 1, a.nom, a.lat, a.lng, a.heure]);
    }
  }
  app.post('/api/bus/trajets', ...gestion, async (req, res) => {
    const t = await lireTrajet(req.body);
    const [r] = await q(`INSERT INTO bus_trajets (bus_id, sens, nom, jardin_lat, jardin_lng, heure_jardin) VALUES ($1,$2,$3,$4,$5,$6)
      RETURNING id`, [t.busId, t.sens, t.nom, t.jardinLat, t.jardinLng, t.heureJardin]);
    await enregistrerArrets(r.id, t.arrets.map(a => ({ ...a, id: null })));
    res.status(201).json({ ok: true, id: String(r.id) });
  });
  app.patch('/api/bus/trajets/:id', ...gestion, async (req, res) => {
    const id = entier(req.params.id), t = await lireTrajet(req.body);
    const r = await q(`UPDATE bus_trajets SET bus_id = $2, sens = $3, nom = $4, jardin_lat = $5, jardin_lng = $6, heure_jardin = $7
      WHERE id = $1 AND actif RETURNING id`, [id, t.busId, t.sens, t.nom, t.jardinLat, t.jardinLng, t.heureJardin]);
    exiger(r.length, 'Trajet introuvable', 404);
    await enregistrerArrets(id, t.arrets);
    res.json({ ok: true });
  });
  app.delete('/api/bus/trajets/:id', ...gestion, async (req, res) => {
    const id = entier(req.params.id);
    const r = await q('UPDATE bus_trajets SET actif = false WHERE id = $1 AND actif RETURNING id', [id]);
    exiger(r.length, 'Trajet introuvable', 404);
    await q('DELETE FROM bus_affectations WHERE trajet_id = $1', [id]);
    res.json({ ok: true });
  });

  // ----- Enfants affectés à un trajet (remplace la liste). Un seul trajet du matin et un seul du soir par enfant.
  // Capacité du bus dépassée : enregistré quand même, avec une alerte dans la réponse.
  app.put('/api/bus/trajets/:id/affectations', ...gestion, async (req, res) => {
    const id = entier(req.params.id);
    const [t] = await q(`SELECT t.sens, b.capacite FROM bus_trajets t JOIN bus b ON b.id = t.bus_id WHERE t.id = $1 AND t.actif`, [id]);
    exiger(t, 'Trajet introuvable', 404);
    const liste = (Array.isArray(req.body.affectations) ? req.body.affectations : []).map(a => ({ eleveId: entier(a.eleveId), arretId: entier(a.arretId) }));
    exiger(new Set(liste.map(a => a.eleveId)).size === liste.length, 'Un enfant ne peut être affecté qu\'une fois au même trajet');
    const arrets = new Set((await q('SELECT id FROM bus_arrets WHERE trajet_id = $1', [id])).map(r => r.id));
    exiger(liste.every(a => arrets.has(a.arretId)), 'Arrêt inconnu pour ce trajet');
    const eleves = new Set((await q('SELECT id FROM eleves WHERE id = ANY($1::int[])', [liste.map(a => a.eleveId)])).map(r => r.id));
    exiger(liste.every(a => eleves.has(a.eleveId)), 'Élève introuvable');
    await q('DELETE FROM bus_affectations WHERE trajet_id = $1', [id]);
    // Retiré des autres trajets du même sens
    await q(`DELETE FROM bus_affectations a USING bus_trajets t WHERE t.id = a.trajet_id AND t.sens = $1 AND a.eleve_id = ANY($2::int[])`,
      [t.sens, liste.map(a => a.eleveId)]);
    for (const a of liste) await q('INSERT INTO bus_affectations (eleve_id, trajet_id, arret_id) VALUES ($1,$2,$3)', [a.eleveId, id, a.arretId]);
    const depassement = Math.max(0, liste.length - t.capacite);
    res.json({ ok: true, enfants: liste.length, capacite: t.capacite, depassement,
      alerte: depassement ? `⚠️ Capacité dépassée : ${liste.length} enfants pour ${t.capacite} places.` : null });
  });

  // ----- Suivi : trajets du jour (en cours et terminés), avec position et statuts -----
  app.get('/api/bus/en-cours', ...gestion, async (req, res) => {
    await verifierRetards();
    const courses = await q(`SELECT c.id::text AS id, t.id::text AS "trajetId", t.nom AS trajet, t.sens, b.numero AS bus, b.matricule,
        u.nom AS chauffeur, b.telephone, to_char(c.demarree_le AT TIME ZONE 'Africa/Tunis', 'HH24:MI') AS "demarreeA",
        to_char(c.terminee_le AT TIME ZONE 'Africa/Tunis', 'HH24:MI') AS "termineeA", c.alerte_retard_le IS NOT NULL AS retard,
        c.derniere_lat AS lat, c.derniere_lng AS lng, extract(epoch FROM now() - c.derniere_position_le)::int AS "ageSecondes",
        to_char(c.derniere_position_le AT TIME ZONE 'Africa/Tunis', 'HH24:MI:SS') AS "positionA",
        (SELECT count(*)::int FROM bus_affectations a WHERE a.trajet_id = t.id) AS enfants,
        (SELECT json_object_agg(s.statut, s.n) FROM (SELECT d.statut, count(*)::int AS n FROM (SELECT DISTINCT ON (eleve_id) statut
           FROM bus_marquages m WHERE m.course_id = c.id AND m.eleve_id IS NOT NULL ORDER BY eleve_id, heure DESC, id DESC) d
           GROUP BY d.statut) s) AS statuts
      FROM bus_courses c JOIN bus_trajets t ON t.id = c.trajet_id JOIN bus b ON b.id = t.bus_id
      LEFT JOIN users u ON u.id = c.chauffeur_id
      WHERE c.date = $1 ORDER BY c.terminee_le IS NOT NULL, c.demarree_le DESC`, [aujourdhui()]);
    res.json({ courses });
  });
  // Détail d'un trajet du jour : chaque enfant, son statut et tout l'historique (auteur, heure, corrections)
  app.get('/api/bus/courses/:id', ...gestion, async (req, res) => {
    const c = await course(entier(req.params.id));
    const statuts = await statutsDe(c.id);
    const enfants = (await enfantsDu(c.trajet_id)).map(e => ({ id: String(e.id), nom: e.nom, classe: e.classe,
      arretId: String(e.arret_id), statut: statuts.get(e.id)?.statut || null }));
    const historique = await q(`SELECT m.id::text AS id, m.eleve_id::text AS "eleveId", e.nom AS "eleveNom", m.statut, m.source,
        m.correction, m.motif, m.par_nom AS par, to_char(m.heure AT TIME ZONE 'Africa/Tunis', 'HH24:MI:SS') AS heure,
        to_char(m.saisi_le AT TIME ZONE 'Africa/Tunis', 'HH24:MI:SS') AS "saisiA"
      FROM bus_marquages m LEFT JOIN eleves e ON e.id = m.eleve_id WHERE m.course_id = $1 ORDER BY m.heure DESC, m.id DESC`, [c.id]);
    res.json({ course: { id: String(c.id), trajet: c.trajet_nom, sens: c.sens, bus: c.bus_numero, terminee: Boolean(c.terminee_le) },
      arrets: await arretsDu(c.trajet_id), enfants, historique });
  });
  // Correction par l'administration (motif obligatoire ; auteur et heure gardés)
  app.post('/api/bus/courses/:id/corrections', ...gestion, async (req, res) => {
    const c = await course(entier(req.params.id));
    const statut = req.body.statut;
    exiger(['monte', 'descendu', 'absent'].includes(statut), 'Statut invalide');
    const motif = texte(req.body.motif, 'Motif de la correction').slice(0, 300);
    const [eleve] = await q(`SELECT e.id, e.nom, a.arret_id FROM eleves e JOIN bus_affectations a ON a.eleve_id = e.id AND a.trajet_id = $2
      WHERE e.id = $1`, [entier(req.body.eleveId), c.trajet_id]);
    exiger(eleve, "Cet enfant n'est pas affecté à ce trajet", 404);
    await marquer(c, eleve, { statut, heure: new Date(), par: req.user.id, parNom: req.user.nom, source: 'administration', correction: true, motif });
    res.status(201).json({ ok: true });
  });

  // ================= CHAUFFEUR : ses trajets seulement =================
  app.get('/api/chauffeur/donnees', ...chauffeur, async (req, res) => {
    const trajets = await q(`SELECT t.id::text AS id, t.nom, t.sens, to_char(t.heure_jardin, 'HH24:MI') AS "heureJardin",
        b.numero AS bus, b.matricule, (SELECT count(*)::int FROM bus_affectations a WHERE a.trajet_id = t.id) AS enfants,
        c.id::text AS "courseId", c.terminee_le IS NOT NULL AS termine,
        to_char((SELECT min(heure) FROM bus_arrets a WHERE a.trajet_id = t.id), 'HH24:MI') AS "premierArret"
      FROM bus_trajets t JOIN bus b ON b.id = t.bus_id
      LEFT JOIN bus_courses c ON c.trajet_id = t.id AND c.date = $2
      WHERE t.actif AND b.actif AND b.chauffeur_id = $1 ORDER BY t.sens, t.heure_jardin`, [req.user.id, aujourdhui()]);
    res.json({ trajets });
  });

  // « Démarrer le trajet » (ou reprendre celui d'aujourd'hui s'il n'est pas terminé)
  app.post('/api/chauffeur/trajets/:id/demarrer', ...chauffeur, async (req, res) => {
    const id = entier(req.params.id);
    const [t] = await q(`SELECT t.id FROM bus_trajets t JOIN bus b ON b.id = t.bus_id WHERE t.id = $1 AND t.actif AND b.actif AND b.chauffeur_id = $2`,
      [id, req.user.id]);
    exiger(t, "Ce trajet n'est pas le vôtre.", 403);
    const [nouveau] = await q(`INSERT INTO bus_courses (trajet_id, date, chauffeur_id) VALUES ($1, $2, $3) ON CONFLICT (trajet_id, date) DO NOTHING
      RETURNING id`, [id, aujourdhui(), req.user.id]);
    const [existant] = await q('SELECT id, terminee_le FROM bus_courses WHERE trajet_id = $1 AND date = $2', [id, aujourdhui()]);
    exiger(!existant.terminee_le, "Ce trajet est déjà terminé aujourd'hui.", 409);
    const c = await course(existant.id);
    if (nouveau) {
      const enfants = await enfantsDu(c.trajet_id);
      // Enfants signalés absents par leurs parents : marqués absents
      const signales = new Set((await q(`SELECT eleve_id FROM bus_absences_parent WHERE date = $1 AND sens = $2`, [c.date, c.sens])).map(r => r.eleve_id));
      for (const e of enfants.filter(x => signales.has(x.id)))
        await marquer(c, e, { statut: 'absent', heure: new Date(), par: null, parNom: 'Parent', source: 'parent' });
      if (c.sens === 'matin')
        for (const e of enfants.filter(x => !signales.has(x.id))) await notifierParents(c, e, 'demarre', MESSAGES.demarre(e, c));
    }
    res.status(nouveau ? 201 : 200).json({ ok: true, courseId: String(c.id) });
  });

  // Liste par arrêt : noms des enfants, téléphone du parent, statut
  app.get('/api/chauffeur/courses/:id', ...chauffeur, async (req, res) => {
    const c = await courseDuChauffeur(req);
    const statuts = await statutsDe(c.id);
    const enfants = await enfantsDu(c.trajet_id);
    const signales = new Set((await q(`SELECT eleve_id FROM bus_absences_parent WHERE date = $1 AND sens = $2`, [c.date, c.sens])).map(r => r.eleve_id));
    const arrets = (await arretsDu(c.trajet_id)).map(a => ({ id: String(a.id), nom: a.nom, lat: a.lat, lng: a.lng, heure: hhmm(a.heure),
      passe: c.arrets_passes.includes(a.id),
      enfants: enfants.filter(e => e.arret_id === a.id).map(e => ({
        id: String(e.id), nom: e.nom, classe: e.classe,
        telephone: e.tel_pere || e.tel_mere, telephone2: e.tel_pere && e.tel_mere ? e.tel_mere : null,
        statut: statuts.get(e.id)?.statut || null,
        heure: statuts.get(e.id) ? heureTunis(statuts.get(e.id).heure) : null,
        signaleAbsent: signales.has(e.id)
      }))
    }));
    const historique = await q(`SELECT m.eleve_id::text AS "eleveId", m.statut, m.correction, m.par_nom AS par,
        to_char(m.heure AT TIME ZONE 'Africa/Tunis', 'HH24:MI') AS heure
      FROM bus_marquages m WHERE m.course_id = $1 ORDER BY m.heure DESC, m.id DESC LIMIT 200`, [c.id]);
    res.json({ course: { id: String(c.id), trajet: c.trajet_nom, sens: c.sens, bus: c.bus_numero, terminee: Boolean(c.terminee_le),
      jardin: { lat: c.jardin_lat, lng: c.jardin_lng, heure: hhmm(c.heure_jardin) } }, arrets, historique });
  });

  // Marquages (renvoyés tels quels après une coupure de réseau : uuid et heure réelle du téléphone)
  app.post('/api/chauffeur/courses/:id/marquages', ...chauffeur, async (req, res) => {
    const c = await courseDuChauffeur(req);
    exiger(!c.terminee_le, 'Ce trajet est terminé : demandez une correction à l\'administration.', 409);
    const liste = (Array.isArray(req.body.marquages) ? req.body.marquages : []).slice(0, 200);
    const affectes = new Map((await enfantsDu(c.trajet_id)).map(e => [e.id, e]));
    const debut = new Date(c.demarree_le).getTime() - 10 * 60e3, maintenant = Date.now() + 2 * 60e3;
    const resultats = [];
    for (const m of liste) {
      const eleve = affectes.get(Number.parseInt(m.eleveId, 10));
      const heure = new Date(m.heure || Date.now());
      const uuid = /^[0-9a-f-]{36}$/i.test(String(m.uuid || '')) ? m.uuid : null;
      if (!eleve || !['monte', 'descendu', 'absent'].includes(m.statut) || !uuid || Number.isNaN(heure.getTime())
        || heure.getTime() < debut || heure.getTime() > maintenant) {
        resultats.push({ uuid: m.uuid, ok: false });
        continue;
      }
      const nouveau = await marquer(c, eleve, { statut: m.statut, heure, par: req.user.id, parNom: req.user.nom, source: 'chauffeur',
        correction: Boolean(m.correction), motif: optionnel(m.motif, 300), uuid });
      resultats.push({ uuid, ok: true, nouveau });
    }
    res.json({ ok: true, resultats });
  });

  // Positions GPS (toutes les ~8 s ; plusieurs d'un coup après une coupure de réseau)
  app.post('/api/chauffeur/courses/:id/positions', ...chauffeur, async (req, res) => {
    const c = await courseDuChauffeur(req);
    exiger(!c.terminee_le, 'Ce trajet est terminé : le partage de position est arrêté.', 409);
    const liste = (Array.isArray(req.body.positions) ? req.body.positions : [req.body]).slice(-50);
    const debut = new Date(c.demarree_le).getTime() - 60e3, maintenant = Date.now() + 60e3;
    let derniere = c.derniere_position_le ? { lat: c.derniere_lat, lng: c.derniere_lng, t: new Date(c.derniere_position_le).getTime() } : null;
    let acceptees = 0;
    for (const p of liste) {
      const lat = Number(p.lat), lng = Number(p.lng), t = new Date(p.heure || Date.now()).getTime();
      const precision = p.precision == null ? null : Number(p.precision);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || Number.isNaN(t)) continue;
      if (t < debut || t > maintenant || (precision != null && precision > PRECISION_MAX)) continue;
      if (derniere) {
        const dt = (t - derniere.t) / 1000;
        if (dt < 2) continue;                                   // trop rapproché
        if (dt < 60 && distance(derniere, { lat, lng }) / dt * 3.6 > VITESSE_MAX) continue;   // saut impossible
      }
      const vitesse = p.vitesse == null || !Number.isFinite(Number(p.vitesse)) ? null : Number(p.vitesse);
      await q('INSERT INTO bus_positions (course_id, lat, lng, precision, vitesse, heure) VALUES ($1,$2,$3,$4,$5,$6)',
        [c.id, lat, lng, precision, vitesse, new Date(t)]);
      derniere = { lat, lng, t };
      acceptees++;
    }
    if (acceptees) {
      const points = parcours(c, await arretsDu(c.trajet_id));
      const passes = arretsPasses(points, c.arrets_passes, derniere);
      await q(`UPDATE bus_courses SET derniere_lat = $2, derniere_lng = $3, derniere_position_le = $4, arrets_passes = $5 WHERE id = $1`,
        [c.id, derniere.lat, derniere.lng, new Date(derniere.t), passes]);
      // Notifications seulement sur une position récente (pas sur un vieux point envoyé après une coupure)
      if (Date.now() - derniere.t < POSITION_PERIMEE * 1000) await notificationsApproche(c, derniere, c.arrets_passes);
    }
    res.json({ ok: true, acceptees });
  });

  // « Terminer le trajet » : bloqué si un enfant est à bord ou sans statut ; le chauffeur confirme que le bus est vide
  app.post('/api/chauffeur/courses/:id/terminer', ...chauffeur, async (req, res) => {
    const c = await courseDuChauffeur(req);
    exiger(!c.terminee_le, 'Ce trajet est déjà terminé.', 409);
    const statuts = await statutsDe(c.id);
    const bloquants = enfantsBloquants((await enfantsDu(c.trajet_id)).map(e => ({ nom: e.nom, statut: statuts.get(e.id)?.statut })));
    if (bloquants.length) {
      const aBord = bloquants.filter(e => e.statut === 'monte').map(e => e.nom), sans = bloquants.filter(e => !e.statut).map(e => e.nom);
      throw new Erreur(409, [aBord.length && `Encore à bord : ${aBord.join(', ')}.`, sans.length && `Sans statut : ${sans.join(', ')}.`]
        .filter(Boolean).join(' ') + ' Marquez chaque enfant avant de terminer le trajet.');
    }
    exiger(req.body.busVide === true, 'Confirmez « J\'ai vérifié que le bus est vide ».');
    await q('UPDATE bus_courses SET terminee_le = now(), bus_vide_confirme = true WHERE id = $1 AND terminee_le IS NULL', [c.id]);
    res.json({ ok: true });
  });

  // ================= PARENT =================
  // Ses enfants dans le bus aujourd'hui : position du bus seulement si les règles le permettent
  app.get('/api/bus/suivi', auth, bus, exigerRole('parent'), async (req, res) => {
    const lignes = await q(`SELECT e.id, e.nom, t.id AS trajet_id, t.sens, t.nom AS trajet, t.jardin_lat, t.jardin_lng,
        t.heure_jardin::text AS heure_jardin, b.numero AS bus, a.arret_id, ar.nom AS arret_nom, ar.lat AS arret_lat, ar.lng AS arret_lng,
        ar.heure::text AS arret_heure, c.id AS course_id, c.terminee_le, c.arrets_passes, c.derniere_lat, c.derniere_lng,
        c.derniere_position_le, extract(epoch FROM now() - c.derniere_position_le) AS age,
        EXISTS (SELECT 1 FROM bus_absences_parent x WHERE x.eleve_id = e.id AND x.date = $2 AND x.sens = t.sens) AS signale
      FROM eleves e JOIN bus_affectations a ON a.eleve_id = e.id JOIN bus_trajets t ON t.id = a.trajet_id AND t.actif
      JOIN bus b ON b.id = t.bus_id AND b.actif JOIN bus_arrets ar ON ar.id = a.arret_id
      LEFT JOIN bus_courses c ON c.trajet_id = t.id AND c.date = $2
      WHERE ${MES_ENFANTS.replace(/\$1/g, '$1')} ORDER BY e.nom, t.sens`, [req.user.telCle, aujourdhui()]);
    const enfants = [];
    for (const l of lignes) {
      const s = l.course_id ? (await statutsDe(l.course_id)).get(l.id) : null;
      const enCours = Boolean(l.course_id && !l.terminee_le);
      const e = { eleveId: String(l.id), nom: l.nom, sens: l.sens, trajet: l.trajet, bus: l.bus,
        arret: { nom: l.arret_nom, lat: l.arret_lat, lng: l.arret_lng, heure: hhmm(l.arret_heure) },
        statut: s?.statut || null, heureStatut: s ? heureTunis(s.heure) : null, absentSignale: l.signale,
        enCours, termine: Boolean(l.terminee_le), visible: false };
      if (suiviAutorise({ sens: l.sens, statut: e.statut, absentSignale: l.signale, enCours }) && l.derniere_position_le) {
        const aJour = l.age <= POSITION_PERIMEE;
        // Matin, une fois monté : vers le jardin ; sinon vers son arrêt
        const versJardin = l.sens === 'matin' && e.statut === 'monte';
        const cible = versJardin ? 0 : l.arret_id;
        const points = parcours({ sens: l.sens, jardin_lat: l.jardin_lat, jardin_lng: l.jardin_lng, heure_jardin: l.heure_jardin },
          await arretsDu(l.trajet_id));
        Object.assign(e, { visible: true, aJour, versJardin,
          position: { lat: l.derniere_lat, lng: l.derniere_lng, heure: heureTunis(l.derniere_position_le) },
          jardin: versJardin ? { lat: l.jardin_lat, lng: l.jardin_lng } : undefined,
          heurePrevue: hhmm(versJardin ? l.heure_jardin : l.arret_heure),
          etaMinutes: aJour ? heureEstimee({ points, passes: l.arrets_passes, position: { lat: l.derniere_lat, lng: l.derniere_lng }, cibleId: cible }) : null });
      } else if (suiviAutorise({ sens: l.sens, statut: e.statut, absentSignale: l.signale, enCours })) {
        Object.assign(e, { visible: true, aJour: false, position: null, heurePrevue: e.arret.heure, etaMinutes: null });
      }
      enfants.push(e);
    }
    const [{ bus_delai: delai }] = await q('SELECT bus_delai FROM users WHERE id = $1', [req.user.id]);
    res.json({ enfants, delai });
  });

  // « Mon enfant ne prend pas le bus aujourd'hui » (annulable tant que le trajet n'a pas démarré)
  app.post('/api/bus/absence', auth, bus, exigerRole('parent'), async (req, res) => {
    const [eleve] = await q(`SELECT id, nom FROM eleves WHERE id = $2 AND ${MES_ENFANTS}`, [req.user.telCle, entier(req.body.eleveId)]);
    exiger(eleve, 'Enfant introuvable', 404);
    const sens = req.body.sens;
    exiger(['matin', 'soir'].includes(sens), 'Choisissez matin ou soir');
    const [aff] = await q(`SELECT a.trajet_id, a.arret_id FROM bus_affectations a JOIN bus_trajets t ON t.id = a.trajet_id
      WHERE a.eleve_id = $1 AND t.sens = $2 AND t.actif`, [eleve.id, sens]);
    exiger(aff, `${eleve.nom} ne prend pas de bus le ${sens}.`, 404);
    const [c] = await q('SELECT id FROM bus_courses WHERE trajet_id = $1 AND date = $2', [aff.trajet_id, aujourdhui()]);
    const absent = req.body.absent !== false;
    if (!absent) {
      exiger(!c, 'Le trajet a déjà démarré : contactez l\'administration.', 409);
      await q('DELETE FROM bus_absences_parent WHERE eleve_id = $1 AND date = $2 AND sens = $3', [eleve.id, aujourdhui(), sens]);
      return res.json({ ok: true, absent: false });
    }
    if (c) {
      const cc = await course(c.id);
      exiger(!cc.terminee_le, 'Le trajet est déjà terminé.', 409);
      const s = (await statutsDe(c.id)).get(eleve.id)?.statut;
      exiger(!s || s === 'absent', `${eleve.nom} est déjà ${s === 'monte' ? 'dans le bus' : 'descendu(e)'}.`, 409);
    }
    await q(`INSERT INTO bus_absences_parent (eleve_id, date, sens, parent_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [eleve.id, aujourdhui(), sens, req.user.id]);
    if (c) await marquer(await course(c.id), { ...eleve, arret_id: aff.arret_id },
      { statut: 'absent', heure: new Date(), par: req.user.id, parNom: req.user.nom, source: 'parent' });
    res.status(201).json({ ok: true, absent: true });
  });

  app.patch('/api/bus/preferences', auth, bus, exigerRole('parent'), async (req, res) => {
    const delai = Number(req.body.delai);
    exiger([5, 10, 15].includes(delai), 'Délai invalide : 5, 10 ou 15 minutes');
    await q('UPDATE users SET bus_delai = $2 WHERE id = $1', [req.user.id, delai]);
    res.json({ ok: true, delai });
  });

  return { verifierRetards, effacerPositions };
}
