// Test de « la veille ne propose que du neuf » (base simulée, rien n'est écrit) :
//   npx tsx lib/veille.test.mjs
import { ecarterDeVeille, estNeuf, rangerVeille } from './veille.mjs';

let echecs = 0;
const verifie = (nom, ok) => { console.log(`${ok ? '✅' : '❌'} ${nom}`); if (!ok) echecs++; };

const t = (hhmm) => new Date(`2026-12-21T${hhmm}:00Z`);
verifie('fiche créée pendant la passe : neuf', estNeuf(t('06:31'), t('06:32')));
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
  veilleItem: {
    findMany: async ({ where, orderBy }) => veille
      .filter((i) => (where.statut ? i.statut === where.statut : i.jeux.some((j) => where.jeux.hasSome.includes(j))))
      .map((i) => ({ ...i })).sort((x, y) => (orderBy ? x.traiteLe - y.traiteLe : 0)),
    update: async ({ where, data }) => Object.assign(veille.find((i) => i.url === where.url), data),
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
verifie('les autres jeux du même article restent en mémoire', veille[1].jeux.join() === 'Vieux');

veille.push({ url: 'c', auteur: 'Splattercat', statut: 'jeux', jeux: ['Neuf'], traiteLe: new Date('2027-01-04T06:32:00Z') });
await rangerVeille(prisma);
verifie('même cité par un nouvel article, il ne revient pas', !liste.has('n'));

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
