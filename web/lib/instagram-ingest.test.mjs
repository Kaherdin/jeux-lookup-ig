// Test de l'attribution des jeux aux publications (IA, boutiques et base simulées) :
//   npx tsx lib/instagram-ingest.test.mjs
import { ingerer } from './instagram-ingest.mjs';

let echecs = 0;
const verifie = (nom, ok) => { console.log(`${ok ? '✅' : '❌'} ${nom}`); if (!ok) echecs++; };

// l'IA lit « Crimson Moon » partout ; les boutiques ne connaissent rien
globalThis.fetch = async (u) => new Response(JSON.stringify(
  String(u).includes('anthropic.com') ? { content: [{ type: 'text', text: '["Crimson Moon"]' }] } : { items: [], data: [] },
), { headers: { 'content-type': 'application/json' } });

const memoire = new Map();
const fiche = { id: 'c', titre: 'Crimson Moon', cle: 'crimson moon', reel: null, createur: null };
const prisma = {
  instagramPost: { findMany: async () => [], upsert: async ({ where, create }) => memoire.set(where.url, create) },
  game: { findMany: async ({ where } = {}) => (where?.reel ? [] : [fiche]), findUnique: async () => fiche, findFirst: async () => null, update: async () => fiche },
  list: { findUnique: async () => ({ id: 'L' }) },
  listItem: { createMany: async ({ data }) => ({ count: data.length }) },
};
const post = (n) => ({ url: `https://www.instagram.com/reel/${n}/`, legende: 'Crimson Moon en coop', auteur: n, le: null });
const r = await ingerer(prisma, [post('A'), post('B')], { ANTHROPIC_API_KEY: 'test' });

verifie('deux publications citent le même jeu : chacune le garde', [...memoire.values()].every((m) => m.statut === 'jeux' && m.jeux.join() === 'Crimson Moon') && memoire.size === 2);
verifie('le jeu n\'est compté qu\'une fois', r.dejaAuCatalogue.length === 1 && !r.ajoutes.length);

// l'échéance tombe pendant la lecture par l'IA : les titres n'ont pas été cherchés
memoire.clear();
const fetchRapide = globalThis.fetch;
globalThis.fetch = async (u) => { await new Promise((ok) => setTimeout(ok, 60)); return fetchRapide(u); };
const tard = await ingerer(prisma, [post('C')], { ANTHROPIC_API_KEY: 'test' }, { avant: Date.now() + 30 });
verifie('coupée par l\'échéance, une publication sera relue à la passe suivante', memoire.size === 0 && tard.restants === 1 && tard.traites === 0);

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
