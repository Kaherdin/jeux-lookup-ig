/**
 * Rattrapage des favoris Instagram : lit des exports (fichiers locaux ou Drive) et verse
 * les jeux trouvés dans « Découvertes ». Même moteur que la relève planifiée
 * (lib/instagram-ingest.mjs) — ce script ne sert qu'à traiter d'un coup ce qu'une passe
 * quotidienne mettrait des jours à écouler.
 *
 * Usage, depuis web/ :
 *   node prisma/ingest-instagram.mjs a.json b.json            essai à blanc : les jeux trouvés, rien d'écrit
 *   node prisma/ingest-instagram.mjs a.json --go [--max 60]   écrit (catalogue + Découvertes + mémoire)
 *   node prisma/ingest-instagram.mjs --drive [--depuis 2026-07-20] [--fichiers 12] [--go]
 *   node prisma/ingest-instagram.mjs --historique --go        range les jeux déjà venus d'Instagram
 *
 * Sans --go, rien n'est écrit — ni en base ni ailleurs — mais les légendes passent bien
 * par l'IA : l'essai à blanc coûte un appel par publication.
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { lireExport, dedoublonner } from "../lib/instagram-export.mjs";
import { ingerer, rattacherHistorique } from "../lib/instagram-ingest.mjs";
import { compteDeService, exportsInstagram } from "../lib/drive.mjs";
import { envApis } from "../lib/api-env.mjs";

for (const f of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(new URL(`../${f}`, import.meta.url), "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*)\s*$/);
      if (m) process.env[m[1]] ??= m[2].trim().replace(/^["']|["']$/g, "");
    }
  } catch { /* absent */ }
}

const args = process.argv.slice(2);
const GO = args.includes("--go");
const opt = (nom, defaut) => {
  const i = args.indexOf(`--${nom}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : defaut;
};
const fichiers = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--") && ["max", "depuis", "fichiers"].includes(args[i - 1].slice(2))));

const prisma = new PrismaClient({ datasources: { db: { url: process.env.POSTGRES_URL } } });

try {
  if (args.includes("--historique")) {
    if (!GO) {
      const n = await prisma.game.count({ where: { reel: { contains: "instagram.com" } } });
      console.log(`${n} jeux venus d'Instagram seraient rangés dans Découvertes. Ajoute --go pour le faire.`);
    } else {
      console.log(`✅ ${await rattacherHistorique(prisma)} jeux rangés dans Découvertes.`);
    }
  }

  const exports = [];
  for (const f of fichiers) exports.push({ source: f, json: JSON.parse(readFileSync(f, "utf8")) });
  if (args.includes("--drive")) {
    const sa = compteDeService();
    if (!sa) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON absent ou illisible.");
    const depuis = opt("depuis", null);
    for (const e of await exportsInstagram(sa, { depuis: depuis ? new Date(depuis).toISOString() : null, max: +opt("fichiers", 12) })) {
      exports.push({ source: `drive:${e.modifie.slice(0, 10)}`, json: e.json });
    }
  }
  if (exports.length) {
    const posts = dedoublonner(exports.flatMap((e) => lireExport(e.json)));
    console.log(`${exports.length} export(s) · ${posts.length} publications distinctes${GO ? "" : " · ESSAI À BLANC"}`);
    const rapport = await ingerer(prisma, posts, envApis(), {
      max: +opt("max", GO ? 60 : 30),
      dryRun: !GO,
      log: (m) => console.log(`   ${m}`),
    });
    console.log(`\n${rapport.traites} lues · ${rapport.dejaTraites} déjà traitées · ${rapport.restants} restantes`);
    console.log(`   🎮 nouveaux au catalogue : ${rapport.ajoutes.length}${rapport.ajoutes.length ? ` — ${rapport.ajoutes.join(", ")}` : ""}`);
    console.log(`   📚 déjà au catalogue, rangés dans Découvertes : ${rapport.dejaAuCatalogue.length}`);
    console.log(`   · sans jeu : ${rapport.sansJeu} · non reconnus : ${rapport.nonReconnus.length}${rapport.nonReconnus.length ? ` (${rapport.nonReconnus.join(", ")})` : ""} · erreurs IA : ${rapport.erreurs}`);
    if (rapport.restants) console.log(`   → relance pour les ${rapport.restants} restantes.`);
  } else if (!args.includes("--historique")) {
    console.log("Rien à lire : donne des fichiers saved_posts.json, ou --drive.");
  }
} finally {
  await prisma.$disconnect();
}
