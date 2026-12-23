/* =========================================================
   Adresse du serveur API Tefli (le même serveur pour tous les jardins d'enfants)
   ---------------------------------------------------------
   - Dans le navigateur (PC, iPhone, Android) l'application est servie par le serveur
     lui-même : on laisse vide, l'API est à la même adresse.
   - Dans l'application installée (APK Android / app iOS), il faut l'adresse complète :
       • tests sur le Wi-Fi : http://<IP du PC>:3000   (le PC et le téléphone sur le même Wi-Fi)
       • en production     : https://votre-serveur.onrender.com
   Après modification : npm run apk (Android) / npm run open:ios (iOS)
   ========================================================= */
// ⚠️ À vérifier : l'API est maintenant sur Vercel (render.yaml supprimé) : mettre ici l'adresse Vercel avant de générer l'APK
const API_MOBILE = 'https://lepetitcreatif.onrender.com';   // tests en local : 'http://172.20.10.2:3002'

window.API_URL = window.Capacitor && window.Capacitor.isNativePlatform() ? API_MOBILE : '';

// Notifications Android de l'APK (Firebase) : passer à true une fois android/app/google-services.json ajouté
// (et FIREBASE_SERVICE_ACCOUNT renseigné sur le serveur). L'iPhone et le navigateur utilisent Web Push, sans Firebase.
window.PUSH_NATIF = false;

// Cartes du module Bus (Leaflet) : tuiles OpenStreetMap par défaut, sans clé.
// Pour beaucoup d'utilisateurs, utiliser un fournisseur de tuiles (MapTiler, Stadia…) avec une clé PUBLIQUE restreinte
// au domaine de l'application (jamais de clé secrète ici : ce fichier est public).
window.CARTE_TUILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
window.CARTE_ATTRIBUTION = '© OpenStreetMap';
