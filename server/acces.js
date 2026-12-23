/* =========================================================
   Tefli — interfaces, modules et droits d'accès
   Le directeur choisit les interfaces de son jardin (A, B ou C) et ses modules. Tout ce qui n'est pas activé
   est refusé par le serveur (403), même si l'application ne l'affiche pas : c'est ici que tout se décide.
     A = Administration + Parents
     B = Administration + Parents + Profs
     C = Administration + Parents + Profs + Direction
   Désactiver masque les données sans les supprimer ; les comptes concernés sont bloqués, pas supprimés.
   ========================================================= */

export const MODULES = ['cours', 'travail', 'bus', 'presence', 'declarations', 'finance'];
export const INTERFACES = ['A', 'B', 'C'];
// Jardins inscrits avant les modules : ce qu'ils utilisaient déjà (bus et finance désactivés)
export const CONFIG_PAR_DEFAUT = Object.freeze({ interfaces: 'A', modules: ['cours', 'travail', 'presence', 'declarations'] });

const avecProfs = i => i === 'B' || i === 'C';
const avecDirection = i => i === 'C';

// Configuration d'un jardin, toujours cohérente (finance retirée sans Direction)
export function configuration(jardin) {
  const interfaces = INTERFACES.includes(jardin?.interfaces) ? jardin.interfaces : CONFIG_PAR_DEFAUT.interfaces;
  const liste = Array.isArray(jardin?.modules) ? jardin.modules : CONFIG_PAR_DEFAUT.modules;
  const modules = MODULES.filter(m => liste.includes(m) && (m !== 'finance' || avecDirection(interfaces)));
  return { interfaces, modules };
}

// Configuration envoyée par l'application (inscription, Paramètres) : vérifiée, ou erreur (message)
export function lireConfiguration(interfaces, modules) {
  const i = String(interfaces ?? '').trim().toUpperCase();
  if (!INTERFACES.includes(i)) return { erreur: 'Choisissez les interfaces de votre jardin (A, B ou C).' };
  let liste = modules;
  if (typeof liste === 'string') {
    try { liste = JSON.parse(liste); } catch { liste = liste.split(','); }
  }
  liste = [...new Set([].concat(liste ?? []).map(m => String(m).trim()).filter(Boolean))];
  const inconnu = liste.find(m => !MODULES.includes(m));
  if (inconnu) return { erreur: `Module inconnu : ${inconnu}` };
  if (liste.includes('finance') && !avecDirection(i)) return { erreur: 'Le module Finance est disponible avec l\'espace Direction.' };
  return { interfaces: i, modules: MODULES.filter(m => liste.includes(m)) };
}

export const moduleActif = (jardin, m) => configuration(jardin).modules.includes(m);

// Le compte peut-il encore se connecter ? (interface ou module retiré → bloqué)
export function compteActif(jardin, user) {
  const { interfaces, modules } = configuration(jardin);
  switch (user?.role) {
    case 'admin': case 'parent': return true;
    case 'prof': return avecProfs(interfaces);
    case 'direction': return avecDirection(interfaces);
    case 'chauffeur': return modules.includes('bus');
    default: return false;
  }
}
const ESPACE_RETIRE = {
  prof: "L'espace Profs n'est plus activé dans ce jardin d'enfants : votre compte est suspendu. Contactez l'administration.",
  direction: "L'espace Direction n'est plus activé dans ce jardin d'enfants : votre compte est suspendu.",
  chauffeur: "Le module Bus n'est plus activé dans ce jardin d'enfants : votre compte est suspendu. Contactez l'administration."
};
export const messageCompteBloque = user => ESPACE_RETIRE[user?.role] || 'Votre compte est suspendu.';

// Rôles effectifs : l'admin principal a aussi le rôle Direction avec l'interface C
export function rolesDe(jardin, user) {
  if (!user || !compteActif(jardin, user)) return [];
  const r = [user.role];
  if (user.role === 'admin' && user.principal && avecDirection(configuration(jardin).interfaces)) r.push('direction');
  return r;
}
export const aLeRole = (jardin, user, ...roles) => rolesDe(jardin, user).some(r => roles.includes(r));

// Qui publie les cours et le travail à la maison, et qui fait l'appel :
// les profs (pour leurs classes) quand l'espace Profs existe, sinon l'administration
export const roleEnseignant = jardin => avecProfs(configuration(jardin).interfaces) ? 'prof' : 'admin';

// Module de chaque type de notification : une notification d'un module désactivé n'est ni envoyée ni affichée
const MODULE_NOTIFICATION = {
  cours: 'cours', travail: 'travail', absence: 'presence', reclamation: 'declarations', note: 'declarations',
  bus: 'bus', finance: 'finance'
};
export const moduleDeNotification = type => MODULE_NOTIFICATION[String(type).split(':')[0]] || null;
export const notificationVisible = (jardin, type) => { const m = moduleDeNotification(type); return !m || moduleActif(jardin, m); };
// Types de notifications masqués dans ce jardin (pour la requête SQL)
export const typesMasques = jardin => Object.keys(MODULE_NOTIFICATION).filter(t => !moduleActif(jardin, MODULE_NOTIFICATION[t]));

// Ce que l'application peut afficher pour ce compte (le serveur revérifie à chaque requête)
export function droits(jardin, user) {
  const { interfaces, modules } = configuration(jardin);
  const roles = rolesDe(jardin, user);
  const enseignant = roles.includes(roleEnseignant(jardin));
  return {
    interfaces, modules, roles,
    principal: Boolean(user?.principal && user.role === 'admin'),
    espaces: [...new Set(roles.map(r => ({ admin: 'administration', parent: 'parents', prof: 'profs', direction: 'direction', chauffeur: 'chauffeur' })[r]))],
    publier: { cours: enseignant && modules.includes('cours'), travail: enseignant && modules.includes('travail') },
    appel: enseignant && modules.includes('presence')
  };
}

// ================= MIDDLEWARES EXPRESS (après auth : req.jardin et req.user) =================
const refus = (res, erreur) => res.status(403).json({ erreur });
export const MODULE_INACTIF = "Ce module n'est pas activé pour votre jardin d'enfants.";
export const ROLE_REFUSE = 'Action non autorisée pour votre rôle.';

// Tous les modules indiqués doivent être activés
export const exigerModule = (...ms) => (req, res, next) =>
  ms.every(m => moduleActif(req.jardin, m)) ? next() : refus(res, MODULE_INACTIF);
// Au moins un des rôles (rôles effectifs : l'admin principal est aussi Direction en C)
export const exigerRole = (...roles) => (req, res, next) =>
  aLeRole(req.jardin, req.user, ...roles) ? next() : refus(res, ROLE_REFUSE);
// Seulement l'admin principal
export const exigerPrincipal = (req, res, next) =>
  req.user?.role === 'admin' && req.user.principal ? next() : refus(res, "Seul l'administrateur principal peut faire cette modification.");
