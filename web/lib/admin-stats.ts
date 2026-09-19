import { prisma } from "./prisma";

/**
 * Une fiche « nue » : entrée au catalogue par un import de bibliothèque, jamais enrichie —
 * ni IGDB, ni note, ni genre. Elle a un titre et une vignette, rien pour filtrer.
 */
export const FICHES_NUES = { igdbId: null, note: null, genre: null } as const;

/** Coût IA d'un enrichissement complet (Claude Haiku, ~300 tokens en entrée, ~150 en sortie). */
export const COUT_PAR_JEU_USD = 0.001;

/** au-delà, une fiche est « ancienne » : ses prix et sa note méritent un rafraîchissement */
export const AGE_ANCIENNE_JOURS = 90;
export const limiteAnciennes = () => new Date(Date.now() - AGE_ANCIENNE_JOURS * 86_400_000);

/** L'état du catalogue pour la page /admin — rien n'y est mis en cache, c'est un tableau de bord. */
export async function etatCatalogue() {
  const il_y_a_90_jours = limiteAnciennes();
  const [jeux, nues, anciennes, sansDuree, utilisateurs, listes, possessions] = await Promise.all([
    prisma.game.count(),
    prisma.game.count({ where: FICHES_NUES }),
    prisma.game.count({ where: { updatedAt: { lt: il_y_a_90_jours } } }),
    prisma.game.count({ where: { dureeVie: null, igdbId: { not: null } } }),
    prisma.user.count(),
    prisma.list.count(),
    prisma.ownership.count(),
  ]);
  // la table n'existe qu'une fois la migration Instagram jouée
  const instagram = await prisma.instagramPost
    .groupBy({ by: ["statut"], _count: true })
    .then((rows) => Object.fromEntries(rows.map((r) => [r.statut, r._count])) as Record<string, number>)
    .catch(() => null);
  return { jeux, nues, anciennes, sansDuree, utilisateurs, listes, possessions, instagram };
}
