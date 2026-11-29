// Crée / met à jour les tables de la plateforme et de chaque jardin d'enfants.
//   node seed.js            → crée ce qui manque (données existantes conservées)
//   node seed.js --demo     → ajoute le jardin de démonstration « demo » (comptes de démo, mot de passe 1234)
//   node seed.js --reset    → efface TOUS les jardins et recommence (à n'utiliser qu'en test)
import bcrypt from 'bcryptjs';
import { pool, q, dansJardin } from './db.js';
import { creerPlateforme, migrerAncienneVersion, tousLesJardins, mettreAJourJardin, toutEffacer,
  trouverJardin, creerJardin } from './jardins.js';

export async function initialiser({ reset = false } = {}) {
  if (reset) await toutEffacer();
  await creerPlateforme();
  await migrerAncienneVersion();   // ancienne version (une seule école) → premier jardin
  const jardins = await tousLesJardins();
  for (const j of jardins) await dansJardin(j, () => mettreAJourJardin(j));
  return jardins;
}

// Jardin de démonstration : un administrateur, 3 classes, 5 élèves et leurs parents
export async function creerDemo() {
  if (await trouverJardin('demo')) return false;
  const mdp = await bcrypt.hash('1234', 10);
  await creerJardin({ code: 'demo', nom: "Jardin d'enfants Démo", ville: 'Tunis', admin:
    { nom: 'M. Karim Trabelsi', email: 'admin@ecole.tn', telephone: '98 111 222', motDePasseHache: mdp } });
  const jardin = await trouverJardin('demo');
  await dansJardin(jardin, async () => {
    // Famille Hamdi : 3 enfants, même numéro de père et de mère → un seul Espace Parents avec les 3
    const eleves = [
      ['Youssef Hamdi', 'Classe A', '2021-03-14', 'Mohamed Hamdi', '20 100 200', 'Amel Hamdi', '50 100 200', 'Allergie aux arachides'],
      ['Lina Hamdi', 'Classe B', '2022-06-02', 'Mohamed Hamdi', '20 100 200', 'Amel Hamdi', '50 100 200', null],
      ['Adam Hamdi', 'Classe C', '2023-01-20', 'Mohamed Hamdi', '20 100 200', 'Amel Hamdi', '50 100 200', null],
      ['Mariem Chaabane', 'Classe A', '2021-09-08', 'Ali Chaabane', '20 300 400', null, null, null],
      ['Salma Khelifi', 'Classe B', '2021-11-30', null, null, 'Nadia Khelifi', '50 700 800', 'Récupérée par sa grand-mère le mercredi']
    ];
    for (const e of eleves)
      await q(`INSERT INTO eleves (nom, classe, date_naissance, nom_pere, tel_pere, nom_mere, tel_mere, infos)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, e);
    for (const [nom, tel] of [['Mohamed Hamdi', '20 100 200'], ['Amel Hamdi', '50 100 200'], ['Ali Chaabane', '20 300 400'], ['Nadia Khelifi', '50 700 800']])
      await q(`INSERT INTO users (nom, telephone, tel_cle, password, role) VALUES ($1,$2,tel_cle($2),$3,'parent')`, [nom, tel, mdp]);
    await q(`INSERT INTO publications (type, classe, matiere, date, description) VALUES
      ('cours', 'Classe A', 'Langue arabe', CURRENT_DATE, 'La lettre « ب » : écriture et mots qui commencent par ب.'),
      ('travail', 'Classe A', 'Français', CURRENT_DATE + 1, 'Colorier les dessins qui commencent par le son « a ».')`);
  });
  return true;
}

// Lancé directement : node seed.js [--reset] [--demo]
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const reset = process.argv.includes('--reset');
  (async () => {
    const jardins = await initialiser({ reset });
    console.log(`✔ Tables à jour : ${jardins.length} jardin(s) d'enfants`);
    if (process.argv.includes('--demo'))
      console.log(await creerDemo() ? '✔ Jardin de démonstration créé (code « demo », admin@ecole.tn / 1234)'
        : 'ℹ Le jardin de démonstration existe déjà');
  })()
    .catch(e => { console.error('✖', e.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
