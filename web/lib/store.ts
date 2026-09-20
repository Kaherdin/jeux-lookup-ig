import { unstable_cache, revalidateTag } from "next/cache";
import { prisma } from "./prisma";
import { toRow } from "./game-row.mjs";
import { completer } from "./completer.mjs";
import { droits, type Acteur } from "./droits";
import { categorize } from "./categories";

/**
 * Cache de données partagé entre requêtes. Les listes ne changent qu'à un ajout, un
 * rescan ou une suppression : inutile de rejouer les requêtes Postgres à chaque
 * affichage. Un seul jeu d'étiquettes, invalidé en bloc à la moindre écriture —
 * à l'échelle de l'app (quelques utilisateurs, des écritures rares) c'est le bon
 * compromis entre fraîcheur et simplicité.
 */
export const TAGS = { games: "games", lists: "lists" };
export function invalidateCaches() {
  revalidateTag(TAGS.games);
  revalidateTag(TAGS.lists);
}

/**
 * Il n'y a plus de « liste par défaut » : un jeu ajouté entre au CATALOGUE, point.
 * Les listes ne sont que des vues posées dessus.
 */

export type GameInput = Record<string, unknown> & { titre: string };

/**
 * Clé d'identité d'un jeu dans le catalogue. Deux écritures d'un même titre
 * (« Halo: Campaign Evolved », « HALO CAMPAIGN EVOLVED ») pointent la même fiche.
 * Doit rester identique à celle de prisma/migrate-catalogue.mjs.
 */
