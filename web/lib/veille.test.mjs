// Test de « la veille ne propose que du neuf » (base simulée, rien n'est écrit) :
//   npx tsx lib/veille.test.mjs
import { ecarterDeVeille, estNeuf, lireRayonSteam, lireSource, rangerVeille, reconnaitreSource } from './veille.mjs';

let echecs = 0;
const verifie = (nom, ok) => { console.log(`${ok ? '✅' : '❌'} ${nom}`); if (!ok) echecs++; };

const t = (hhmm) => new Date(`2026-12-21T${hhmm}:00Z`);
verifie('fiche créée pendant la passe : neuf', estNeuf(t('06:31'), t('06:32')));
verifie('favori Instagram de 6 h 02, cité à 6 h 31 : déjà connu', !estNeuf(t('06:02'), t('06:31')));
verifie('fiche plus ancienne que la passe : déjà connu', !estNeuf(new Date('2026-11-01'), t('06:32')));

const coop = { modes: { coop: true }, joueursOnlineMax: 4, steamAppId: 1, note: 85 };
const games = [
  { id: 'n', titre: 'Neuf', createdAt: t('06:31'), ...coop },
  { id: 'v', titre: 'Vieux', createdAt: new Date('2026-11-01'), ...coop },
];
const veille = [
  // plus récente en premier : c'est la PREMIÈRE mention qui compte, pas l'ordre reçu
  { url: 'b', auteur: 'Gamekult', statut: 'jeux', jeux: ['Neuf'], traiteLe: new Date('2026-12-28T06:32:00Z') },
  { url: 'a', auteur: 'Splattercat', statut: 'jeux', jeux: ['Neuf', 'Vieux'], traiteLe: t('06:32') },
];
const liste = new Set();
const prisma = {
  veilleSource: { findMany: async () => [{ nom: 'Splattercat' }] },
  veilleItem: {
    findMany: async ({ where, orderBy }) => veille.filter((i) => i.statut === where.statut)
      .map((i) => ({ ...i })).sort((x, y) => (orderBy ? x.traiteLe - y.traiteLe : 0)),
    createMany: async ({ data }) => { const n = data.filter((d) => !veille.some((i) => i.url === d.url)); veille.push(...n); return { count: n.length }; },
  },
  game: { findMany: async ({ where }) => games.filter((g) => (where.id ? where.id.in.includes(g.id) : where.titre.in.includes(g.titre))) },
  list: { findUnique: async () => ({ id: 'L' }) },
  listItem: { createMany: async ({ data }) => { const n = data.filter((d) => !liste.has(d.gameId)); n.forEach((d) => liste.add(d.gameId)); return { count: n.length }; } },
};

await rangerVeille(prisma);
verifie('seul le jeu neuf entre dans Veille', liste.has('n') && !liste.has('v'));

liste.delete('n');
await ecarterDeVeille(prisma, ['n']);
await rangerVeille(prisma);
verifie('un jeu retiré à la main ne revient pas', !liste.has('n'));
verifie('la mémoire des articles reste intacte', veille[1].jeux.join() === 'Neuf,Vieux');

veille.push({ url: 'c', auteur: 'Splattercat', statut: 'jeux', jeux: ['Neuf'], traiteLe: new Date('2027-01-04T06:32:00Z') });
await rangerVeille(prisma);
verifie('même cité par un nouvel article, il ne revient pas', !liste.has('n'));

// supprimé du catalogue, puis recréé par la passe qui lit un nouvel article : fiche neuve, refus intact
games[0] = { ...games[0], id: 'n2', createdAt: new Date('2027-01-11T06:31:00Z') };
veille.splice(0, veille.length, ...veille.filter((i) => i.statut === 'ecarte'), { url: 'd', auteur: 'Splattercat', statut: 'jeux', jeux: ['Neuf'], traiteLe: new Date('2027-01-11T06:32:00Z') });
await rangerVeille(prisma);
verifie('supprimé partout puis recréé par la veille : il ne revient pas', !liste.has('n2'));

// une adresse qui répond 200 avec une page web n'est pas une source saine
const vraiFetch = globalThis.fetch;
const rend = async (corps) => { globalThis.fetch = async () => new Response(corps); return lireSource({ type: 'rss', ref: 'https://exemple.test/feed' }).then((r) => r.length, () => 'erreur'); };
verifie('page web à la place du flux : erreur visible', await rend('<!doctype html><html></html>') === 'erreur');
verifie('flux vide mais valide : pas une erreur', await rend('<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>') === 0);
globalThis.fetch = vraiFetch;

// les sources : ce que je colle dans /admin (aucun appel réseau dans ces cas)
const src = async (t) => { const r = await reconnaitreSource(t).catch((e) => e.message); return r.type ? `${r.type} ${r.ref}` : 'refus'; };
verifie('adresse /channel/UC… → chaîne YouTube', await src('https://www.youtube.com/channel/UC8nZUXCwCTffxthKLtOp6ng/videos') === 'youtube UC8nZUXCwCTffxthKLtOp6ng');
verifie('une vidéo YouTube est refusée', await src('https://www.youtube.com/watch?v=abc') === 'refus');
verifie('une autre adresse → flux RSS', await src('https://www.gamekult.com/feed.xml') === 'rss https://www.gamekult.com/feed.xml');
verifie('un faux youtube.com reste un flux', (await src('https://notyoutube.com/@x')).startsWith('rss '));
verifie('texte ou protocole douteux : refusé', await src('splattercat') === 'refus' && await src('file:///etc/passwd') === 'refus');
const rayon = lireRayonSteam({ top_sellers: { items: [{ id: 1, type: 0, name: 'Jeu' }, { id: 2, type: 1, name: 'Lot' }] } }, 'top_sellers');
verifie('Steam : les jeux seulement, pas les lots', rayon.length === 1 && rayon[0].url.endsWith('/app/1'));

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
