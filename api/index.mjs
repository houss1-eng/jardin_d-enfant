// Vercel : toute l'API Tefli (Express, server/index.js) dans une seule fonction serverless.
// vercel.json envoie ici toutes les adresses /api/… ; les pages (dossier www) sont servies directement par Vercel.
import app from '../server/index.js';

export default app;
