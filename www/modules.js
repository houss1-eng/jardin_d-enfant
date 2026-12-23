/* =========================================================
   Tefli — interfaces (A, B, C) et modules du jardin
   - Menus, accueil et pages selon les droits envoyés par le serveur (DB.droits) : ce qui n'est pas choisi n'apparaît pas.
   - Paramètres (admin principal), Profs, espace Prof, espace Direction.
   - Module Bus : gestion (administration), suivi en direct, écran du chauffeur (hors ligne), suivi du parent.
   - Module Finance : tarifs, paiements, impayés, dépenses, tableau de bord et bilan de la Direction, paiements du parent.
   Le serveur vérifie tout (403) : ces écrans n'affichent que ce qui est permis.
   Compatibilité : ES2018 (pas de « ?? », « ?. », Array.at…), comme app.js.
   ========================================================= */

// ================= DROITS =================
const MODULES = [['cours', 'Cours du jour', '📚'], ['travail', 'Travail à la maison', '📝'], ['bus', 'Bus', '🚌'],
  ['presence', 'Présence', '📋'], ['declarations', 'Déclarations', '📒'], ['finance', 'Finance', '💰']];
const INTERFACES = [['A', 'Administration + Parents'], ['B', 'Administration + Parents + Profs'], ['C', 'Administration + Parents + Profs + Direction']];
function droits() {
  return DB.droits || { interfaces: 'A', modules: [], roles: user ? [user.role] : [], espaces: [], publier: {}, appel: false, principal: false };
}
const mod = m => droits().modules.indexOf(m) >= 0;
const avecProfs = () => ['B', 'C'].indexOf(droits().interfaces) >= 0;
const estDirection = () => droits().roles.indexOf('direction') >= 0;
let espace = null;   // admin principal en interface C : 'administration' ou 'direction'
function espaceActuel() {
  if (!user) return null;
  if (user.role === 'admin') return espace === 'direction' && estDirection() ? 'direction' : 'administration';
  return { parent: 'parents', prof: 'profs', chauffeur: 'chauffeur', direction: 'direction' }[user.role];
}
const NOM_ESPACE = { administration: 'Administration', parents: 'Parents', profs: 'Profs', direction: 'Direction', chauffeur: 'Chauffeur' };

// Menu de l'utilisateur connecté (et de l'espace choisi)
function menuCourant() {
  if (!user) return [];
  const d = droits(), fin = [['notifs', '🔔', 'Notifications'], ['profil', '👤', 'Mon profil']];
  const garder = l => l.filter(Boolean);
  if (user.role === 'chauffeur') return [['chauffeur', '🚌', 'Mes trajets'], ['profil', '👤', 'Mon profil']];
  if (user.role === 'parent') return garder([['dashboard', '🏠', 'Mes enfants'],
    mod('cours') && ['coursParent', '📚', 'Cours du jour'], mod('travail') && ['travailParent', '📝', 'Travail à la maison'],
    mod('presence') && ['absencesParent', '📋', 'Absences'], ['cantineParent', '🍽️', 'Cantine'],
    mod('bus') && ['busParent', '🚌', 'Bus'], mod('finance') && ['financeParent', '💰', 'Paiements'],
    ['emploiParent', '🗓️', 'Emploi du temps'], ['evenements', '🎉', 'Événements'],
    mod('declarations') && ['messages', '✉️', 'Réclamations']].concat(fin));
  if (user.role === 'prof') return garder([['dashboard', '🏠', 'Tableau de bord'], d.appel && ['appel', '✅', "Faire l'appel"],
    d.publier.cours && ['cours', '📚', 'Cours du jour'], d.publier.travail && ['travail', '📝', 'Travail à la maison'],
    mod('declarations') && ['reclamations', '📒', 'Déclarations'], ['evenements', '🎉', 'Événements']].concat(fin));
  if (espaceActuel() === 'direction') return garder([['direction', '📊', 'Tableau de bord Direction'],
    mod('finance') && ['finance', '💰', 'Paiements'], mod('finance') && ['depenses', '🧾', 'Dépenses'],
    mod('bus') && ['bus', '🚌', 'Bus'], ['eleves', '🧒', 'Élèves'], ['classes', '🏫', 'Classes'],
    d.principal && ['parametres', '⚙️', 'Paramètres']].concat(fin));
  return garder([['dashboard', '🏠', 'Tableau de bord'],
    mod('presence') && ['appel', '✅', d.appel ? "Faire l'appel" : 'Présences'],
    mod('cours') && ['cours', '📚', 'Cours du jour'], mod('travail') && ['travail', '📝', 'Travail à la maison'],
    ['cantine', '🍽️', 'Cantine'], ['eleves', '🧒', 'Élèves'], ['parents', '👨‍👩‍👧', 'Comptes parents'], ['classes', '🏫', 'Classes'],
    avecProfs() && ['profs', '👩‍🏫', 'Profs'], ['emplois', '🗓️', 'Emplois du temps'], ['evenements', '🎉', 'Événements'],
    mod('declarations') && ['reclamations', '📩', 'Réclamations'], mod('bus') && ['bus', '🚌', 'Bus'],
    mod('finance') && ['finance', '💰', 'Paiements'], d.principal && ['parametres', '⚙️', 'Paramètres']].concat(fin));
}
function premierePage() { const m = menuCourant(); return m.length ? m[0][0] : 'profil'; }
function changerEspace() {
  espace = espaceActuel() === 'direction' ? 'administration' : 'direction';
  construireMenu();
  go(premierePage());
}
// Bouton « Changer d'espace » (admin principal en interface C)
function boutonEspace() {
  if (!user || user.role !== 'admin' || !estDirection()) return '';
  const vers = espaceActuel() === 'direction' ? 'Administration' : 'Direction';
  return `<button class="btn btn-espace" onclick="changerEspace()">⇄ ${esc(t('Espace ' + vers))}</button>`;
}

// Chaque arrivée sur une page : minuteries des pages précédentes arrêtées, données rechargées
let minuteriePage = null;
function entrerPage(page) {
  clearInterval(minuteriePage);
  minuteriePage = null;
  if (page === 'bus') { BUSG.donnees = null; BUSG.courses = null; }
  if (page === 'busParent') BP.donnees = null;
  if (page === 'chauffeur') CH.trajets = null;
  if (page === 'finance' || page === 'direction' || page === 'depenses') { FIN.donnees = null; FIN.apercu = null; FIN.depenses = null; }
  if (page === 'financeParent') FIN.parent = null;
}
const surPage = p => user && pageActuelle === p;
function reafficher(p) { if (surPage(p)) $('content').innerHTML = VUES[p](); }
const chargement = () => carte('', '<p class="muted">⏳ Chargement…</p>');
async function charger(promesse, cible, cle, page) {
  try { cible[cle] = await promesse; } catch (e) { cible[cle] = { erreur: e.message }; }
  reafficher(page);
}
const erreurCarte = d => carte('', `<p class="ko-texte">${esc(d.erreur)}</p>`);
function onglets(liste, actif, fn) {
  return `<div class="onglets" role="tablist">${liste.map(([k, txt]) => `<button role="tab" aria-selected="${actif === k}"
    class="${actif === k ? 'actif' : ''}" onclick="${fn}('${k}')">${txt}</button>`).join('')}</div>`;
}
function nouvelUuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  const o = new Uint8Array(16);
  (window.crypto || window.msCrypto).getRandomValues(o);
  o[6] = (o[6] & 15) | 64; o[8] = (o[8] & 63) | 128;
  const h = Array.prototype.map.call(o, b => (b + 256).toString(16).slice(1)).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ================= ARGENT (millimes entiers, jamais de virgule flottante) =================
