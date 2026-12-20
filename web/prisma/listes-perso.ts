/**
 * Mes 3 listes perso, pré-remplies par le moteur de « Trouve-moi un jeu ».
 *
 *   Solo sympa       — un joueur, bien noté, court à moyen
 *   Coop PS5 coloc   — PlayStation, à deux sur le même écran, en coop
 *   Fun à 4          — quatre sur le même écran, party / fun / sport
 *
 * Les jeux déjà possédés NE sont PAS écartés : ce sont souvent les meilleurs
 * candidats (« on l'a déjà, on lance »). Ils sont marqués ✔ dans l'essai à blanc.
 * Une liste déjà présente (même slug) n'est pas recréée : on y AJOUTE les candidats
 * manquants, on n'en retire jamais rien — le tri, c'est moi qui le fais dans l'app.
 *
 * Usage : npx tsx --env-file=.env.local prisma/listes-perso.ts [--go]
 */
import { PrismaClient } from "@prisma/client";
import { proposer } from "../lib/selection";
import { categorize } from "../lib/categories";
import { CRITERES_VIDES, type Criteres } from "../lib/quiz";
import type { Game } from "../lib/types";

const GO = process.argv.includes("--go");
const TAILLE = 15;
const prisma = new PrismaClient();

type Jeu = Game & { id: string; note?: number | null; joueursLocalMax?: number | null; modesDetail?: Record<string, unknown> | null };
type Cible = { slug: string; name: string; description: string; criteres: Criteres; noteMin?: number; exclure?: (g: Jeu) => boolean };

const CIBLES: Cible[] = [
  {
    slug: "solo-sympa",
    name: "🎯 Solo sympa",
    description: "Des jeux solo bien notés, courts à moyens, à lancer un soir seul.",
    criteres: { ...CRITERES_VIDES, joueurs: 1, dureeMax: 25, ecarterPossedes: false },
    noteMin: 80,
    // un party game se joue « en solo » sur le papier, pas en vrai : on écarte ce qui vise 3 joueurs et plus
    exclure: (g) => (g.joueursLocalMax ?? 0) >= 3 || (g.cats ?? []).includes("fun"),
  },
  {
    slug: "coop-ps5-coloc",
    name: "🛋️ Coop PS5 coloc",
    description: "À deux sur la PS5, même canapé, ensemble contre le jeu.",
    criteres: { ...CRITERES_VIDES, joueurs: 2, ensemble: "coop", local: true, plateforme: "playstation", ecarterPossedes: false },
    // Steam dit explicitement « pas de coop canapé » : inutile pour un soir à deux sur la PS5
    exclure: (g) => g.modesDetail?.coopCouch === false,
  },
  {
    slug: "fun-a-4",
    name: "🎉 Fun à 4",
    description: "Quatre manettes, parties courtes, rires garantis avec les potes.",
    criteres: { ...CRITERES_VIDES, joueurs: 4, local: true, familles: ["fun", "sport"], ecarterPossedes: false },
  },
];

const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
if (!user) throw new Error("Aucun utilisateur en base.");

const rows = await prisma.game.findMany();
const jeux = rows.map((g) => ({
  ...g,
  cats: categorize({ genre: g.genre, themes: g.themes, univers: g.univers, description: g.description }),
})) as unknown as Game[];

const possedes = new Set(
  (await prisma.ownership.findMany({ where: { userId: user.id }, select: { gameId: true } })).map((o) => o.gameId),
);

// ordre reproductible : l'essai à blanc et le --go doivent retenir les mêmes jeux
let graine = 42;
const alea = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);

console.log(`${GO ? "ÉCRITURE" : "ESSAI À BLANC"} — utilisateur ${user.name ?? user.email}, ${jeux.length} jeux\n`);

for (const c of CIBLES) {
  const file = proposer(jeux, c.criteres, { taille: 60, alea })
    .filter((p) => !p.surprise)
    .filter((p) => c.noteMin == null || ((p.jeu as Jeu).note ?? 0) >= c.noteMin)
    .filter((p) => !c.exclure?.(p.jeu as Jeu))
    .slice(0, TAILLE);

  console.log(`── ${c.name} (${file.length} candidats)`);
  for (const p of file) {
    const g = p.jeu as Jeu;
    const marque = possedes.has(g.id) ? "✔" : " ";
    console.log(`  ${marque} ${String(p.score).padStart(3)}  ${g.titre}  · note ${g.note ?? "—"} · local ${g.joueursLocalMax ?? "?"} · ${p.raisons.join(", ")}`);
  }

  if (!GO) { console.log(); continue; }

  const liste =
    (await prisma.list.findUnique({ where: { slug: c.slug } })) ??
    (await prisma.list.create({
      data: { slug: c.slug, name: c.name, description: c.description, ownerId: user.id, isPublic: true },
    }));
  const r = await prisma.listItem.createMany({
    data: file.map((p) => ({ listId: liste.id, gameId: (p.jeu as Jeu).id })),
    skipDuplicates: true,
  });
  console.log(`  → ${r.count} jeu(x) ajouté(s) à /l/${liste.slug}\n`);
}

if (!GO) console.log("Rien n'a été écrit. Relancer avec --go pour créer les listes.");
await prisma.$disconnect();