export function cleDe(titre: string): string {
  return (
    (titre || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[™®©]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim() || "sans-titre"
  );
}

// ─── listes ────────────────────────────────────────────────────────────
// le compteur porte désormais sur les APPARTENANCES, pas sur des jeux possédés
const LIST_COUNT = { _count: { select: { items: true } } } as const;

export const getPublicLists = () =>
  unstable_cache(publicListsQuery, ["publicLists"], { tags: [TAGS.lists, TAGS.games], revalidate: 300 })();

async function publicListsQuery() {
  return prisma.list.findMany({
    where: { isPublic: true },
    orderBy: { createdAt: "asc" },
    include: { ...LIST_COUNT, owner: { select: { name: true } } },
  });
}

export const getUserLists = (ownerId: string) =>
  unstable_cache(() => userListsQuery(ownerId), ["userLists", ownerId], { tags: [TAGS.lists, TAGS.games], revalidate: 300 })();

/** « Mes listes » : celles que je possède ET celles où l'on m'a invité */
async function userListsQuery(ownerId: string) {
  return prisma.list.findMany({
    where: { OR: [{ ownerId }, { membres: { some: { userId: ownerId } } }] },
    orderBy: { createdAt: "asc" },
    include: LIST_COUNT,
  });
}

/** listes qu'un utilisateur voit : les publiques, les siennes, celles dont il est membre */
const visiblesPour = (userId?: string | null) =>
  userId
    ? { OR: [{ isPublic: true }, { ownerId: userId }, { membres: { some: { userId } } }] }
    : { isPublic: true };

/** Les droits d'un utilisateur sur une liste — le rôle de membre ne se lit qu'au besoin. */
export async function droitsSur(list: { id: string; ownerId: string | null }, user: Acteur) {
  const lireRole = user && list.ownerId && list.ownerId !== user.id;
  const m = lireRole
    ? await prisma.membre.findUnique({ where: { listId_userId: { listId: list.id, userId: user.id } }, select: { role: true } })
    : null;
  return droits(list, user, m?.role);
}

/** « Qui a accès » : le propriétaire, les membres, et les liens d'invitation encore bons. */
export async function accesListe(list: { id: string; ownerId: string | null }) {
  const [owner, membres, invitations] = await Promise.all([
    list.ownerId ? prisma.user.findUnique({ where: { id: list.ownerId }, select: { id: true, name: true, email: true } }) : null,
    prisma.membre.findMany({
      where: { listId: list.id, NOT: list.ownerId ? { userId: list.ownerId } : undefined },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { ajouteLe: "asc" },
    }),
    prisma.invitation.findMany({
      where: { listId: list.id, revoqueLe: null, expireLe: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  // un compte Steam n'a qu'une adresse synthétique : ne jamais l'afficher comme un e-mail
  const contact = (email: string) => (email.endsWith("@steam.invalid") ? "compte Steam" : email);
  return {
    personnes: [
      ...(owner ? [{ userId: owner.id, nom: owner.name, contact: contact(owner.email), role: "admin", proprietaire: true }] : []),
      ...membres.map((m) => ({ userId: m.userId, nom: m.user.name, contact: contact(m.user.email), role: m.role, proprietaire: false })),
    ],
    invitations: invitations
      .filter((i) => i.utilisations < i.maxUtilisations)
      .map((i) => ({ id: i.id, role: i.role, expireLe: i.expireLe.toISOString(), utilisations: i.utilisations, max: i.maxUtilisations })),
  };
}
export type AccesListe = Awaited<ReturnType<typeof accesListe>>;

/** Les slugs des listes où l'utilisateur peut retirer des jeux et rescanner. */
export async function slugsGerables(userId: string) {
  const rows = await prisma.list.findMany({
    where: { OR: [{ ownerId: null }, { ownerId: userId }, { membres: { some: { userId } } }] },
    select: { slug: true },
  });
  return rows.map((r) => r.slug);
}

export async function getListBySlug(slug: string) {
  return prisma.list.findUnique({
    where: { slug },
    include: { owner: { select: { id: true, name: true } } },
  });
}

/** Slugs des listes-bibliothèques générées pour un utilisateur (import PSN / Steam). */
export function libSlugs(userId: string) {
  const k = userId.slice(0, 8).toLowerCase();
  return { psn: `ps-${k}`, steam: `steam-${k}` };
}

/**
 * Titres que l'utilisateur POSSÈDE déjà : ceux de ses bibliothèques PSN / Steam
 * importées. Sert à distinguer « je l'ai » de « je le veux » partout dans l'app.
 */
export const getOwnedTitles = (userId: string) =>
  getPossessions(userId).then((rows) => rows.map((r) => r.titre));

/** Ce que l'utilisateur possède, avec la PROVENANCE : sert à filtrer « ma bibliothèque Steam ». */
export const getPossessions = (userId: string) =>
  unstable_cache(() => possessionsQuery(userId), ["possessions", userId], { tags: [TAGS.games], revalidate: 300 })();

async function possessionsQuery(userId: string): Promise<{ titre: string; sources: string[] }[]> {
  const rows = await prisma.ownership.findMany({
    where: { userId },
    select: { sources: true, game: { select: { titre: true } } },
  });
  return rows.map((r) => ({ titre: r.game.titre, sources: r.sources }));
}

/** Marque des jeux comme possédés par un utilisateur, sans écraser les autres sources. */
export async function marquerPossedes(userId: string, gameIds: string[], source: "psn" | "steam") {
  // groupé : une bibliothèque Steam de 1000 jeux, c'était 2000 requêtes à la file
  const actuels = await prisma.ownership.findMany({ where: { userId, gameId: { in: gameIds } } });
  const connus = new Set(actuels.map((o) => o.gameId));
  const nouveaux = gameIds.filter((id) => !connus.has(id));
  if (nouveaux.length) {
    await prisma.ownership.createMany({
      data: nouveaux.map((gameId) => ({ userId, gameId, sources: [source] })),
      skipDuplicates: true,
    });
  }
  const sansSource = actuels.filter((o) => !o.sources.includes(source)).map((o) => o.gameId);
  if (sansSource.length) {
    await prisma.ownership.updateMany({
      where: { userId, gameId: { in: sansSource } },
      data: { sources: { push: source } },
    });
  }
  return nouveaux.length;
}

export async function compterPossessions(userId: string, source?: "psn" | "steam") {
  return prisma.ownership.count({ where: { userId, ...(source ? { sources: { has: source } } : {}) } });
}

/** Toutes les listes visibles par quelqu'un : les publiques + les siennes. */
export const getVisibleLists = (userId?: string | null) =>
  unstable_cache(() => visibleListsQuery(userId), ["visibleLists", userId ?? "anon"],
    { tags: [TAGS.lists, TAGS.games], revalidate: 300 })();

async function visibleListsQuery(userId?: string | null) {
  return prisma.list.findMany({
    where: visiblesPour(userId),
    orderBy: { createdAt: "asc" },
    include: LIST_COUNT,
  });
}

export async function createList(data: {
  name: string;
  slug: string;
  description?: string | null;
  isPublic?: boolean;
  ownerId?: string | null;
  filtre?: string | null;
}) {
  return prisma.list.create({ data });
}

// ─── jeux ──────────────────────────────────────────────────────────────
/**
 * Colonnes servies au TABLEAU. Les captures (10 URLs par jeu), la description et
 * les champs qui ne vivent que dans la fiche restent en base : sur 500 jeux ils
 * pesaient l'essentiel de la charge utile envoyée au navigateur à chaque affichage.
 * La description est bien lue ici, mais pour classer le jeu — elle n'est pas renvoyée.
 */
const LIST_SELECT = {
  id: true, titre: true, image: true, genre: true, univers: true, themes: true, description: true,
  plateformes: true, trailer: true, trailerYoutube: true, sortieISO: true, sortiePrec: true,
  dispo: true, gratuit: true, gratuitMention: true, bonPlan: true, bienNote: true, comingSoon: true,
  prix: true, prixSteam: true, prixPsn: true, reducPct: true, note: true, noteSource: true, metacritic: true,
  steamPct: true, steamAvis: true, joueursSteam: true, igdbVotes: true,
  modes: true, modesDetail: true, nbJoueurs: true, nbJoueursMax: true, joueursLocalMax: true,
  joueursOnlineMax: true, envergure: true, dureeVie: true,
  urlSteam: true, urlPsn: true, urlStore: true, ajouteLe: true, createdAt: true,
} as const;

const ORDRE = [{ bienNote: "desc" as const }, { note: "desc" as const }, { titre: "asc" as const }];

type Brut = { description: string | null; createdAt: Date; ajouteLe: string | null;
  genre: string | null; themes: string | null; univers: string | null };

/** met en forme une ligne du catalogue : familles calculées ici, pas à chaque rendu client */
function habiller<T extends Brut>({ description, createdAt, ...g }: T) {
  return {
    ...g,
    cats: categorize({ genre: g.genre, themes: g.themes, univers: g.univers, description }),
    ajouteLe: g.ajouteLe || createdAt.toISOString().slice(0, 10),
  };
}

/** Le CATALOGUE entier — c'est la vue « tous les jeux », sans passer par les listes. */
async function catalogueQuery() {
  const rows = await prisma.game.findMany({ select: LIST_SELECT, orderBy: ORDRE });
  return rows.map(habiller);
}

export function getCatalogue() {
  return unstable_cache(catalogueQuery, ["catalogue"], { tags: [TAGS.games], revalidate: 300 })();
}

/** Les jeux d'UNE liste, via ses appartenances. */
async function gamesQuery(listId: string) {
  const rows = await prisma.game.findMany({
    where: { items: { some: { listId } } },
    select: LIST_SELECT,
    orderBy: ORDRE,
  });
  return rows.map(habiller);
}

export function getGames(listId: string) {
  // 5 min de filet : les scripts (reenrich.mjs, seed) écrivent en base sans passer par
  // l'app et ne peuvent donc pas invalider les étiquettes.
  return unstable_cache(() => gamesQuery(listId), ["games", listId], { tags: [TAGS.games], revalidate: 300 })();
}

/** Les jeux appartenant à AU MOINS UNE des listes données, dédoublonnés par construction. */
async function gamesMultiQuery(listIds: string[]) {
  const rows = await prisma.game.findMany({
    where: { items: { some: { listId: { in: listIds } } } },
    select: LIST_SELECT,
    orderBy: ORDRE,
  });
  return rows.map(habiller);
}

/**
 * « Mes jeux » : ceux de mes listes ET ceux que je possède (Steam, PlayStation). Une
 * bibliothèque importée n'est dans aucune liste — sans ce OU, elle restait invisible ici
 * alors que c'est précisément ce qu'on vient chercher.
 */
async function gamesMineQuery(userId: string, listIds: string[]) {
  const rows = await prisma.game.findMany({
    where: { OR: [{ items: { some: { listId: { in: listIds } } } }, { ownerships: { some: { userId } } }] },
    select: LIST_SELECT,
    orderBy: ORDRE,
  });
  return rows.map(habiller);
}

export function getGamesMine(userId: string, listIds: string[]) {
  const cle = [userId, ...[...listIds].sort()].join(",");
  return unstable_cache(() => gamesMineQuery(userId, listIds), ["gamesMine", cle],
    { tags: [TAGS.games], revalidate: 300 })();
}

export function getGamesByLists(listIds: string[]) {
  const cle = [...listIds].sort().join(",");
  return unstable_cache(() => gamesMultiQuery(listIds), ["gamesMulti", cle],
    { tags: [TAGS.games], revalidate: 300 })();
}

/** Les listes visibles qui contiennent déjà ce jeu. */
export async function getListsContaining(gameId: string, userId?: string | null) {
  const rows = await prisma.listItem.findMany({
    where: {
      gameId,
      list: visiblesPour(userId),
    },
    select: { list: { select: { slug: true, name: true } } },
    orderBy: { list: { createdAt: "asc" } },
  });
  return rows.map((r) => r.list);
}

/** la fiche complète d'un jeu — captures, description, crédits : chargée à la demande */
export async function getGameFull(id: string) {
  return prisma.game.findUnique({ where: { id } });
}

/** un jeu du catalogue par son titre (insensible à la casse et aux accents) */
export async function getGameByTitre(titre: string) {
  return prisma.game.findUnique({ where: { cle: cleDe(titre) } });
}

/** tous les titres du catalogue — sert à marquer les doublons quand on ajoute sans liste */
export async function getTitresCatalogue() {
  const rows = await prisma.game.findMany({ select: { titre: true } });
  return rows.map((r) => r.titre);
}

/** titres déjà présents dans une liste — sert à marquer les doublons dans la preview */
export async function getTitles(listId: string) {
  const rows = await prisma.listItem.findMany({
    where: { listId },
    select: { game: { select: { titre: true } } },
  });
  return rows.map((r) => r.game.titre);
}

export async function gameExists(listId: string, titre: string) {
  const n = await prisma.listItem.count({ where: { listId, game: { cle: cleDe(titre) } } });
  return n > 0;
}

/**
 * Écrit un jeu dans le CATALOGUE (création ou mise à jour de la fiche existante) et,
 * si une liste est fournie, l'y rattache. Un rescan met donc à jour la fiche vue par
 * toutes les listes — c'est tout l'intérêt du catalogue.
 */
export async function upsertGame(listId: string | null, g: GameInput) {
  const data = { ...toRow(g), cle: cleDe(g.titre) };
  const jeu = await prisma.game.upsert({
    where: { cle: data.cle },
    create: data,
    update: data,
  });
  if (listId) {
    await prisma.listItem.upsert({
      where: { listId_gameId: { listId, gameId: jeu.id } },
      create: { listId, gameId: jeu.id },
      update: {},
    });
  }
  return jeu;
}

/** Retire un jeu d'une liste. La fiche reste au catalogue (les autres listes la gardent). */
export async function removeFromList(listId: string, gameId: string) {
  const res = await prisma.listItem.deleteMany({ where: { listId, gameId } });
  return res.count > 0;
}

/** Supprime un jeu du catalogue, donc de toutes les listes (cascade). */
export async function deleteGameEverywhere(gameId: string) {
  const res = await prisma.game.deleteMany({ where: { id: gameId } });
  return res.count > 0;
}

/** Rattache des jeux du catalogue à une liste. Renvoie le nombre de NOUVELLES entrées. */
export async function linkGames(listId: string, gameIds: string[]) {
  if (!gameIds.length) return 0;
  const res = await prisma.listItem.createMany({
    data: gameIds.map((gameId) => ({ listId, gameId })),
    skipDuplicates: true,
  });
  return res.count;
}

/**
 * Ajoute des jeux enrichis : chacun entre au catalogue (ou y met à jour sa fiche),
 * puis est rattaché à la liste. Renvoie le nombre de jeux NOUVEAUX dans cette liste.
 */
/**
 * Verse une BIBLIOTHÈQUE (Steam, PlayStation) au catalogue et renvoie les identifiants.
 * Un jeu inconnu y entre tel quel ; une fiche existante n'est que complétée — jamais
 * écrasée (voir completer.mjs : une bibliothèque vidait les fiches enrichies).
 */
export async function upsertCatalogue(list: GameInput[]): Promise<string[]> {
  const parCle = new Map(list.filter((g) => g.titre).map((g) => [cleDe(g.titre), { ...toRow(g), cle: cleDe(g.titre) }]));
  const cles = [...parCle.keys()];
  if (!cles.length) return [];

  const existants = await prisma.game.findMany({ where: { cle: { in: cles } } });
  const connus = new Map(existants.map((g) => [g.cle, g]));

  const nouveaux = cles.filter((c) => !connus.has(c)).map((c) => parCle.get(c)!);
  // skipDuplicates : un import concurrent qui crée la même fiche entre-temps n'est pas une erreur
  if (nouveaux.length) await prisma.game.createMany({ data: nouveaux, skipDuplicates: true });

  for (const g of existants) {
    const maj = completer(g, parCle.get(g.cle)!);
    if (Object.keys(maj).length) await prisma.game.update({ where: { id: g.id }, data: maj });
  }

  const ids = await prisma.game.findMany({ where: { cle: { in: cles } }, select: { id: true, cle: true } });
  const parId = new Map(ids.map((r) => [r.cle, r.id]));
  return cles.map((c) => parId.get(c)).filter((id): id is string => !!id);
}

export async function createGames(listId: string | null, list: GameInput[]) {
  const valides = list.filter((g) => g.titre);
  if (!valides.length) return 0;
  // dédoublonne l'entrée elle-même : deux lignes du même jeu dans un même lot
  const parCle = new Map(valides.map((g) => [cleDe(g.titre), g]));
  const ids: string[] = [];
  for (const [cle, g] of parCle) {
    const data = { ...toRow(g), cle };
    const jeu = await prisma.game.upsert({ where: { cle }, create: data, update: data });
    ids.push(jeu.id);
  }
  // sans liste cible, les jeux entrent au catalogue et c'est tout
  return listId ? linkGames(listId, ids) : ids.length;
}