function dt(m) {
  const n = Number(m) || 0, signe = n < 0 ? '-' : '', a = Math.abs(n);
  const d = String(Math.floor(a / 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${signe}${d},${String(a % 1000).padStart(3, '0')} DT`;
}
// Valeur d'un champ de saisie (« 150,500 ») ; le serveur convertit en millimes
const saisieDt = m => { const a = Math.abs(Number(m) || 0); return `${Math.floor(a / 1000)},${String(a % 1000).padStart(3, '0')}`; };
const NOMS_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const NOMS_MOIS_AR = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function nomMois(ym) {
  const [a, m] = String(ym).split('-');
  return `${(langue === 'ar' ? NOMS_MOIS_AR : NOMS_MOIS)[Number(m) - 1] || m} ${a}`;
}

// ================= CHOIX DES INTERFACES ET MODULES (inscription et Paramètres) =================
const CONFIG_INSCRIPTION = { interfaces: 'A', modules: ['cours', 'travail', 'presence', 'declarations'] };
function htmlChoixConfig(p, c) {
  return `<div class="choix-config" id="${p}-config">
    <p class="choix-titre">${t('Interfaces')}</p>
    <div class="choix-interfaces">${INTERFACES.map(([k, l]) => `<label class="choix-carte">
      <input type="radio" name="${p}-interfaces" value="${k}" ${c.interfaces === k ? 'checked' : ''} onchange="majChoixConfig('${p}')">
      <span><b>${k}.</b> ${esc(t(l))}</span></label>`).join('')}</div>
    <p class="choix-titre">${t('Modules')}</p>
    <div class="choix-modules">${MODULES.map(([k, l, ic]) => `<label class="choix-module" id="${p}-mod-${k}">
      <input type="checkbox" name="${p}-module" value="${k}" ${c.modules.indexOf(k) >= 0 ? 'checked' : ''}>
      <span>${ic} ${esc(t(l))}${k === 'finance' ? `<small class="choix-note">${t("Disponible avec l'espace Direction")}</small>` : ''}</span></label>`).join('')}</div>
  </div>`;
}
// Finance seulement avec Direction (interface C) : sinon décochée et grisée
function majChoixConfig(p) {
  const c = lireChoixConfig(p);
  const f = document.querySelector(`#${p}-mod-finance input`);
  if (!f) return;
  f.disabled = c.interfaces !== 'C';
  if (f.disabled) f.checked = false;
  $(`${p}-mod-finance`).classList.toggle('desactive', f.disabled);
}
function lireChoixConfig(p) {
  const i = document.querySelector(`input[name="${p}-interfaces"]:checked`);
  return { interfaces: i ? i.value : 'A',
    modules: Array.prototype.filter.call(document.querySelectorAll(`input[name="${p}-module"]`), x => x.checked && !x.disabled).map(x => x.value) };
}
function preparerInscription() {
  const z = $('ins-config');
  if (!z) return;
  z.innerHTML = htmlChoixConfig('ins', CONFIG_INSCRIPTION);
  majChoixConfig('ins');
}
document.addEventListener('DOMContentLoaded', preparerInscription);

// ================= PARAMÈTRES (admin principal) =================
VUES.parametres = function () {
  const d = droits();
  if (!d.principal) return carte('⚙️ ' + t('Paramètres'), vide(t("Seul l'administrateur principal peut modifier ces réglages.")));
  return carte('⚙️ ' + t('Paramètres'), `
    <p class="muted">${t("Ce qui n'est pas choisi n'apparaît nulle part : menu, accueil, notifications.")}</p>
    <form onsubmit="enregistrerParametres(event)">
      ${htmlChoixConfig('pa', d)}
      <p class="avertissement">⚠️ ${t('Désactiver masque les données sans les supprimer.')}
        ${t("Les comptes d'une interface ou d'un module retiré sont bloqués, pas supprimés.")}</p>
      <button class="btn btn-primary">💾 ${t('Enregistrer')}</button>
    </form>`) + (setTimeout(() => majChoixConfig('pa')), '');
};
async function enregistrerParametres(e) {
  e.preventDefault();
  const c = lireChoixConfig('pa'), avant = droits();
  const retires = avant.modules.filter(m => c.modules.indexOf(m) < 0)
    .map(m => t(MODULES.filter(x => x[0] === m)[0][1]));
  if (avant.interfaces !== c.interfaces && c.interfaces < avant.interfaces) retires.unshift(t('Interfaces') + ' ' + avant.interfaces + ' → ' + c.interfaces);
  if (retires.length && !confirm(`Vous retirez : ${retires.join(', ')}.\n\nLes données sont gardées mais masquées, et les comptes concernés seront bloqués. Continuer ?`)) return;
  try {
    const r = await api('/jardin/configuration', { method: 'PATCH', body: c });
    DB.droits = r.droits;
    if (espace === 'direction' && !estDirection()) espace = null;
    construireMenu();
    toast(`✔ ${t('Paramètres')} : ${t('Enregistrer')} ✓${r.bloques ? ` · ${r.bloques} compte(s) bloqué(s)` : ''}`);
    await recharger();
  } catch (err) { toast(err.message, 'err'); }
}

// ================= PROFS (interfaces B et C) =================
let profEdite = null, identifiantsProf = null;
const lesProfs = () => DB.users.filter(u => u.role === 'prof').sort(parNom);
const classesDe = id => (DB.profClasses || []).filter(x => x.userId === id).map(x => x.classe);
function champsProf(p) {
  const cls = p ? classesDe(p.id) : [];
  return `<div class="field"><label>${t('Nom')}</label><input id="pf-nom" required maxlength="120" value="${esc(p ? p.nom : '')}"></div>
    <div class="field"><label>${t('Téléphone')} <span class="muted small">(identifiant)</span></label>
      <input id="pf-tel" type="tel" maxlength="30" value="${esc(p ? p.telephone || '' : '')}" placeholder="Ex : 22 333 444"></div>
    <div class="field"><label>${t('Email')} <span class="muted small">(facultatif)</span></label>
      <input id="pf-email" type="email" maxlength="200" value="${esc(p ? p.email || '' : '')}"></div>
    <div class="field"><label>${t('Mot de passe')} <span class="muted small">(${p ? 'vide = inchangé' : 'vide = le numéro de téléphone'})</span></label>
      <input id="pf-mdp" maxlength="60" autocomplete="new-password"></div>
    <div class="field full"><label>${t('Ses classes')}</label><div class="cases">${CLASSES.map(c => `<label class="case">
      <input type="checkbox" name="pf-classe" value="${esc(c)}" ${cls.indexOf(c) >= 0 ? 'checked' : ''}> ${esc(c)}</label>`).join('') || vide('Aucune classe.')}</div></div>`;
}
VUES.profs = function () {
  const liste = lesProfs();
  return (identifiantsProf ? carte('🔑 ' + t('Identifiants à donner au prof'), `<div class="item creds">
      <p><b>${esc(identifiantsProf.nom)}</b></p><p>Identifiant : <b>${esc(identifiantsProf.identifiant)}</b></p>
      <p>Mot de passe : <b>${esc(identifiantsProf.password)}</b></p>
      <p class="small muted">Affiché une seule fois. Le prof se connecte avec son numéro (ou son email) dans ce jardin.</p>
      <button class="btn btn-light btn-sm" onclick="identifiantsProf=null;rafraichir()">OK</button></div>`) : '')
    + carte(profEdite ? '✏️ ' + t('Modifier') : '➕ ' + t('Ajouter un prof'), `<form class="grid-form" onsubmit="enregistrerProf(event)">
      ${champsProf(profEdite ? liste.filter(p => p.id === profEdite)[0] : null)}
      <div class="field full profil-boutons"><button class="btn btn-primary">💾 ${t('Enregistrer')}</button>
        ${profEdite ? `<button type="button" class="btn btn-light" onclick="profEdite=null;rafraichir()">${t('Annuler')}</button>` : ''}</div>
    </form>`)
    + carte(`👩‍🏫 ${t('Profs')} (${liste.length})`, liste.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Nom')}</th>
      <th>${t('Téléphone')} / ${t('Email')}</th><th>${t('Classes')}</th><th></th></tr></thead><tbody>${liste.map(p => `<tr>
      <td><b>${esc(p.nom)}</b></td><td>${lienTel(p.telephone)}${p.email ? `<br><span class="small">${esc(p.email)}</span>` : ''}</td>
      <td>${classesDe(p.id).map(c => `<span class="badge badge-blue">${esc(c)}</span>`).join(' ') || '<span class="muted">—</span>'}</td>
      <td class="actions-compte"><button class="btn btn-light btn-sm" onclick="profEdite='${p.id}';rafraichir()">${t('Modifier')}</button>
        <button class="btn btn-light btn-sm" onclick="supprimerProf('${p.id}')">${t('Supprimer')}</button></td></tr>`).join('')}</tbody></table></div>`
      : vide(t('Aucun prof.')));
};
async function enregistrerProf(e) {
  e.preventDefault();
  const body = { nom: val('pf-nom'), telephone: val('pf-tel'), email: val('pf-email'), password: val('pf-mdp'),
    classes: Array.prototype.filter.call(document.querySelectorAll('input[name="pf-classe"]'), x => x.checked).map(x => x.value) };
  try {
    if (profEdite) {
      await api('/profs/' + profEdite, { method: 'PATCH', body });
      profEdite = null;
      toast('✔ Prof modifié');
    } else {
      const r = await api('/profs', { method: 'POST', body });
      identifiantsProf = { nom: body.nom, identifiant: r.identifiant, password: r.password };
      toast('✔ Compte prof créé');
    }
    await recharger();
  } catch (err) { toast(err.message, 'err'); }
}
function supprimerProf(id) {
  if (!confirm('Supprimer ce compte prof ? Ses cours et déclarations restent.')) return;
  action(api('/profs/' + id, { method: 'DELETE' }), 'Compte supprimé');
}

// ================= ESPACE PROF : accueil =================
function accueilProf() {
  const j = aujourdhui(), d = droits();
  const absJour = DB.absences.filter(a => a.date === j);
  const coursJour = DB.publications.filter(p => p.date === j && p.type === 'cours');
  const prochains = evenementsAVenir().slice(0, 2);
  return bandeauAccueil(`${t('Bienvenue dans votre espace')} ${t('Profs')}.`)
    + carte('🏫 ' + t('Mes classes'), DB.classes.length ? `<div class="jour-classes">${DB.classes.map(c => {
      const nbCours = coursJour.filter(p => p.classe === c.nom).length;
      const nbAbs = new Set(absJour.filter(a => a.classe === c.nom).map(a => a.eleveId)).size;
      return `<div class="classe-puce" ${d.appel ? `role="button" tabindex="0" onclick="appel.classe='${esc(c.nom)}';appel.cle='';go('appel')"` : ''}>
        <div><strong>${esc(c.nom)}</strong><span class="small muted">${c.eleves} ${t('élève(s)')}
          ${mod('presence') ? ` · ${nbAbs} absent(s)` : ''}${mod('cours') ? ` · ${nbCours} cours` : ''}</span></div>
        ${mod('cours') ? `<span class="badge ${nbCours ? 'badge-ok' : 'badge-wait'}">${nbCours ? '📚 ✔' : '📚 à envoyer'}</span>` : ''}</div>`;
    }).join('')}</div>` : vide(t("Aucune classe ne vous est encore affectée : demandez à l'administration.")))
    + (prochains.length ? carte('🎉 ' + t('Prochains événements'), `<div class="events-grid">${prochains.map(ev => carteEvenement(ev, false)).join('')}</div>`) : '')
    + carte('🔔 ' + t('Notifications'), listeNotifs(DB.notifications.slice(0, 5)));
}

// ================= ESPACE DIRECTION : tableau de bord =================
const FIN = { donnees: null, onglet: 'impayes', apercu: null, depenses: null, parent: null, encaisser: {},
  annee: Number(aujourdhui().slice(0, 4)), mois: '', filtre: '' };
function choixPeriode(fn) {
  const an = Number(aujourdhui().slice(0, 4)), annees = [];
  for (let a = an; a >= an - 5; a--) annees.push(a);
  return `<div class="filtres">
    <select onchange="FIN.annee=Number(this.value);${fn}">${options(annees.map(a => [a, a]), FIN.annee)}</select>
    <select onchange="FIN.mois=this.value;${fn}">${options([['', t("Toute l'année")]].concat(NOMS_MOIS.map((m, i) => [String(i + 1), langue === 'ar' ? NOMS_MOIS_AR[i] : m])), FIN.mois)}</select>
  </div>`;
}
const requetePeriode = () => `annee=${FIN.annee}${FIN.mois ? `&mois=${FIN.mois}` : ''}`;
VUES.direction = function () {
  const j = aujourdhui();
  const stats = [['🧒', t('Élèves'), DB.eleves.length], ['🏫', t('Classes'), DB.classes.length],
    avecProfs() && ['👩‍🏫', t('Profs'), lesProfs().length],
    mod('presence') && ['📋', t("Absents aujourd'hui"), new Set(DB.absences.filter(a => a.date === j).map(a => a.eleveId)).size]].filter(Boolean);
  let finance = '';
  if (mod('finance')) {
    if (!FIN.apercu) { charger(api('/finance/apercu?' + requetePeriode()), FIN, 'apercu', 'direction'); finance = chargement(); }
    else if (FIN.apercu.erreur) finance = erreurCarte(FIN.apercu);
    else finance = carteApercu(FIN.apercu);
  }
  return bandeauAccueil(`${t('Bienvenue dans votre espace')} ${t('Direction')}.`)
    + `<div class="stats">${stats.map(([ic, l, v]) => `<div class="stat"><span class="stat-ico" aria-hidden="true">${ic}</span>
      <span class="stat-val">${esc(v)}</span><span class="stat-lbl">${l}</span></div>`).join('')}</div>`
    + finance;
};
function rechargerApercu() { FIN.apercu = null; rafraichir(); }
function carteApercu(a) {
  const C = (window.CATEGORIES_FINANCE || {});
  return carte('💰 ' + t('Finance'), `${choixPeriode('rechargerApercu()')}
    <div class="stats finance-stats">
      <div class="stat"><span class="stat-ico">⬆️</span><span class="stat-val">${dt(a.revenus)}</span><span class="stat-lbl">${t('Revenus')}</span></div>
      <div class="stat"><span class="stat-ico">⬇️</span><span class="stat-val">${dt(a.depenses)}</span><span class="stat-lbl">${t('Dépenses')}</span></div>
      <div class="stat"><span class="stat-ico">⚖️</span><span class="stat-val ${a.resultat < 0 ? 'ko-texte' : ''}">${dt(a.resultat)}</span><span class="stat-lbl">${t('Résultat')}</span></div>
      <div class="stat"><span class="stat-ico">⏳</span><span class="stat-val ${a.impayes ? 'ko-texte' : ''}">${dt(a.impayes)}</span><span class="stat-lbl">${t('Impayés')}</span></div>
    </div>
    ${a.parCategorie.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Catégorie')}</th><th class="num">${t('Montant')}</th></tr></thead><tbody>
      ${a.parCategorie.map(c => `<tr><td>${esc(C[c.categorie] || c.categorie)}</td><td class="num">${dt(c.total)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="profil-boutons" style="margin-top:14px">
      <button class="btn btn-primary" onclick="ouvrirBilan('pdf')">📄 ${t('Bilan PDF')}</button>
      <button class="btn btn-light" onclick="ouvrirBilan('xlsx')">📊 ${t('Bilan Excel')}</button>
    </div>`) + carteReglagesFinance();
}
window.CATEGORIES_FINANCE = { salaire_prof: 'Salaire prof', salaire_chauffeur: 'Salaire chauffeur', loyer: 'Loyer', electricite: 'Électricité',
  eau: 'Eau', carburant: 'Carburant', autre: 'Autre' };
// Bilan : lien avec un jeton court (comme les PDF de classe)
async function ouvrirBilan(format) {
  const natif = window.Capacitor && window.Capacitor.isNativePlatform();
  const onglet = natif ? null : window.open('', '_blank');
  if (onglet) onglet.document.write('<p style="font-family:sans-serif;padding:20px">⏳ Préparation du bilan…</p>');
  try {
    const { jeton } = await api('/pdf/jeton', { method: 'POST' });
    const url = `${window.API_URL}/api/finance/bilan.${format}?${requetePeriode()}&t=${encodeURIComponent(jeton)}`;
    if (onglet) onglet.location.href = url; else window.location.href = url;
  } catch (e) {
    if (onglet) onglet.close();
    toast(e.message, 'err');
  }
}
function carteReglagesFinance() {
  if (!FIN.donnees) { charger(api('/finance/donnees'), FIN, 'donnees', pageActuelle); return ''; }
  if (FIN.donnees.erreur) return '';
  const p = FIN.donnees.parametres;
  return carte('⚙️ ' + t('Tarifs'), `<form class="grid-form" onsubmit="enregistrerReglagesFinance(event)">
    ${mod('bus') ? `<div class="field"><label>${t('Supplément bus')} <span class="muted small">(DT / mois)</span></label>
      <input id="fr-bus" inputmode="decimal" value="${saisieDt(p.supplementBus)}"></div>` : ''}
    <div class="field"><label>Premier mois de l'année scolaire</label><select id="fr-debut">${options(NOMS_MOIS.map((m, i) => [i + 1, m]), p.moisDebut)}</select></div>
    <div class="field"><label>Dernier mois facturé</label><select id="fr-fin">${options(NOMS_MOIS.map((m, i) => [i + 1, m]), p.moisFin)}</select></div>
    <div class="field full"><button class="btn btn-primary">💾 ${t('Enregistrer')}</button></div></form>`);
}
async function enregistrerReglagesFinance(e) {
  e.preventDefault();
  try {
    await api('/finance/parametres', { method: 'PUT', body: { supplementBus: $('fr-bus') ? val('fr-bus') : 0,
      moisDebut: Number(val('fr-debut')), moisFin: Number(val('fr-fin')) } });
    toast('✔ Réglages enregistrés');
    FIN.donnees = null; FIN.apercu = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}

// ================= FINANCE : caisse (administration et direction) =================
const MODES_PAIEMENT = [['especes', 'Espèces'], ['cheque', 'Chèque'], ['virement', 'Virement'], ['autre', 'Autre']];
const nomMode = m => (MODES_PAIEMENT.filter(x => x[0] === m)[0] || [m, m])[1];
function changerOngletFinance(k) { FIN.onglet = k; rafraichir(); }
VUES.finance = function () {
  if (!FIN.donnees) { charger(api('/finance/donnees'), FIN, 'donnees', 'finance'); return chargement(); }
  if (FIN.donnees.erreur) return erreurCarte(FIN.donnees);
  const d = FIN.donnees;
  const impayes = d.situation.filter(s => s.totalReste > 0);
  const barre = onglets([['impayes', `⏳ ${t('Impayés')} ${impayes.length ? `<span class="badge badge-wait">${impayes.length}</span>` : ''}`],
    ['encaisser', '💵 ' + t('Encaisser')], ['tarifs', '🏷️ ' + t('Tarifs')], ['historique', '🧾 ' + t('Paiements')]], FIN.onglet, 'changerOngletFinance');
  return barre + ({ impayes: ongletImpayes, encaisser: ongletEncaisser, tarifs: ongletTarifs, historique: ongletPaiements }[FIN.onglet] || ongletImpayes)(d);
};
function ongletImpayes(d) {
  const liste = d.situation.filter(s => s.totalReste > 0).sort((a, b) => b.totalReste - a.totalReste);
  const sansTarif = DB.eleves.filter(e => !d.tarifs.some(x => x.eleveId === e.id)).length;
  const total = liste.reduce((s, x) => s + x.totalReste, 0);
  return (sansTarif ? `<p class="avertissement">⚠️ ${sansTarif} enfant(s) sans tarif mensuel : ajoutez-le dans « ${t('Tarifs')} ».</p>` : '')
    + carte(`⏳ ${t('Impayés')} · ${dt(total)}`, liste.length ? liste.map(s => `<div class="item">
      <div class="item-head"><strong>${esc(s.nom)} <span class="muted small">${esc(s.classe)}</span></strong>
        <span class="badge badge-rouge">${dt(s.totalReste)}</span></div>
      <div class="mois-impayes">${s.mois.filter(l => l.reste > 0).map(l => `<button class="puce-mois" onclick="preparerEncaissement('${s.eleveId}','${l.mois}')">
        ${esc(nomMois(l.mois))} · ${dt(l.reste)}${l.paye ? ` <span class="small">(${t('Payé')} ${dt(l.paye)})</span>` : ''}</button>`).join('')}</div>
    </div>`).join('') : vide(t('Tout est payé.')));
}
function preparerEncaissement(eleveId, mois) { FIN.encaisser = { eleveId, mois }; FIN.onglet = 'encaisser'; rafraichir(); }
function resteChoisi() {
  const s = FIN.donnees.situation.filter(x => x.eleveId === FIN.encaisser.eleveId)[0];
  const l = s && s.mois.filter(x => x.mois === FIN.encaisser.mois)[0];
  return l ? l.reste : null;
}
function ongletEncaisser(d) {
  const eleves = d.situation.slice().sort(parNom);
  if (!eleves.length) return carte('💵 ' + t('Encaisser'), vide(`Définissez d'abord les tarifs des enfants (onglet « ${t('Tarifs')} »).`));
  if (!eleves.some(s => s.eleveId === FIN.encaisser.eleveId)) FIN.encaisser = { eleveId: eleves[0].eleveId };
  const s = eleves.filter(x => x.eleveId === FIN.encaisser.eleveId)[0];
  const mois = s.mois.filter(l => l.reste > 0);
  if (!mois.some(l => l.mois === FIN.encaisser.mois)) FIN.encaisser.mois = mois.length ? mois[0].mois : '';
  const reste = resteChoisi();
  return carte('💵 ' + t('Encaisser'), `<form class="grid-form" onsubmit="encaisser(event)">
    <div class="field"><label>${t('Enfants')}</label><select id="fe-eleve" onchange="FIN.encaisser={eleveId:this.value};rafraichir()">
      ${options(eleves.map(x => [x.eleveId, `${x.nom} (${x.classe})`]), s.eleveId)}</select></div>
    <div class="field"><label>${t('Mois')}</label>${mois.length ? `<select id="fe-mois" onchange="FIN.encaisser.mois=this.value;rafraichir()">
      ${options(mois.map(l => [l.mois, `${nomMois(l.mois)} · ${t('Reste à payer')} ${dt(l.reste)}`]), FIN.encaisser.mois)}</select>`
      : `<p class="ok-texte">✔ ${t('Tout est payé.')}</p>`}</div>
    ${mois.length ? `<div class="field"><label>${t('Montant')} <span class="muted small">(DT, partiel accepté)</span></label>
      <input id="fe-montant" required inputmode="decimal" value="${reste ? saisieDt(reste) : ''}"></div>
    <div class="field"><label>${t('Payé par')}</label><input id="fe-paye" required maxlength="120" placeholder="Ex : le père, la mère…"></div>
    <div class="field"><label>${t('Mode')}</label><select id="fe-mode">${options(MODES_PAIEMENT)}</select></div>
    <div class="field"><label>${t('Date')}</label><input id="fe-date" type="date" required max="${aujourdhui()}" value="${aujourdhui()}"></div>
    <div class="field full"><label>Note <span class="muted small">(facultatif)</span></label><input id="fe-note" maxlength="300"></div>
    <div class="field full"><p class="small muted">${t('Encaissé par')} : <b>${esc(user.nom)}</b></p>
      <button class="btn btn-primary">💵 ${t('Encaisser')}</button></div>` : ''}
  </form>`);
}
async function encaisser(e) {
  e.preventDefault();
  try {
    const r = await api('/finance/paiements', { method: 'POST', body: { eleveId: FIN.encaisser.eleveId, mois: FIN.encaisser.mois,
      montant: val('fe-montant'), payePar: val('fe-paye'), mode: val('fe-mode'), date: val('fe-date'), note: val('fe-note') } });
    toast(r.reste ? `✔ Paiement enregistré · ${t('Reste à payer')} : ${dt(r.reste)}` : '✔ Paiement enregistré · mois soldé');
    FIN.donnees = null; FIN.apercu = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
function ongletTarifs(d) {
  const tarif = id => d.tarifs.filter(x => x.eleveId === id)[0];
  const eleves = DB.eleves.filter(e => !FIN.filtre || e.classe === FIN.filtre).slice().sort(parNom);
  return carte('🏷️ ' + t('Tarifs'), `<p class="muted">${t('Tarif mensuel')} − ${t('Remise')}${mod('bus') && d.parametres.supplementBus
      ? ` + ${t('Supplément bus')} (${dt(d.parametres.supplementBus)}, enfants inscrits au bus)` : ''} = ${t('Dû')} / mois.</p>
    <div class="filtres"><select onchange="FIN.filtre=this.value;rafraichir()"><option value="">${t('Classes')}</option>${optionsClasses(FIN.filtre)}</select></div>
    ${eleves.length ? `<div class="table-wrap"><table class="table-tarifs"><thead><tr><th>${t('Enfants')}</th><th>${t('Tarif mensuel')}</th>
      <th>${t('Remise')}</th><th>Depuis</th><th></th></tr></thead><tbody>${eleves.map(e => {
      const x = tarif(e.id);
      return `<tr><td><b>${esc(e.nom)}</b><br><span class="small muted">${esc(e.classe)}</span></td>
        <td><input id="ft-m-${e.id}" inputmode="decimal" size="8" value="${x ? saisieDt(x.mensuel) : ''}" placeholder="0,000"></td>
        <td><input id="ft-r-${e.id}" inputmode="decimal" size="8" value="${x && x.remise ? saisieDt(x.remise) : ''}" placeholder="0,000"></td>
        <td><input id="ft-d-${e.id}" type="month" value="${x ? x.depuis : aujourdhui().slice(0, 7)}"></td>
        <td><button class="btn btn-light btn-sm" onclick="enregistrerTarif('${e.id}')">💾</button></td></tr>`;
    }).join('')}</tbody></table></div>` : vide('Aucun élève.')}`);
}
async function enregistrerTarif(id) {
  try {
    await api('/finance/tarifs/' + id, { method: 'PUT', body: { mensuel: val('ft-m-' + id), remise: val('ft-r-' + id), depuis: val('ft-d-' + id) } });
    toast('✔ Tarif enregistré');
    FIN.donnees = null; FIN.apercu = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
function lignePaiement(p, annulable) {
  return `<div class="item ${p.annule ? 'annule' : ''}">
    <div class="item-head"><strong>${esc(p.eleveNom)} · ${esc(nomMois(p.mois))}</strong>
      <span class="badge ${p.annule ? 'badge-wait' : 'badge-ok'}">${p.annule ? t('Annulé') : dt(p.montant)}</span></div>
    <p class="small muted">${p.annule ? `<s>${dt(p.montant)}</s> · ` : ''}${esc(dateCourte(p.date))} · ${esc(nomMode(p.mode))}
      · ${t('Payé par')} : <b>${esc(p.payePar)}</b>${p.encaissePar ? ` · ${t('Encaissé par')} : <b>${esc(p.encaissePar)}</b>` : ''}</p>
    ${p.note ? `<p class="small">${esc(p.note)}</p>` : ''}
    ${p.annule ? `<p class="small ko-texte">${t('Annulé')} par ${esc(p.annulePar)} le ${esc(p.annuleLe)} — ${t('Motif')} : ${esc(p.motifAnnulation)}</p>` : ''}
    ${annulable && !p.annule ? `<button class="btn btn-light btn-sm" onclick="annulerPaiement('${p.id}')">${t('Annuler')}</button>` : ''}
  </div>`;
}
function ongletPaiements(d) {
  return carte(`🧾 ${t('Paiements')} (${d.paiements.length})`, d.paiements.length
    ? d.paiements.map(p => lignePaiement(p, true)).join('') : vide(t('Aucun paiement.')));
}
async function annulerPaiement(id) {
  const motif = prompt("Motif de l'annulation (obligatoire) : le paiement reste visible, mais hors des totaux.");
  if (!motif || !motif.trim()) return;
  try {
    await api(`/finance/paiements/${id}/annuler`, { method: 'POST', body: { motif } });
    toast('Paiement annulé');
    FIN.donnees = null; FIN.apercu = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}

// ================= FINANCE : dépenses (Direction) =================
let depense = { categorie: 'loyer' };
VUES.depenses = function () {
  if (!FIN.depenses) { charger(api('/finance/depenses?' + requetePeriode()), FIN, 'depenses', 'depenses'); return chargement(); }
  if (FIN.depenses.erreur) return erreurCarte(FIN.depenses);
  if (!FIN.donnees) { charger(api('/finance/donnees'), FIN, 'donnees', 'depenses'); return chargement(); }
  const C = window.CATEGORIES_FINANCE, liste = FIN.depenses.depenses;
  const salaire = depense.categorie === 'salaire_prof' || depense.categorie === 'salaire_chauffeur';
  const personnel = (FIN.donnees.personnel || []).filter(u => u.role === (depense.categorie === 'salaire_prof' ? 'prof' : 'chauffeur'));
  const total = liste.filter(x => !x.annule).reduce((s, x) => s + x.montant, 0);
  return carte('🧾 ' + t('Dépenses'), `<form class="grid-form" onsubmit="enregistrerDepense(event)">
      <div class="field"><label>${t('Catégorie')}</label><select id="fd-cat" onchange="depense.categorie=this.value;rafraichir()">
        ${options(Object.keys(C).map(k => [k, C[k]]), depense.categorie)}</select></div>
      ${salaire ? `<div class="field"><label>${t('Bénéficiaire')}</label>${personnel.length
        ? `<select id="fd-user">${options(personnel.map(u => [u.id, u.nom]))}</select>` : '<p class="muted small">Aucun compte de ce type.</p>'}</div>`
        : `<div class="field"><label>${t('Bénéficiaire')} <span class="muted small">(facultatif)</span></label><input id="fd-benef" maxlength="120"></div>`}
      <div class="field"><label>${t('Mois')}</label><input id="fd-mois" type="month" required value="${aujourdhui().slice(0, 7)}"></div>
      <div class="field"><label>${t('Montant')} <span class="muted small">(DT)</span></label><input id="fd-montant" required inputmode="decimal" placeholder="0,000"></div>
      <div class="field"><label>${t('Date')}</label><input id="fd-date" type="date" required max="${aujourdhui()}" value="${aujourdhui()}"></div>
      <div class="field"><label>${t('Mode')}</label><select id="fd-mode">${options(MODES_PAIEMENT)}</select></div>
      <div class="field full"><label>${t('Description')}</label><input id="fd-desc" maxlength="300"></div>
      <div class="field full"><button class="btn btn-primary">💾 ${t('Enregistrer')}</button></div></form>`)
    + carte(`${t('Dépenses')} · ${dt(total)}`, choixPeriode('FIN.depenses=null;rafraichir()') + (liste.length ? liste.map(x => `<div class="item ${x.annule ? 'annule' : ''}">
      <div class="item-head"><strong>${esc(C[x.categorie] || x.categorie)}${x.beneficiaire ? ` · ${esc(x.beneficiaire)}` : ''}</strong>
        <span class="badge ${x.annule ? 'badge-wait' : 'badge-blue'}">${x.annule ? t('Annulé') : dt(x.montant)}</span></div>
      <p class="small muted">${x.annule ? `<s>${dt(x.montant)}</s> · ` : ''}${esc(nomMois(x.mois))} · ${esc(dateCourte(x.date))} · ${esc(nomMode(x.mode))}
        · saisi par <b>${esc(x.saisiPar)}</b> le ${esc(x.saisiLe)}</p>
      ${x.description ? `<p class="small">${esc(x.description)}</p>` : ''}
      ${x.annule ? `<p class="small ko-texte">${t('Annulé')} par ${esc(x.annulePar)} le ${esc(x.annuleLe)} — ${t('Motif')} : ${esc(x.motifAnnulation)}</p>`
        : `<button class="btn btn-light btn-sm" onclick="annulerDepense('${x.id}')">${t('Annuler')}</button>`}</div>`).join('') : vide('Aucune dépense.')));
};
async function enregistrerDepense(e) {
  e.preventDefault();
  try {
    await api('/finance/depenses', { method: 'POST', body: { categorie: depense.categorie, userId: $('fd-user') ? val('fd-user') : null,
      beneficiaire: $('fd-benef') ? val('fd-benef') : null, mois: val('fd-mois'), montant: val('fd-montant'), date: val('fd-date'),
      mode: val('fd-mode'), description: val('fd-desc') } });
    toast('✔ Dépense enregistrée');
    FIN.depenses = null; FIN.apercu = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
async function annulerDepense(id) {
  const motif = prompt("Motif de l'annulation (obligatoire) : la dépense reste visible, mais hors des totaux.");
  if (!motif || !motif.trim()) return;
  try {
    await api(`/finance/depenses/${id}/annuler`, { method: 'POST', body: { motif } });
    toast('Dépense annulée');
    FIN.depenses = null; FIN.apercu = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}

// ================= FINANCE : parent =================
VUES.financeParent = function () {
  if (!FIN.parent) { charger(api('/finance/mes-paiements'), FIN, 'parent', 'financeParent'); return chargement(); }
  if (FIN.parent.erreur) return erreurCarte(FIN.parent);
  const d = FIN.parent;
  return d.situation.map(s => carte(`💰 ${esc(s.nom)} <span class="muted small">${esc(s.classe)}</span>`, `
      <p>${t('Dû')} / ${t('Mois').toLowerCase()} : <b>${dt(s.du)}</b>${s.remise ? ` <span class="small muted">(${t('Remise')} ${dt(s.remise)})</span>` : ''}
        ${s.supplementBus ? ` <span class="small muted">(${t('Supplément bus')} ${dt(s.supplementBus)})</span>` : ''}</p>
      ${s.totalReste ? `<p class="ko-texte"><b>${t('Reste à payer')} : ${dt(s.totalReste)}</b></p>
        <div class="mois-impayes">${s.mois.filter(l => l.reste > 0).map(l => `<span class="puce-mois">${esc(nomMois(l.mois))} · ${dt(l.reste)}</span>`).join('')}</div>`
        : `<p class="ok-texte">✔ ${t('Tout est payé.')}</p>`}`)).join('')
    + carte(`🧾 ${t('Mes paiements')} (${d.paiements.length})`, d.paiements.length ? d.paiements.map(p => lignePaiement(p, false)).join('') : vide(t('Aucun paiement.')));
};

// ================= CARTES (Leaflet + OpenStreetMap) =================
const CENTRE_DEFAUT = [33.8815, 10.0982];   // Gabès
const cartes = {};
function creerCarte(id, centre, zoom) {
  const el = $(id);
  if (!el || !window.L) return null;
  if (cartes[id]) { try { cartes[id].remove(); } catch (e) { /* conteneur déjà retiré */ } }
  const c = L.map(el, { zoomControl: true, attributionControl: true }).setView(centre || CENTRE_DEFAUT, zoom || 13);
  L.tileLayer(window.CARTE_TUILES || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, attribution: window.CARTE_ATTRIBUTION || '© OpenStreetMap' }).addTo(c);
  cartes[id] = c;
  return c;
}
const icone = (txt, classe) => window.L && L.divIcon({ className: 'pin ' + (classe || ''), html: `<span>${txt}</span>`, iconSize: [34, 34], iconAnchor: [17, 17] });
function cadrer(c, points) {
  const p = points.filter(x => x && Number.isFinite(Number(x[0])));
  if (!c || !p.length) return;
  if (p.length === 1) c.setView(p[0], 15); else c.fitBounds(p, { padding: [30, 30], maxZoom: 16 });
}

// ================= BUS : administration =================
const BUSG = { donnees: null, onglet: 'suivi', courses: null, detail: null, trajet: null, affect: null, busEdite: null, chauffeurEdite: null };
const SENS = { matin: '🌅 ' + 'Matin', soir: '🌇 ' + 'Soir' };
const nomSens = s => (s === 'matin' ? '🌅 ' : '🌇 ') + t(s === 'matin' ? 'Matin' : 'Soir');
const STATUTS = { monte: ['🟢', 'Monté'], descendu: ['🏁', 'Descendu'], absent: ['⚪', 'Absent'] };
const badgeStatutBus = s => s ? `<span class="badge statut-${s}">${STATUTS[s][0]} ${t(STATUTS[s][1])}</span>` : `<span class="badge badge-wait">${t('Sans statut')}</span>`;
function changerOngletBus(k) { BUSG.onglet = k; BUSG.detail = null; BUSG.trajet = null; BUSG.affect = null; rafraichir(); }
VUES.bus = function () {
  if (!BUSG.donnees) { charger(api('/bus/gestion'), BUSG, 'donnees', 'bus'); return chargement(); }
  if (BUSG.donnees.erreur) return erreurCarte(BUSG.donnees);
  const gestion = espaceActuel() === 'administration';
  const liste = [['suivi', '📡 ' + t('Suivi en direct')]].concat(gestion
    ? [['trajets', '🗺️ ' + t('Trajets')], ['vehicules', '🚌 ' + t('Véhicules')], ['chauffeurs', '🧑‍✈️ ' + t('Chauffeurs')]] : []);
  if (!gestion) BUSG.onglet = 'suivi';
  const vue = { suivi: ongletSuivi, trajets: ongletTrajets, vehicules: ongletVehicules, chauffeurs: ongletChauffeurs }[BUSG.onglet] || ongletSuivi;
  return onglets(liste, BUSG.onglet, 'changerOngletBus') + vue(BUSG.donnees);
};

// ----- Véhicules -----
function ongletVehicules(d) {
  const b = BUSG.busEdite ? d.vehicules.filter(x => x.id === BUSG.busEdite)[0] : null;
  return carte(b ? '✏️ ' + t('Modifier') : '➕ ' + t('Bus'), `<form class="grid-form" onsubmit="enregistrerBus(event)">
      <div class="field"><label>${t('Numéro')}</label><input id="bv-num" required maxlength="20" value="${esc(b ? b.numero : '')}" placeholder="Ex : 1"></div>
      <div class="field"><label>${t('Matricule')}</label><input id="bv-mat" required maxlength="30" value="${esc(b ? b.matricule : '')}" placeholder="Ex : 123 TU 4567"></div>
      <div class="field"><label>${t('Chauffeur')}</label><select id="bv-ch"><option value="">—</option>${options(d.chauffeurs.map(c => [c.id, c.nom]), b ? b.chauffeurId : '')}</select></div>
      <div class="field"><label>${t('Téléphone')}</label><input id="bv-tel" type="tel" maxlength="30" value="${esc(b ? b.telephone || '' : '')}"></div>
      <div class="field"><label>${t('Capacité')} <span class="muted small">(${t('places')})</span></label>
        <input id="bv-cap" type="number" min="1" max="100" required value="${b ? b.capacite : 20}"></div>
      <div class="field full profil-boutons"><button class="btn btn-primary">💾 ${t('Enregistrer')}</button>
        ${b ? `<button type="button" class="btn btn-light" onclick="BUSG.busEdite=null;rafraichir()">${t('Annuler')}</button>` : ''}</div></form>`)
    + carte(`🚌 ${t('Véhicules')} (${d.vehicules.length})`, d.vehicules.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Numéro')}</th>
      <th>${t('Matricule')}</th><th>${t('Chauffeur')}</th><th>${t('Capacité')}</th><th></th></tr></thead><tbody>${d.vehicules.map(x => `<tr>
      <td><b>${esc(x.numero)}</b></td><td>${esc(x.matricule)}</td><td>${esc(x.chauffeurNom || '—')}<br>${lienTel(x.telephone)}</td>
      <td>${x.capacite}</td><td class="actions-compte"><button class="btn btn-light btn-sm" onclick="BUSG.busEdite='${x.id}';rafraichir()">${t('Modifier')}</button>
      <button class="btn btn-light btn-sm" onclick="retirerBus('${x.id}')">${t('Supprimer')}</button></td></tr>`).join('')}</tbody></table></div>` : vide('Aucun bus.'));
}
async function enregistrerBus(e) {
  e.preventDefault();
  const body = { numero: val('bv-num'), matricule: val('bv-mat'), chauffeurId: val('bv-ch') || null, telephone: val('bv-tel'), capacite: val('bv-cap') };
  try {
    await api('/bus/vehicules' + (BUSG.busEdite ? '/' + BUSG.busEdite : ''), { method: BUSG.busEdite ? 'PATCH' : 'POST', body });
    toast('✔ Bus enregistré');
    BUSG.busEdite = null; BUSG.donnees = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
async function retirerBus(id) {
  if (!confirm("Retirer ce bus ? Ses trajets sont désactivés (l'historique reste).")) return;
  try { await api('/bus/vehicules/' + id, { method: 'DELETE' }); toast('Bus retiré'); BUSG.donnees = null; rafraichir(); }
  catch (err) { toast(err.message, 'err'); }
}

// ----- Chauffeurs -----
let identifiantsChauffeur = null;
function ongletChauffeurs(d) {
  const c = BUSG.chauffeurEdite ? d.chauffeurs.filter(x => x.id === BUSG.chauffeurEdite)[0] : null;
  return (identifiantsChauffeur ? carte('🔑 Identifiants du chauffeur', `<div class="item creds"><p><b>${esc(identifiantsChauffeur.nom)}</b></p>
      <p>${t('Téléphone')} : <b>${esc(identifiantsChauffeur.telephone)}</b> · ${t('Mot de passe')} : <b>${esc(identifiantsChauffeur.password)}</b></p>
      <p class="small muted">Affiché une seule fois. Le chauffeur se connecte avec son numéro, puis voit seulement ses trajets.</p>
      <button class="btn btn-light btn-sm" onclick="identifiantsChauffeur=null;rafraichir()">OK</button></div>`) : '')
    + carte(c ? '✏️ ' + t('Modifier') : '➕ ' + t('Chauffeur'), `<form class="grid-form" onsubmit="enregistrerChauffeur(event)">
      <div class="field"><label>${t('Nom')}</label><input id="bc-nom" required maxlength="120" value="${esc(c ? c.nom : '')}"></div>
      <div class="field"><label>${t('Téléphone')} <span class="muted small">(identifiant)</span></label><input id="bc-tel" type="tel" required maxlength="30" value="${esc(c ? c.telephone : '')}"></div>
      <div class="field"><label>${t('Mot de passe')} <span class="muted small">(${c ? 'vide = inchangé' : 'vide = le numéro'})</span></label><input id="bc-mdp" maxlength="60"></div>
      <div class="field full profil-boutons"><button class="btn btn-primary">💾 ${t('Enregistrer')}</button>
        ${c ? `<button type="button" class="btn btn-light" onclick="BUSG.chauffeurEdite=null;rafraichir()">${t('Annuler')}</button>` : ''}</div></form>`)
    + carte(`🧑‍✈️ ${t('Chauffeurs')} (${d.chauffeurs.length})`, d.chauffeurs.length ? d.chauffeurs.map(x => `<div class="item"><div class="item-head">
      <strong>${esc(x.nom)}</strong>${lienTel(x.telephone)}</div>
      <p class="small muted">${d.vehicules.filter(b => b.chauffeurId === x.id).map(b => `🚌 ${esc(b.numero)}`).join(' ') || 'Aucun bus affecté'}</p>
      <button class="btn btn-light btn-sm" onclick="BUSG.chauffeurEdite='${x.id}';rafraichir()">${t('Modifier')}</button>
      <button class="btn btn-light btn-sm" onclick="supprimerChauffeur('${x.id}')">${t('Supprimer')}</button></div>`).join('') : vide('Aucun chauffeur.'));
}
async function enregistrerChauffeur(e) {
  e.preventDefault();
  const body = { nom: val('bc-nom'), telephone: val('bc-tel'), password: val('bc-mdp') };
  try {
    const r = await api('/bus/chauffeurs' + (BUSG.chauffeurEdite ? '/' + BUSG.chauffeurEdite : ''), { method: BUSG.chauffeurEdite ? 'PATCH' : 'POST', body });
    if (!BUSG.chauffeurEdite) identifiantsChauffeur = { nom: body.nom, telephone: r.telephone, password: r.password };
    toast('✔ Chauffeur enregistré');
    BUSG.chauffeurEdite = null; BUSG.donnees = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
async function supprimerChauffeur(id) {
  if (!confirm('Supprimer ce compte chauffeur ? Son nom reste dans l\'historique des trajets.')) return;
  try { await api('/bus/chauffeurs/' + id, { method: 'DELETE' }); toast('Compte supprimé'); BUSG.donnees = null; rafraichir(); }
  catch (err) { toast(err.message, 'err'); }
}

// ----- Trajets : arrêts posés sur la carte, heures prévues ; affectation des enfants -----
function ongletTrajets(d) {
  if (BUSG.trajet) return editeurTrajet(d);
  if (BUSG.affect) return editeurAffectations(d);
  if (!d.vehicules.length) return carte('🗺️ ' + t('Trajets'), vide(`Ajoutez d'abord un bus (onglet « ${t('Véhicules')} »).`));
  return carte('🗺️ ' + t('Trajets'), `<button class="btn btn-primary" onclick="nouveauTrajet()">➕ ${t('Nouveau trajet')}</button>
    ${d.trajets.length ? d.trajets.map(tr => {
      const bus = d.vehicules.filter(b => b.id === tr.busId)[0] || {};
      const arrets = d.arrets.filter(a => a.trajetId === tr.id), n = d.affectations.filter(a => a.trajetId === tr.id).length;
      return `<div class="item"><div class="item-head"><strong>${nomSens(tr.sens)} · ${esc(tr.nom)}</strong>
        <span class="badge ${n > bus.capacite ? 'badge-rouge' : 'badge-blue'}">${n}/${bus.capacite || '?'} ${t('places')}</span></div>
        <p class="small muted">🚌 ${esc(bus.numero || '')} · ${arrets.length} ${t('Arrêts').toLowerCase()} ·
          ${tr.sens === 'matin' ? t('Arrivée au jardin') : t('Départ du jardin')} ${esc(tr.heureJardin)}</p>
        <button class="btn btn-light btn-sm" onclick="modifierTrajet('${tr.id}')">✏️ ${t('Modifier')}</button>
        <button class="btn btn-light btn-sm" onclick="affecterEnfants('${tr.id}')">🧒 ${t('Affecter les enfants')}</button>
        <button class="btn btn-light btn-sm" onclick="supprimerTrajet('${tr.id}')">${t('Supprimer')}</button></div>`;
    }).join('') : vide('Aucun trajet.')}`);
}
function nouveauTrajet() {
  const d = BUSG.donnees, autre = d.trajets[0];
  BUSG.trajet = { id: null, busId: d.vehicules[0].id, sens: 'matin', nom: '', heureJardin: '08:00',
    jardin: autre ? { lat: autre.jardinLat, lng: autre.jardinLng } : null, arrets: [], mode: autre ? 'arret' : 'jardin' };
  rafraichir();
}
function modifierTrajet(id) {
  const d = BUSG.donnees, tr = d.trajets.filter(x => x.id === id)[0];
  BUSG.trajet = { id, busId: tr.busId, sens: tr.sens, nom: tr.nom, heureJardin: tr.heureJardin, jardin: { lat: tr.jardinLat, lng: tr.jardinLng },
    arrets: d.arrets.filter(a => a.trajetId === id).map(a => ({ id: a.id, nom: a.nom, lat: a.lat, lng: a.lng, heure: a.heure })), mode: 'arret' };
  rafraichir();
}
function editeurTrajet(d) {
  const T = BUSG.trajet;
  setTimeout(dessinerCarteTrajet);
  return carte(T.id ? '✏️ ' + t('Modifier') : '➕ ' + t('Nouveau trajet'), `<div class="grid-form">
      <div class="field"><label>${t('Nom')}</label><input id="tj-nom" maxlength="80" value="${esc(T.nom)}" oninput="BUSG.trajet.nom=this.value" placeholder="Ex : Circuit centre-ville"></div>
      <div class="field"><label>${t('Bus')}</label><select onchange="BUSG.trajet.busId=this.value">${options(d.vehicules.map(b => [b.id, `${b.numero} · ${b.matricule}`]), T.busId)}</select></div>
      <div class="field"><label>Sens</label><select onchange="BUSG.trajet.sens=this.value;rafraichir()">${options([['matin', nomSens('matin')], ['soir', nomSens('soir')]], T.sens)}</select></div>
      <div class="field"><label>${T.sens === 'matin' ? t('Arrivée au jardin') : t('Départ du jardin')}</label>
        <input type="time" value="${esc(T.heureJardin)}" onchange="BUSG.trajet.heureJardin=this.value"></div>
    </div>
    <div class="mode-carte">
      <button type="button" class="btn btn-sm ${T.mode === 'jardin' ? 'btn-primary' : 'btn-light'}" onclick="BUSG.trajet.mode='jardin';rafraichir()">🏫 Placer le jardin</button>
      <button type="button" class="btn btn-sm ${T.mode === 'arret' ? 'btn-primary' : 'btn-light'}" onclick="BUSG.trajet.mode='arret';rafraichir()">➕ Ajouter des arrêts</button>
      <span class="small muted">${T.mode === 'jardin' ? 'Touchez la carte à l\'emplacement du jardin.' : 'Touchez la carte pour ajouter un arrêt (dans l\'ordre du trajet).'}</span>
    </div>
    <div id="carte-trajet" class="carte-bus grande"></div>
    <div id="tj-arrets">${listeArretsTrajet()}</div>
    <div class="profil-boutons" style="margin-top:14px"><button class="btn btn-primary" onclick="enregistrerTrajet()">💾 ${t('Enregistrer')}</button>
      <button class="btn btn-light" onclick="BUSG.trajet=null;rafraichir()">${t('Annuler')}</button></div>`);
}
function listeArretsTrajet() {
  const T = BUSG.trajet;
  return `<p class="choix-titre">${t('Arrêts')} (${T.arrets.length}) ${T.jardin ? '' : '<span class="ko-texte small">· jardin non placé</span>'}</p>`
    + (T.arrets.length ? T.arrets.map((a, i) => `<div class="ligne-arret">
      <span class="num-arret">${i + 1}</span>
      <input value="${esc(a.nom)}" maxlength="80" oninput="BUSG.trajet.arrets[${i}].nom=this.value" aria-label="${t('Arrêt')} ${i + 1}">
      <input type="time" value="${esc(a.heure || '')}" onchange="BUSG.trajet.arrets[${i}].heure=this.value" aria-label="${t('Heure prévue')}">
      <button type="button" class="btn btn-light btn-sm" onclick="deplacerArret(${i},-1)" ${i ? '' : 'disabled'}>↑</button>
      <button type="button" class="btn btn-light btn-sm" onclick="deplacerArret(${i},1)" ${i < T.arrets.length - 1 ? '' : 'disabled'}>↓</button>
      <button type="button" class="btn btn-light btn-sm" onclick="retirerArret(${i})">✕</button></div>`).join('') : vide('Aucun arrêt : touchez la carte.'));
}
function majTrajet() { $('tj-arrets').innerHTML = listeArretsTrajet(); dessinerMarqueursTrajet(); }
function deplacerArret(i, s) { const a = BUSG.trajet.arrets; const x = a[i]; a[i] = a[i + s]; a[i + s] = x; majTrajet(); }
function retirerArret(i) { BUSG.trajet.arrets.splice(i, 1); majTrajet(); }
let calqueTrajet = null;
function dessinerCarteTrajet() {
  const T = BUSG.trajet;
  if (!T) return;
  const c = creerCarte('carte-trajet', T.jardin ? [T.jardin.lat, T.jardin.lng] : null, 14);
  if (!c) return;
  calqueTrajet = L.layerGroup().addTo(c);
  c.on('click', e => {
    const p = { lat: Math.round(e.latlng.lat * 1e6) / 1e6, lng: Math.round(e.latlng.lng * 1e6) / 1e6 };
    if (T.mode === 'jardin') { T.jardin = p; T.mode = 'arret'; rafraichir(); return; }
    const der = T.arrets.length ? T.arrets[T.arrets.length - 1].heure : '';
    T.arrets.push({ id: null, nom: `${t('Arrêt')} ${T.arrets.length + 1}`, lat: p.lat, lng: p.lng, heure: der });
    majTrajet();
  });
  dessinerMarqueursTrajet();
  cadrer(c, [T.jardin && [T.jardin.lat, T.jardin.lng]].concat(T.arrets.map(a => [a.lat, a.lng])));
}
function dessinerMarqueursTrajet() {
  const T = BUSG.trajet;
  if (!calqueTrajet || !T) return;
  calqueTrajet.clearLayers();
  if (T.jardin) L.marker([T.jardin.lat, T.jardin.lng], { icon: icone('🏫', 'pin-jardin') }).addTo(calqueTrajet);
  T.arrets.forEach((a, i) => {
    const m = L.marker([a.lat, a.lng], { icon: icone(i + 1, 'pin-arret'), draggable: true }).addTo(calqueTrajet);
    m.on('dragend', () => { const p = m.getLatLng(); a.lat = Math.round(p.lat * 1e6) / 1e6; a.lng = Math.round(p.lng * 1e6) / 1e6; dessinerMarqueursTrajet(); });
  });
  const ligne = T.arrets.map(a => [a.lat, a.lng]);
  if (T.jardin) T.sens === 'matin' ? ligne.push([T.jardin.lat, T.jardin.lng]) : ligne.unshift([T.jardin.lat, T.jardin.lng]);
  if (ligne.length > 1) L.polyline(ligne, { color: '#2e7d32', weight: 4, opacity: 0.7, dashArray: '6 8' }).addTo(calqueTrajet);
}
async function enregistrerTrajet() {
  const T = BUSG.trajet;
  if (!T.jardin) return toast('Placez le jardin sur la carte.', 'err');
  const body = { busId: T.busId, sens: T.sens, nom: T.nom, jardinLat: T.jardin.lat, jardinLng: T.jardin.lng, heureJardin: T.heureJardin, arrets: T.arrets };
  try {
    await api('/bus/trajets' + (T.id ? '/' + T.id : ''), { method: T.id ? 'PATCH' : 'POST', body });
    toast('✔ Trajet enregistré');
    BUSG.trajet = null; BUSG.donnees = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
async function supprimerTrajet(id) {
  if (!confirm('Supprimer ce trajet ? Ses enfants ne seront plus affectés (l\'historique reste).')) return;
  try { await api('/bus/trajets/' + id, { method: 'DELETE' }); toast('Trajet supprimé'); BUSG.donnees = null; rafraichir(); }
  catch (err) { toast(err.message, 'err'); }
}
function affecterEnfants(id) {
  const d = BUSG.donnees, choix = {};
  d.affectations.filter(a => a.trajetId === id).forEach(a => { choix[a.eleveId] = a.arretId; });
  BUSG.affect = { trajetId: id, choix, filtre: '' };
  rafraichir();
}
function compteAffectes() { const c = BUSG.affect.choix; return Object.keys(c).filter(k => c[k]).length; }
function majCompteAffect() {
  const d = BUSG.donnees, tr = d.trajets.filter(x => x.id === BUSG.affect.trajetId)[0];
  const cap = (d.vehicules.filter(b => b.id === tr.busId)[0] || {}).capacite || 0, n = compteAffectes();
  const z = $('af-compte');
  if (z) z.innerHTML = `${n}/${cap} ${t('places')}${n > cap ? ` <span class="ko-texte">⚠️ Capacité dépassée de ${n - cap}</span>` : ''}`;
}
function editeurAffectations(d) {
  const A = BUSG.affect, tr = d.trajets.filter(x => x.id === A.trajetId)[0];
  const arrets = d.arrets.filter(a => a.trajetId === tr.id);
  const autres = {};
  d.affectations.forEach(a => {
    const t2 = d.trajets.filter(x => x.id === a.trajetId)[0];
    if (t2 && t2.id !== tr.id && t2.sens === tr.sens) autres[a.eleveId] = t2.nom;
  });
  const eleves = DB.eleves.filter(e => !A.filtre || e.classe === A.filtre).slice().sort(parNom);
  setTimeout(majCompteAffect);
  return carte(`🧒 ${t('Affecter les enfants')} · ${nomSens(tr.sens)} ${esc(tr.nom)}`, `
    <p><b id="af-compte"></b></p>
    <div class="filtres"><select onchange="BUSG.affect.filtre=this.value;rafraichir()"><option value="">${t('Classes')}</option>${optionsClasses(A.filtre)}</select></div>
    ${arrets.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Enfants')}</th><th>${t('Arrêt')}</th></tr></thead><tbody>
      ${eleves.map(e => `<tr><td><b>${esc(e.nom)}</b> <span class="small muted">${esc(e.classe)}</span>
        ${autres[e.id] ? `<br><span class="small muted">Actuellement : ${esc(autres[e.id])}</span>` : ''}</td>
        <td><select onchange="BUSG.affect.choix['${e.id}']=this.value;majCompteAffect()"><option value="">— Non affecté —</option>
          ${options(arrets.map(a => [a.id, `${a.ordre}. ${a.nom} (${a.heure})`]), A.choix[e.id] || '')}</select></td></tr>`).join('')}
      </tbody></table></div>` : vide("Ce trajet n'a pas d'arrêt.")}
    <div class="profil-boutons" style="margin-top:14px"><button class="btn btn-primary" onclick="enregistrerAffectations()">💾 ${t('Enregistrer')}</button>
      <button class="btn btn-light" onclick="BUSG.affect=null;rafraichir()">${t('Annuler')}</button></div>`);
}
async function enregistrerAffectations() {
  const A = BUSG.affect;
  const affectations = Object.keys(A.choix).filter(k => A.choix[k]).map(k => ({ eleveId: k, arretId: A.choix[k] }));
  try {
    const r = await api(`/bus/trajets/${A.trajetId}/affectations`, { method: 'PUT', body: { affectations } });
    toast(r.alerte || `✔ ${r.enfants} enfant(s) affecté(s)`, r.alerte ? 'err' : 'ok');
    BUSG.affect = null; BUSG.donnees = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}

// ----- Suivi en direct (administration et direction) : toutes les ~8 s -----
let calqueSuivi = null;
function ongletSuivi() {
  if (BUSG.detail) return vueDetailCourse();
  if (!BUSG.courses) { chargerSuivi(); return chargement(); }
  if (!minuteriePage) minuteriePage = setInterval(() => { if (surPage('bus') && BUSG.onglet === 'suivi' && !BUSG.detail && !document.hidden) chargerSuivi(true); }, 8000);
  setTimeout(dessinerCarteSuivi);
  return carte('📡 ' + t('Suivi en direct'), `<div id="carte-suivi" class="carte-bus grande"></div><div id="bs-liste">${listeSuivi()}</div>`);
}
async function chargerSuivi(silencieux) {
  try { BUSG.courses = (await api('/bus/en-cours')).courses; } catch (e) { if (!silencieux) toast(e.message, 'err'); if (!BUSG.courses) BUSG.courses = []; }
  if (!surPage('bus') || BUSG.onglet !== 'suivi' || BUSG.detail) return;
  if (silencieux && $('bs-liste')) { $('bs-liste').innerHTML = listeSuivi(); dessinerMarqueursSuivi(); } else reafficher('bus');
}
function listeSuivi() {
  const l = BUSG.courses || [];
  if (!l.length) return vide(t("Aucun trajet aujourd'hui."));
  return l.map(c => {
    const s = c.statuts || {}, vieux = c.ageSecondes == null || c.ageSecondes > 60;
    return `<div class="item ${c.retard && !c.termineeA ? 'convocation a-confirmer' : ''}">
      <div class="item-head"><strong>${nomSens(c.sens)} · ${esc(c.trajet)} · 🚌 ${esc(c.bus)}</strong>
        <span class="badge ${c.termineeA ? 'badge-ok' : 'badge-blue'}">${c.termineeA ? `${t('Terminé')} ${esc(c.termineeA)}` : t('En cours')}</span></div>
      <p class="small muted">${esc(c.chauffeur || '—')} ${lienTel(c.telephone)} · démarré ${esc(c.demarreeA || '')}
        ${c.retard && !c.termineeA ? ` · <b class="ko-texte">⚠️ ${t('Retard')} : non terminé 30 min après l'heure prévue</b>` : ''}</p>
      <p class="small">🟢 ${s.monte || 0} · 🏁 ${s.descendu || 0} · ⚪ ${s.absent || 0} / ${c.enfants}
        ${!c.termineeA ? (c.lat == null ? ' · 📡 en attente de position' : vieux ? ` · <span class="ko-texte">${t('Position non à jour')} (${esc(c.positionA)})</span>`
          : ` · 📡 ${t('Dernière position')} ${esc(c.positionA)}`) : ''}</p>
      <button class="btn btn-light btn-sm" onclick="ouvrirCourse('${c.id}')">🔎 Détail</button></div>`;
  }).join('');
}
function dessinerCarteSuivi() {
  const c = creerCarte('carte-suivi', null, 12);
  if (!c) return;
  calqueSuivi = L.layerGroup().addTo(c);
  dessinerMarqueursSuivi(true);
}
function dessinerMarqueursSuivi(cadrage) {
  if (!calqueSuivi) return;
  calqueSuivi.clearLayers();
  const pts = [];
  (BUSG.courses || []).filter(c => !c.termineeA && c.lat != null).forEach(c => {
    L.marker([c.lat, c.lng], { icon: icone('🚌', c.ageSecondes > 60 ? 'pin-bus vieux' : 'pin-bus') })
      .bindTooltip(`${c.bus} · ${c.trajet}`, { permanent: true, direction: 'top', offset: [0, -14] }).addTo(calqueSuivi);
    pts.push([c.lat, c.lng]);
  });
  if (cadrage && pts.length) cadrer(cartes['carte-suivi'], pts);
}
async function ouvrirCourse(id) {
  try { BUSG.detail = await api('/bus/courses/' + id); rafraichir(); } catch (e) { toast(e.message, 'err'); }
}
function vueDetailCourse() {
  const D = BUSG.detail, c = D.course;
  const arret = id => (D.arrets.filter(a => String(a.id) === String(id))[0] || {}).nom || '';
  const correction = espaceActuel() === 'administration';
  return carte(`${nomSens(c.sens)} · ${esc(c.trajet)} · 🚌 ${esc(c.bus)} ${c.terminee ? `<span class="badge badge-ok">${t('Terminé')}</span>` : ''}`, `
    <button class="btn btn-light btn-sm" onclick="BUSG.detail=null;BUSG.courses=null;rafraichir()">← ${t('Suivi en direct')}</button>
    <div class="table-wrap"><table><thead><tr><th>${t('Enfants')}</th><th>${t('Arrêt')}</th><th>Statut</th>${correction ? `<th>${t('Correction')}</th>` : ''}</tr></thead><tbody>
    ${D.enfants.map(e => `<tr><td><b>${esc(e.nom)}</b> <span class="small muted">${esc(e.classe)}</span></td><td>${esc(arret(e.arretId))}</td>
      <td>${badgeStatutBus(e.statut)}</td>${correction ? `<td><div class="correction">
        <select id="co-s-${e.id}">${options([['monte', t('Monté')], ['descendu', t('Descendu')], ['absent', t('Absent')]], e.statut || '')}</select>
        <input id="co-m-${e.id}" maxlength="300" placeholder="${t('Motif')}">
        <button class="btn btn-light btn-sm" onclick="corrigerStatut('${c.id}','${e.id}')">✔</button></div></td>` : ''}</tr>`).join('')}
    </tbody></table></div>`)
    + carte('🕘 ' + t('Historique'), D.historique.length ? `<div class="table-wrap"><table><thead><tr><th>Heure</th><th>${t('Enfants')}</th><th>Statut</th><th>Par</th></tr></thead><tbody>
      ${D.historique.map(h => `<tr><td>${esc(h.heure)}${h.saisiA && h.saisiA !== h.heure ? `<br><span class="small muted">reçu ${esc(h.saisiA)}</span>` : ''}</td>
        <td>${esc(h.eleveNom || '')}</td><td>${badgeStatutBus(h.statut)}${h.correction ? ` <span class="badge badge-wait">${t('Correction')}</span>` : ''}
        ${h.motif ? `<br><span class="small">${esc(h.motif)}</span>` : ''}</td><td>${esc(h.par || '')}<br><span class="small muted">${esc(h.source)}</span></td></tr>`).join('')}
      </tbody></table></div>` : vide('Aucun marquage.'));
}
async function corrigerStatut(courseId, eleveId) {
  try {
    await api(`/bus/courses/${courseId}/corrections`, { method: 'POST', body: { eleveId, statut: val('co-s-' + eleveId), motif: val('co-m-' + eleveId) } });
    toast('✔ Statut corrigé');
    BUSG.detail = await api('/bus/courses/' + courseId);
    rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}

// ================= BUS : écran du chauffeur =================
// Marquages et positions gardés sur le téléphone (localStorage) puis envoyés avec l'heure réelle : rien ne se perd sans réseau.
const CH = { trajets: null, course: null, courseId: null, envoi: false, busVide: false };
const CLE_FILE = 'tefli-bus-file', CLE_POS = 'tefli-bus-positions', CLE_COURSE = 'tefli-bus-course';
const lireJson = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) || defaut; } catch (e) { return defaut; } };
const ecrireJson = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) { /* plein */ } };
const fileMarquages = () => lireJson(CLE_FILE, []);
VUES.chauffeur = function () {
  if (!CH.courseId) CH.courseId = lireStockage(CLE_COURSE);
  if (CH.courseId) return vueCourseChauffeur();
  if (!CH.trajets) { charger(api('/chauffeur/donnees'), CH, 'trajets', 'chauffeur'); return chargement(); }
  if (CH.trajets.erreur) return erreurCarte(CH.trajets);
  const l = CH.trajets.trajets;
  return carte('🚌 ' + t('Mes trajets'), l.length ? l.map(tr => `<div class="item trajet-chauffeur">
    <div class="item-head"><strong>${nomSens(tr.sens)} · ${esc(tr.nom)}</strong><span class="badge badge-blue">🚌 ${esc(tr.bus)}</span></div>
    <p class="small muted">${tr.enfants} ${t('Enfants').toLowerCase()} · ${tr.sens === 'matin' ? `1er arrêt ${esc(tr.premierArret || '')} → ${t('Arrivée au jardin')} ${esc(tr.heureJardin)}`
      : `${t('Départ du jardin')} ${esc(tr.heureJardin)}`}</p>
    ${tr.termine ? `<span class="badge badge-ok">✔ ${t('Terminé')}</span>`
      : `<button class="btn btn-primary btn-geant" onclick="demarrerTrajet('${tr.id}')">▶️ ${t(tr.courseId ? 'Reprendre le trajet' : 'Démarrer le trajet')}</button>`}
  </div>`).join('') : vide(t("Aucun trajet aujourd'hui.")));
};
async function demarrerTrajet(id) {
  try {
    const r = await api(`/chauffeur/trajets/${id}/demarrer`, { method: 'POST' });
    CH.courseId = r.courseId; CH.course = null; CH.busVide = false;
    stocker(CLE_COURSE, r.courseId);
    demarrerGps();
    rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
async function chargerCourse() {
  try {
    CH.course = await api('/chauffeur/courses/' + CH.courseId);
    if (CH.course.course.terminee) return quitterCourse();
    if (!gps.actif) demarrerGps();
  } catch (e) {
    if (!CH.course) CH.course = { erreur: e.message };
  }
  reafficher('chauffeur');
}
function quitterCourse() {
  arreterGps();
  const id = CH.courseId;
  ecrireJson(CLE_FILE, fileMarquages().filter(m => m.courseId !== id));
  ecrireJson(CLE_POS, []);
  CH.courseId = null; CH.course = null; CH.trajets = null;
  stocker(CLE_COURSE, null);
  reafficher('chauffeur');
}
// Statut affiché : celui du serveur, sauf marquage plus récent encore sur le téléphone
function statutLocal(e) {
  const f = fileMarquages().filter(m => m.courseId === CH.courseId && m.eleveId === e.id);
  return f.length ? f[f.length - 1].statut : e.statut;
}
function vueCourseChauffeur() {
  if (!CH.course) { chargerCourse(); return chargement(); }
  if (CH.course.erreur) return carte('', `<p class="ko-texte">${esc(CH.course.erreur)}</p>
    <button class="btn btn-light" onclick="CH.course=null;rafraichir()">↻</button> <button class="btn btn-light" onclick="quitterCourse()">← ${t('Mes trajets')}</button>`);
  if (!minuteriePage) minuteriePage = setInterval(() => { envoyerFile(); }, 10000);
  const D = CH.course, c = D.course, attente = fileMarquages().filter(m => m.courseId === CH.courseId).length;
  const tous = [];
  D.arrets.forEach(a => a.enfants.forEach(e => tous.push(e)));
  const bloquants = tous.filter(e => { const s = statutLocal(e); return !s || s === 'monte'; });
  const bouton = (e, s) => `<button class="btn-statut s-${s} ${statutLocal(e) === s ? 'choisi' : ''}" onclick="marquerEnfant('${e.id}','${s}')">${STATUTS[s][0]} ${t(STATUTS[s][1])}</button>`;
  return `<div class="bandeau-gps ${gps.actif && gps.derniere ? 'actif' : 'inactif'}" id="bandeau-gps">${htmlBandeauGps()}</div>
    <p class="avertissement">⚠️ ${t('Marquez seulement quand le bus est arrêté.')}</p>
    ${attente ? `<p class="avertissement">📶 ${attente} marquage(s) ${t("en attente d'envoi")} (envoyés dès que le réseau revient)</p>` : ''}`
    + carte(`${nomSens(c.sens)} · ${esc(c.trajet)} · 🚌 ${esc(c.bus)}`, D.arrets.map((a, i) => `<div class="arret-chauffeur ${a.passe ? 'passe' : ''}">
      <h4>${i + 1}. ${esc(a.nom)} <span class="small muted">${esc(a.heure)}</span> ${a.passe ? '✔' : ''}</h4>
      ${a.enfants.length ? a.enfants.map(e => `<div class="enfant-bus">
        <div class="enfant-bus-tete"><strong>${esc(e.nom)}</strong> <span class="small muted">${esc(e.classe)}</span>
          ${e.signaleAbsent ? '<span class="badge badge-wait">Absent (parent)</span>' : ''} ${lienTel(e.telephone)}${e.telephone2 ? ' ' + lienTel(e.telephone2) : ''}</div>
        <div class="boutons-statut">${bouton(e, 'monte')}${bouton(e, 'descendu')}${bouton(e, 'absent')}</div></div>`).join('') : '<p class="small muted">—</p>'}
    </div>`).join('') + (c.sens === 'matin' ? `<p class="small muted">🏫 ${t('Arrivée au jardin')} ${esc(c.jardin.heure)} : marquez chaque enfant « ${t('Descendu')} ».</p>` : ''))
    + carte('🏁 ' + t('Terminer le trajet'), `${bloquants.length ? `<p class="ko-texte">Encore à bord ou sans statut : ${bloquants.map(e => esc(e.nom)).join(', ')}</p>` : ''}
      <label class="case case-grande"><input type="checkbox" ${CH.busVide ? 'checked' : ''} onchange="CH.busVide=this.checked"> ${t("J'ai vérifié que le bus est vide")}</label>
      <button class="btn btn-danger btn-geant" onclick="terminerTrajet()" ${bloquants.length ? 'disabled' : ''}>🏁 ${t('Terminer le trajet')}</button>`)
    + carte('🕘 ' + t('Historique'), D.historique.length ? `<ul class="historique-bus">${D.historique.slice(0, 40).map(h => {
      const e = tous.filter(x => x.id === h.eleveId)[0];
      return `<li>${esc(h.heure)} · ${esc(e ? e.nom : '')} · ${badgeStatutBus(h.statut)}${h.correction ? ` <span class="small">(${t('Correction')}, ${esc(h.par || '')})</span>` : ''}</li>`;
    }).join('')}</ul>` : vide('Aucun marquage.'))
    + `<button class="btn btn-light btn-block" onclick="quitterCourse()">← ${t('Mes trajets')}</button>`;
}
function marquerEnfant(eleveId, statut) {
  let precedent = null;
  CH.course.arrets.forEach(a => a.enfants.forEach(e => { if (e.id === eleveId) precedent = statutLocal(e); }));
  if (precedent === statut) return;
  const f = fileMarquages();
  f.push({ courseId: CH.courseId, eleveId, statut, heure: new Date().toISOString(), uuid: nouvelUuid(), correction: Boolean(precedent) });
  ecrireJson(CLE_FILE, f);
  if (navigator.vibrate) navigator.vibrate(40);
  reafficher('chauffeur');
  envoyerFile();
}
async function envoyerFile() {
  if (CH.envoi || !CH.courseId || !token) return;
  const id = CH.courseId, liste = fileMarquages().filter(m => m.courseId === id);
  if (!liste.length) return;
  CH.envoi = true;
  try {
    const r = await api(`/chauffeur/courses/${id}/marquages`, { method: 'POST', body: { marquages: liste } });
    const traites = new Set(r.resultats.map(x => x.uuid)), refuses = r.resultats.filter(x => !x.ok).length;
    ecrireJson(CLE_FILE, fileMarquages().filter(m => !traites.has(m.uuid)));
    if (refuses) toast(`${refuses} marquage(s) refusé(s) (heure hors du trajet)`, 'err');
    CH.envoi = false;
    if (surPage('chauffeur')) chargerCourse();
  } catch (e) {
    CH.envoi = false;
    if (/terminé/i.test(e.message)) { toast(e.message, 'err'); quitterCourse(); }   // réseau absent : on réessaie plus tard
  }
}
async function terminerTrajet() {
  if (!CH.busVide) return toast(`Cochez « ${t("J'ai vérifié que le bus est vide")} ».`, 'err');
  if (fileMarquages().some(m => m.courseId === CH.courseId)) {
    await envoyerFile();
    if (fileMarquages().some(m => m.courseId === CH.courseId)) return toast('Des marquages attendent le réseau : réessayez dans un instant.', 'err');
  }
  try {
    await api(`/chauffeur/courses/${CH.courseId}/terminer`, { method: 'POST', body: { busVide: true } });
    toast('✔ Trajet terminé');
    quitterCourse();
  } catch (err) { toast(err.message, 'err'); }
}

// ----- GPS du chauffeur : seulement entre « Démarrer » et « Terminer », envoi toutes les ~8 s -----
const gps = { actif: false, watcher: null, derniere: null, envoyee: 0, minuterie: null, verrou: null, erreur: null };
const pluginGps = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.BackgroundGeolocation;
function htmlBandeauGps() {
  if (gps.actif && gps.derniere) return `<span class="point-direct"></span><span>📡 ${t("Position partagée avec l'école et les parents")}</span>`;
  if (gps.erreur) return `⚠️ ${t('Position non partagée')} : ${esc(gps.erreur)} <button class="btn btn-light btn-sm" onclick="arreterGps();demarrerGps()">↻</button>`;
  return `⏳ ${t('Position non partagée')} — recherche du GPS…`;
}
function majBandeauGps() {
  const b = $('bandeau-gps');
  if (!b) return;
  b.className = `bandeau-gps ${gps.actif && gps.derniere ? 'actif' : 'inactif'}`;
  b.innerHTML = htmlBandeauGps();
}
function nouvellePosition(lat, lng, precision, vitesse, heure) {
  gps.derniere = { lat, lng, precision, vitesse, heure: new Date(heure || Date.now()).toISOString() };
  gps.erreur = null;
  majBandeauGps();
}
async function demarrerGps() {
  if (gps.actif || !CH.courseId) return;
  gps.actif = true; gps.erreur = null;
  const p = pluginGps();
  try {
    if (p) {
      gps.watcher = await p.addWatcher({ backgroundTitle: 'Tefli · trajet en cours', backgroundMessage: 'Position partagée avec l\'école et les parents',
        requestPermissions: true, stale: false, distanceFilter: 10 }, (loc, err) => {
        if (err) { gps.erreur = err.code === 'NOT_AUTHORIZED' ? 'autorisez la localisation' : err.message; return majBandeauGps(); }
        if (loc) nouvellePosition(loc.latitude, loc.longitude, loc.accuracy, loc.speed, loc.time);
      });
    } else if (navigator.geolocation) {
      gps.watcher = navigator.geolocation.watchPosition(
        pos => nouvellePosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, pos.coords.speed, pos.timestamp),
        err => { gps.erreur = err.code === 1 ? 'autorisez la localisation' : 'GPS indisponible'; majBandeauGps(); },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
      garderEcranAllume();
    } else gps.erreur = 'GPS indisponible sur ce téléphone';
  } catch (e) { gps.erreur = e.message; }
  gps.minuterie = setInterval(envoyerPositions, 8000);
  majBandeauGps();
}
function arreterGps() {
  const p = pluginGps();
  if (gps.watcher != null) {
    try { p ? p.removeWatcher({ id: gps.watcher }) : navigator.geolocation.clearWatch(gps.watcher); } catch (e) { /* ignore */ }
  }
  clearInterval(gps.minuterie);
  if (gps.verrou) { try { gps.verrou.release(); } catch (e) { /* ignore */ } }
  Object.assign(gps, { actif: false, watcher: null, derniere: null, minuterie: null, verrou: null, erreur: null });
}
// Navigateur : l'écran reste allumé pendant le trajet (sinon le GPS s'arrête)
async function garderEcranAllume() {
  try { if (navigator.wakeLock && !document.hidden) gps.verrou = await navigator.wakeLock.request('screen'); } catch (e) { /* refusé */ }
}
document.addEventListener('visibilitychange', () => { if (gps.actif && !pluginGps() && !document.hidden) garderEcranAllume(); });
async function envoyerPositions() {
  if (!CH.courseId || !token) return;
  const file = lireJson(CLE_POS, []);
  if (gps.derniere && Date.parse(gps.derniere.heure) > gps.envoyee) {
    file.push(gps.derniere);
    gps.envoyee = Date.parse(gps.derniere.heure);
  }
  if (!file.length) return;
  const lot = file.slice(-50);
  ecrireJson(CLE_POS, lot);
  try {
    await api(`/chauffeur/courses/${CH.courseId}/positions`, { method: 'POST', body: { positions: lot } });
    ecrireJson(CLE_POS, []);
  } catch (e) {
    if (/terminé/i.test(e.message)) { ecrireJson(CLE_POS, []); arreterGps(); }
  }
}

// ================= BUS : parent =================
const BP = { donnees: null };
const cleSuivi = e => `${e.eleveId}-${e.sens}`;
VUES.busParent = function () {
  if (!BP.donnees) { charger(api('/bus/suivi'), BP, 'donnees', 'busParent'); return chargement(); }
  if (BP.donnees.erreur) return erreurCarte(BP.donnees);
  if (!minuteriePage) minuteriePage = setInterval(() => { if (surPage('busParent') && !document.hidden) actualiserSuivi(); }, 8000);
  const l = BP.donnees.enfants;
  setTimeout(dessinerCartesParent);
  return (l.length ? l.map(e => carte(`${nomSens(e.sens)} · ${esc(e.nom)}`, `
      <p class="small muted">🚌 ${esc(e.bus)} · ${esc(e.trajet)} · 📍 ${esc(e.arret.nom)} (${esc(e.arret.heure)})</p>
      <div id="bp-info-${cleSuivi(e)}">${infoSuivi(e)}</div>
      ${e.visible ? `<div id="bp-carte-${cleSuivi(e)}" class="carte-bus"></div>` : ''}
      ${boutonAbsence(e)}`)).join('') : carte('🚌 ' + t('Bus'), vide(t("Votre enfant n'est affecté à aucun bus."))))
    + carte('🔔 ' + t("Me prévenir avant l'arrivée"), `<div class="choix-delai">${[5, 10, 15].map(m => `<button class="btn btn-sm ${BP.donnees.delai === m ? 'btn-primary' : 'btn-light'}"
      onclick="changerDelai(${m})">${m} ${t('min')}</button>`).join('')}</div>`);
};
function infoSuivi(e) {
  const statut = e.statut === 'monte' ? `🟢 ${t('Dans le bus')}${e.heureStatut ? ` (${esc(e.heureStatut)})` : ''}`
    : e.statut === 'descendu' ? `🏁 ${t('Descendu')}${e.heureStatut ? ` · ${esc(e.heureStatut)}` : ''}`
    : e.statut === 'absent' || e.absentSignale ? `⚪ ${t('Absent')}` : e.termine ? `✔ ${t('Terminé')}` : `⏳ ${t('Pas encore monté')}`;
  let suivi = '';
  if (e.visible) {
    if (!e.position) suivi = `<p class="muted">📡 En attente de la position du bus… · ${t('Heure prévue')} ${esc(e.heurePrevue || '')}</p>`;
    else if (!e.aJour) suivi = `<p class="avertissement">⚠️ ${t('Position non à jour')} · ${t('Dernière position')} ${esc(e.position.heure)} · ${t('Heure prévue')} ${esc(e.heurePrevue)}</p>`;
    else suivi = `<p class="eta">${e.etaMinutes != null ? `🕒 ${t('Arrive dans environ')} <b>${e.etaMinutes} ${t('min')}</b>` : ''}
      <span class="small muted"> · ${t('Dernière position')} ${esc(e.position.heure)}${e.versJardin ? ` · vers le jardin` : ''}</span></p>`;
  }
  return `<p class="statut-bus">${statut}</p>${suivi}`;
}
function boutonAbsence(e) {
  if (e.termine || e.statut === 'monte' || e.statut === 'descendu') return '';
  if (e.absentSignale) return e.enCours ? '' : `<button class="btn btn-light btn-sm" onclick="signalerAbsence('${e.eleveId}','${e.sens}',false)">↩️ ${t('Il prend le bus finalement')}</button>`;
  return `<button class="btn btn-light btn-sm" onclick="signalerAbsence('${e.eleveId}','${e.sens}',true)">🚫 ${t("Mon enfant ne prend pas le bus aujourd'hui")}</button>`;
}
function dessinerCartesParent() {
  (BP.donnees && BP.donnees.enfants || []).filter(e => e.visible).forEach(e => {
    const id = 'bp-carte-' + cleSuivi(e), cible = e.versJardin && e.jardin ? e.jardin : e.arret;
    const c = creerCarte(id, [cible.lat, cible.lng], 14);
    if (!c) return;
    c._cible = L.marker([cible.lat, cible.lng], { icon: icone(e.versJardin ? '🏫' : '📍', 'pin-arret') }).addTo(c);
    if (e.position) c._bus = L.marker([e.position.lat, e.position.lng], { icon: icone('🚌', e.aJour ? 'pin-bus' : 'pin-bus vieux') }).addTo(c);
    cadrer(c, [[cible.lat, cible.lng], e.position && [e.position.lat, e.position.lng]]);
  });
}
async function actualiserSuivi() {
  let d;
  try { d = await api('/bus/suivi'); } catch (e) { return; }
  if (!surPage('busParent')) return;
  const forme = x => x.enfants.map(e => `${cleSuivi(e)}:${e.visible}:${Boolean(e.position)}:${e.versJardin}:${e.statut}:${e.absentSignale}:${e.enCours}`).join('|');
  const avant = BP.donnees;
  BP.donnees = d;
  if (!avant || avant.erreur || forme(avant) !== forme(d) || avant.delai !== d.delai) return reafficher('busParent');
  d.enfants.forEach(e => {
    const z = $('bp-info-' + cleSuivi(e));
    if (z) z.innerHTML = infoSuivi(e);
    const c = cartes['bp-carte-' + cleSuivi(e)];
    if (c && c._bus && e.position) { c._bus.setLatLng([e.position.lat, e.position.lng]); c._bus.setIcon(icone('🚌', e.aJour ? 'pin-bus' : 'pin-bus vieux')); }
  });
}
async function signalerAbsence(eleveId, sens, absent) {
  if (absent && !confirm('Votre enfant ne prendra pas le bus aujourd\'hui ? Le chauffeur le verra « Absent ».')) return;
  try {
    await api('/bus/absence', { method: 'POST', body: { eleveId, sens, absent } });
    toast(absent ? '✔ Le chauffeur est prévenu' : '✔ Votre enfant prend le bus');
    BP.donnees = null; rafraichir();
  } catch (err) { toast(err.message, 'err'); }
}
async function changerDelai(m) {
  try { await api('/bus/preferences', { method: 'PATCH', body: { delai: m } }); BP.donnees.delai = m; rafraichir(); toast(`✔ ${m} ${t('min')}`); }
  catch (err) { toast(err.message, 'err'); }
}
