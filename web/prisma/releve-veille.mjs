/**
 * Relève de veille à la main : lit les chaînes YouTube et les flux RSS (lib/veille.mjs),
 * extrait les jeux, enrichit, range dans « Veille » ce qui me ressemble.
 * Essai à blanc par défaut (lit et montre les jeux trouvés, n'écrit rien) ; --go pour écrire.
 *
 * Usage : node --env-file=.env.local prisma/releve-veille.mjs [--go] [--max 12]
 */
import { PrismaClient } from "@prisma/client";
import { releverVeille, lireSources } from "../lib/veille.mjs";
import { envApis } from "../lib/api-env.mjs";

const GO = process.argv.includes("--go");
const i = process.argv.indexOf("--max");
const max = i > 0 ? +process.argv[i + 1] : 12;
const prisma = new PrismaClient();
const { etat } = await lireSources();
console.table(etat);
const r = await releverVeille(prisma, envApis(), { max, dryRun: !GO, log: console.log });
console.log(GO ? "ÉCRIT" : "ESSAI À BLANC", JSON.stringify({ lus: r.traites, restants: r.restants, ajoutes: r.ajoutes, dejaAuCatalogue: r.dejaAuCatalogue, sansJeu: r.sansJeu, nonReconnus: r.nonReconnus, erreurs: r.erreurs }, null, 1));
await prisma.$disconnect();
