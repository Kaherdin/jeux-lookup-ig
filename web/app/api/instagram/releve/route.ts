import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { invalidateCaches } from "@/lib/store";
import { envApis } from "@/lib/api-env.mjs";
import { compteDeService, exportsInstagram } from "@/lib/drive.mjs";
import { lireExport, dedoublonner } from "@/lib/instagram-export.mjs";
import { ingerer, SLUG_DECOUVERTES } from "@/lib/instagram-ingest.mjs";

// Une passe = quelques appels IA et une série d'enrichissements : il faut de la marge,
// et l'échéance ci-dessous arrête de commencer du travail bien avant la coupure.
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Relève quotidienne des favoris Instagram (vercel.json → crons). Meta dépose un export
 * par semaine dans le Drive ; on relit les trois derniers — ils se recoupent, la mémoire
 * des publications écarte ce qui est déjà fait — et on écoule une dizaine de publications
 * par jour. Le journal Vercel montre le rapport de chaque passe.
 */
export async function GET(req: NextRequest) {
  // Vercel envoie « Bearer <CRON_SECRET> » à ses crons ; sans secret configuré, la route
  // reste fermée plutôt qu'ouverte à qui la découvrirait (chaque passe coûte des appels IA).
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, raison: "non autorisé" }, { status: 401 });
  }
  const sa = compteDeService();
  if (!sa) return NextResponse.json({ ok: false, raison: "GOOGLE_SERVICE_ACCOUNT_JSON absent ou illisible" }, { status: 503 });

  const debut = Date.now();
  try {
    const exports = await exportsInstagram(sa, { max: 3 });
    const posts = dedoublonner(exports.flatMap((e) => lireExport(e.json)));
    const rapport = await ingerer(prisma, posts, envApis(), { max: 10, avant: debut + 200_000 });

    if (rapport.ajoutes.length || rapport.dejaAuCatalogue.length) {
      invalidateCaches();
      revalidatePath("/");
      revalidatePath(`/l/${SLUG_DECOUVERTES}`);
    }
    const resume = {
      ok: true,
      exports: exports.map((e) => e.modifie),
      publications: posts.length,
      lues: rapport.traites,
      restantes: rapport.restants,
      ajoutes: rapport.ajoutes,
      dejaAuCatalogue: rapport.dejaAuCatalogue.length,
      sansJeu: rapport.sansJeu,
      nonReconnus: rapport.nonReconnus,
      erreurs: rapport.erreurs,
      duree: `${Math.round((Date.now() - debut) / 1000)} s`,
    };
    console.log("[releve-instagram]", JSON.stringify(resume));
    return NextResponse.json(resume);
  } catch (e) {
    const raison = e instanceof Error ? e.message : String(e);
    console.error("[releve-instagram] échec :", raison);
    return NextResponse.json({ ok: false, raison }, { status: 500 });
  }
}
