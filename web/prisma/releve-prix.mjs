/**
 * Relevé des prix à la main — le même que le cron quotidien.
 * Usage : node --env-file=.env.local prisma/releve-prix.mjs [--go]
 * Sans --go : appelle ITAD et affiche le rapport, n'écrit rien.
 */
import { PrismaClient } from "@prisma/client";
import { releverPrix, SELECT_PRIX } from "../lib/prix.mjs";

const GO = process.argv.includes("--go");
const prisma = new PrismaClient();
const jeux = await prisma.game.findMany({ select: SELECT_PRIX });
const debut = Date.now();
const rapport = await releverPrix(prisma, jeux, process.env, { ecrire: GO });
console.log(GO ? "ÉCRIT" : "ESSAI À BLANC", { ...rapport, duree: `${Math.round((Date.now() - debut) / 1000)} s` });
await prisma.$disconnect();
