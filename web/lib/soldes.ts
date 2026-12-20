import { prisma } from "@/lib/prisma";

/**
 * Les rabais du jour — partagés par la page /soldes et l'outil MCP `soldes`.
 * Ce que l'utilisateur possède n'y figure jamais, et seuls les prix relevés depuis
 * moins de 3 jours comptent : un « -75 % » de septembre n'est pas une promo.
 */
export type PrixReleve = {
  meilleur?: number; regulier?: number | null; devise?: string; store?: string;
  reducPct?: number; plusBasHisto?: number | null; finPromo?: string | null; url?: string; majLe?: string;
};
export type LigneSolde = { id: string; titre: string; image: string | null; note: number | null; prix: PrixReleve; listes: string[] };

const FRAIS_MS = 3 * 24 * 3600 * 1000;

export async function soldesDuJour(userId: string | null, { rabaisMin = 50, noteMin = 80, max = 40 } = {}) {
  const idsListes = userId
    ? (await prisma.list.findMany({
        where: { filtre: null, OR: [{ ownerId: userId }, { membres: { some: { userId } } }] },
        select: { id: true },
      })).map((l) => l.id)
    : [];

  const rows = await prisma.game.findMany({
    where: { reducPct: { gt: 0 }, ...(userId ? { ownerships: { none: { userId } } } : {}) },
    select: {
      id: true, titre: true, image: true, note: true, prix: true,
      items: { where: { listId: { in: idsListes } }, select: { list: { select: { name: true } } } },
    },
  });

  const maintenant = Date.now();
  const lignes: LigneSolde[] = rows
    .map((g) => ({ id: g.id, titre: g.titre, image: g.image, note: g.note, prix: (g.prix ?? {}) as PrixReleve, listes: g.items.map((i) => i.list.name) }))
    .filter((g) => g.prix.majLe && maintenant - new Date(g.prix.majLe).getTime() < FRAIS_MS && g.prix.meilleur != null);

  const parRabais = (a: LigneSolde, b: LigneSolde) => (b.prix.reducPct ?? 0) - (a.prix.reducPct ?? 0) || (b.note ?? 0) - (a.note ?? 0);
  const dansMesListes = lignes.filter((g) => g.listes.length).sort(parRabais);
  const gros = lignes
    .filter((g) => !g.listes.length && (g.prix.reducPct ?? 0) >= rabaisMin && (g.note ?? 0) >= noteMin)
    .sort(parRabais)
    .slice(0, max);
  const releve = lignes.map((g) => g.prix.majLe!).sort().at(-1) ?? null;
  return { total: lignes.length, dansMesListes, gros, releve };
}
