// Test de l'attribution des jeux aux publications (IA, boutiques et base simulées) :
//   npx tsx lib/instagram-ingest.test.mjs
import { ingerer } from './instagram-ingest.mjs';
import { cleDe } from '../prisma/catalogue.mjs';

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

// une page Steam dit déjà quel jeu c'est : ni IA, ni recherche d'un nom approchant (« Nebula » → « Nebula Flow »)
let appelsIA = 0;
const steam = (type, parent) => async (u, opts) => {
  u = String(u);
  const rep = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
  if (u.includes('anthropic.com')) { if (String(opts?.body).includes('mis en avant')) appelsIA++; return fetchRapide(u); }
  if (u.includes('GetItems')) return type == null ? new Response('', { status: 500 }) : rep({ response: { store_items: [{ appid: 11, success: 1, type, related_items: parent ? { parent_appid: parent } : undefined }] } });
  const id = u.match(/appdetails\?appids=(\d+)/)?.[1];
  if (id) return rep({ [id]: { data: { name: id === '11' ? 'Nebula' : 'Jeu parent', release_date: {} } } });
  if (u.includes('storesearch')) return rep({ items: [{ type: 'app', id: 99, name: 'Nebula Flow' }] });
  return fetchRapide(u);
};
const passeSteam = async (type, parent) => {
  const crees = [];
  memoire.clear();
  globalThis.fetch = steam(type, parent);
  const base = { ...prisma, game: { ...prisma.game, findMany: async () => [], findUnique: async () => null, create: async ({ data }) => { crees.push(data); return { id: 'n', ...data }; } } };
  await ingerer(base, [{ url: 'https://store.steampowered.com/app/11', legende: 'Nebula\n\nJeu mis en avant sur la boutique Steam.', auteur: 'Steam', le: null }], { ANTHROPIC_API_KEY: 'test' });
  return { crees, statut: [...memoire.values()][0]?.statut };
};
const jeuS = await passeSteam(0);
verifie('une page Steam donne exactement ce jeu', jeuS.statut === 'jeux' && jeuS.crees.length === 1 && jeuS.crees[0].steamAppId === '11' && jeuS.crees[0].titre === 'Nebula');
const dlc = await passeSteam(4, 22);
verifie('une page d\'extension donne le jeu dont elle dépend', dlc.crees.length === 1 && dlc.crees[0].steamAppId === '22');
verifie('ni jeu ni extension (console, logiciel) : rien n\'entre', (await passeSteam(10)).statut === 'sans-jeu');
verifie('une page Steam n\'est pas donnée à lire à l\'IA', appelsIA === 0);
verifie('deux titres en chinois n\'ont pas la même clé', cleDe('读博模拟器') !== cleDe('骑士派对') && cleDe('Sekiro™ : É 2') === 'sekiro e 2' && cleDe('1942') === '1942' && cleDe('') === 'sans-titre');
verifie('Steam muet : la page sera relue', (await passeSteam(null)).statut === 'erreur');

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
