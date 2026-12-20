/**
 * Décembre 2026 : fusion des listes héritées et listes multijoueur.
 *
 *   Fun coop          → fusionnée dans 🎉 Fun à 4, puis supprimée
 *   Couch Multi / Coop → fusionnée dans 🛋️ Coop PS5 coloc, puis supprimée
 *   Adventure Coop    → renommée 🗺️ Coop aventure (son contenu ne change pas)
 *   💻 PC en LAN       — multijoueur fun à 4 sur PC, en LAN ou en ligne
 *   🎮 Multi fun PS5   — multijoueur fun à 4 sur PlayStation
 *
 * Essai à blanc par défaut ; --go pour écrire. Les fiches du catalogue ne sont jamais
 * touchées : supprimer une liste ne supprime que ses appartenances.
 *
 * Usage : npx tsx --env-file=.env.local prisma/listes-multi.ts [--go]
 */
import { PrismaClient } from "@prisma/client";
import { proposer } from "../lib/selection";
import { categorize } from "../lib/categories";
import { CRITERES_VIDES, type Criteres } from "../lib/quiz";
import type { Game } from "../lib/types";

const GO = process.argv.includes("--go");
const TAILLE = 15;
const prisma = new PrismaClient();

type Jeu = Game & { id: string; note?: number | null; joueursOnlineMax?: number | null; modesDetail?: Record<string, unknown> | null };
type Cible = { slug: string; name: string; description: string; criteres: Criteres; garder?: (g: Jeu) => boolean; aussi?: string[] };

const FUSIONS = [
  { de: "fun-coop", vers: "fun-a-4" },
  { de: "couch-multi-coop", vers: "coop-ps5-coloc" },
];
const RENOMMER = { slug: "adventure-coop", name: "🗺️ Coop aventure", description: "Des aventures à vivre à plusieurs, en coop, sur la durée." };

const note = (g: Jeu) => g.note ?? (g as { metacritic?: number | null }).metacritic ?? 0;
const CIBLES: Cible[] = [
  {
    slug: "pc-lan",
    name: "💻 PC en LAN",
    description: "Multijoueur fun à 4 sur PC, chacun son écran : en LAN ou en ligne avec les potes.",
    criteres: { ...CRITERES_VIDES, joueurs: 4, local: false, plateforme: "pc", familles: ["fun", "action", "sport"], ecarterPossedes: false },
    garder: (g) => note(g) >= 75 && !/role-playing|rpg/i.test(g.genre ?? "") && !(g.plateformes ?? []).every((x) => !/pc|windows|steam/i.test(x))
      && (!!g.modesDetail?.coopLan || !!g.modesDetail?.pvpLan || (g.joueursOnlineMax ?? 0) >= 4),
    // les classiques de LAN de ma bibliothèque Steam : importés sans enrichissement (pas de note,
    // pas de modes), le moteur ne peut pas les trouver seul — choisis à la main
    aussi: ["Left 4 Dead 2", "Deep Rock Galactic", "Killing Floor 2", "Unreal Tournament 2004", "Team Fortress 2",
      "Counter-Strike 2", "Magicka", "Castle Crashers", "Gang Beasts", "Broforce", "Helldivers 2", "Orcs Must Die! 3",
      "Don't Starve Together", "PAYDAY 2", "Warhammer: End Times - Vermintide"],
  },
  {
    slug: "multi-fun-ps5",
    name: "🎮 Multi fun PS5",
    description: "Sur la PS5, à plusieurs, pour rire : party games, versus et coop déjantée.",
    criteres: { ...CRITERES_VIDES, joueurs: 4, plateforme: "playstation", familles: ["fun", "sport"], ecarterPossedes: false },
    garder: (g) => note(g) >= 75,
  },
];

const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
if (!user) throw new Error("Aucun utilisateur en base.");
console.log(GO ? "ÉCRITURE\n" : "ESSAI À BLANC\n");

// 1. fusions
for (const f of FUSIONS) {
  const de = await prisma.list.findUnique({ where: { slug: f.de }, include: { items: { include: { game: { select: { titre: true } } } } } });
  const vers = await prisma.list.findUnique({ where: { slug: f.vers }, include: { items: { select: { gameId: true } } } });
  if (!de || !vers) { console.log(`· ${f.de} → ${f.vers} : déjà fait ou absent`); continue; }
  const deja = new Set(vers.items.map((i) => i.gameId));
  const neufs = de.items.filter((i) => !deja.has(i.gameId));
  console.log(`── ${de.name} → ${vers.name} : ${neufs.length} jeux ajoutés (${de.items.length - neufs.length} déjà là)`);
  console.log("   " + neufs.map((i) => i.game.titre).join(", "));
  if (GO) {
    await prisma.listItem.createMany({ data: neufs.map((i) => ({ listId: vers.id, gameId: i.gameId })), skipDuplicates: true });
    await prisma.list.delete({ where: { id: de.id } });
  }
}

// 2. renommage
console.log(`\n── ${RENOMMER.slug} renommée « ${RENOMMER.name} »`);
if (GO) await prisma.list.updateMany({ where: { slug: RENOMMER.slug }, data: { name: RENOMMER.name, description: RENOMMER.description } });

// 3. nouvelles listes
const rows = await prisma.game.findMany();
const jeux = rows.map((g) => ({ ...g, cats: categorize({ genre: g.genre, themes: g.themes, univers: g.univers, description: g.description }) })) as unknown as Game[];
const possedes = new Set((await prisma.ownership.findMany({ where: { userId: user.id }, select: { gameId: true } })).map((o) => o.gameId));
let graine = 42;
const alea = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);

for (const c of CIBLES) {
  const file = proposer(jeux, c.criteres, { taille: 80, alea })
    .filter((p) => !p.surprise)
    .filter((p) => !c.garder || c.garder(p.jeu as Jeu))
    .slice(0, TAILLE);
  const enPlus = c.aussi ? (jeux as Jeu[]).filter((g) => c.aussi!.includes(g.titre) && !file.some((p) => (p.jeu as Jeu).id === g.id)) : [];
  for (const g of enPlus) file.push({ jeu: g, score: 0, raisons: ["choisi à la main"], surprise: false } as unknown as (typeof file)[number]);
  console.log(`\n── ${c.name} (${file.length} candidats)`);
  for (const p of file) {
    const g = p.jeu as Jeu;
    console.log(`  ${possedes.has(g.id) ? "✔" : " "} ${g.titre} · ${g.sortieISO?.slice(0, 4) ?? "?"} · ⭐${note(g) || "—"} · ${g.nbJoueurs ?? "?"} j.`);
  }
  if (!GO) continue;
  const liste = (await prisma.list.findUnique({ where: { slug: c.slug } }))
    ?? (await prisma.list.create({ data: { slug: c.slug, name: c.name, description: c.description, ownerId: user.id, isPublic: true } }));
  const r = await prisma.listItem.createMany({ data: file.map((p) => ({ listId: liste.id, gameId: (p.jeu as Jeu).id })), skipDuplicates: true });
  console.log(`  → ${r.count} ajoutés à /l/${liste.slug}`);
}
if (!GO) console.log("\nRien n'a été écrit. Relancer avec --go.");
await prisma.$disconnect();
