/**
 * Fusionne un compte créé par « Se connecter avec Steam » dans un compte existant.
 *
 * Pourquoi : se CONNECTER avec Steam crée un compte neuf (Steam ne donne pas d'e-mail),
 * alors que LIER Steam depuis « Mon compte » rattache au compte déjà là. Quand on s'est
 * trompé de porte, on se retrouve avec ses listes d'un côté et sa bibliothèque de l'autre.
 *
 * Ce script déplace vers le compte cible : la liaison Steam (ligne `account` + steamId),
 * les possessions, les listes possédées et les appartenances — puis supprime le compte en
 * double. Les possessions déjà présentes des deux côtés sont fusionnées (sources réunies).
 *
 * Usage, depuis web/ :
 *   node prisma/fusionner-comptes.mjs <email-cible> <email-source>          # montre le plan
 *   node prisma/fusionner-comptes.mjs <email-cible> <email-source> --go     # exécute
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

for (const f of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(new URL(`../${f}`, import.meta.url), "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*)\s*$/);
      if (m) process.env[m[1]] ??= m[2].trim().replace(/^["']|["']$/g, "");
    }
  } catch { /* absent */ }
}

const [cibleEmail, sourceEmail] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const GO = process.argv.includes("--go");
if (!cibleEmail || !sourceEmail) {
  console.error("Usage : node prisma/fusionner-comptes.mjs <email-cible> <email-source> [--go]");
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url: process.env.POSTGRES_URL } } });

const cible = await prisma.user.findUnique({ where: { email: cibleEmail } });
const source = await prisma.user.findUnique({ where: { email: sourceEmail } });
if (!cible || !source) {
  console.error(`Compte introuvable : ${!cible ? cibleEmail : sourceEmail}`);
  process.exit(1);
}
if (cible.id === source.id) { console.error("Même compte des deux côtés."); process.exit(1); }
if (cible.steamId && source.steamId && cible.steamId !== source.steamId) {
  console.error(`La cible a déjà un autre Steam lié (${cible.steamId}) — fusion refusée.`);
  process.exit(1);
}

const [possessions, listes, membres, comptes] = await Promise.all([
  prisma.ownership.findMany({ where: { userId: source.id } }),
  prisma.list.count({ where: { ownerId: source.id } }),
  prisma.membre.count({ where: { userId: source.id } }),
  prisma.account.findMany({ where: { userId: source.id }, select: { id: true, providerId: true } }),
]);
const dejaCible = new Set((await prisma.ownership.findMany({ where: { userId: cible.id }, select: { gameId: true } })).map((o) => o.gameId));
const aDeplacer = possessions.filter((o) => !dejaCible.has(o.gameId));
const aFusionner = possessions.filter((o) => dejaCible.has(o.gameId));

console.log(`De   : ${source.email} (${source.name}) · steamId=${source.steamId ?? "—"}`);
console.log(`Vers : ${cible.email} (${cible.name}) · steamId=${cible.steamId ?? "—"}`);
console.log(`   ${aDeplacer.length} possession(s) déplacée(s), ${aFusionner.length} fusionnée(s)`);
console.log(`   ${listes} liste(s), ${membres} appartenance(s), ${comptes.length} méthode(s) de connexion : ${comptes.map((c) => c.providerId).join(", ") || "—"}`);
console.log(`   le compte ${source.email} sera SUPPRIMÉ`);

if (!GO) {
  console.log("\nEssai à blanc — rien n'a été écrit. Ajoute --go pour exécuter.");
  await prisma.$disconnect();
  process.exit(0);
}

await prisma.$transaction(async (tx) => {
  // la liaison Steam : ligne `account` (providerId "steam") + le raccourci user.steamId
  await tx.account.updateMany({ where: { userId: source.id }, data: { userId: cible.id } });
  if (source.steamId) {
    await tx.user.update({ where: { id: source.id }, data: { steamId: null } });
    await tx.user.update({ where: { id: cible.id }, data: { steamId: source.steamId } });
  }
  for (const o of aFusionner) {
    const actuel = await tx.ownership.findUnique({ where: { userId_gameId: { userId: cible.id, gameId: o.gameId } } });
    await tx.ownership.update({
      where: { userId_gameId: { userId: cible.id, gameId: o.gameId } },
      data: { sources: [...new Set([...(actuel?.sources ?? []), ...o.sources])] },
    });
  }
  await tx.ownership.deleteMany({ where: { userId: source.id, gameId: { in: aFusionner.map((o) => o.gameId) } } });
  await tx.ownership.updateMany({ where: { userId: source.id }, data: { userId: cible.id } });
  await tx.list.updateMany({ where: { ownerId: source.id }, data: { ownerId: cible.id } });
  // une appartenance déjà présente sur la cible ferait doublon de clé : on ne garde que les nouvelles
  const dejaMembre = new Set((await tx.membre.findMany({ where: { userId: cible.id }, select: { listId: true } })).map((m) => m.listId));
  const aMigrer = (await tx.membre.findMany({ where: { userId: source.id } })).filter((m) => !dejaMembre.has(m.listId));
  if (aMigrer.length) await tx.membre.createMany({ data: aMigrer.map((m) => ({ listId: m.listId, userId: cible.id, role: m.role })), skipDuplicates: true });
  await tx.membre.deleteMany({ where: { userId: source.id } });
  await tx.session.deleteMany({ where: { userId: source.id } });
  await tx.user.delete({ where: { id: source.id } });
});

const final = await prisma.user.findUnique({
  where: { id: cible.id },
  select: { email: true, steamId: true, accounts: { select: { providerId: true } }, _count: { select: { ownerships: true, lists: true } } },
});
console.log(`\n✅ ${final.email} · steamId=${final.steamId} · connexions : ${final.accounts.map((a) => a.providerId).join(", ")} · ${final._count.ownerships} possessions · ${final._count.lists} listes`);
await prisma.$disconnect();
