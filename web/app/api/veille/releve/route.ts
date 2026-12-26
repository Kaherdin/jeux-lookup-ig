import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { invalidateCaches } from "@/lib/store";
import { envApis } from "@/lib/api-env.mjs";
import { releverVeille, SLUG_VEILLE } from "@/lib/veille.mjs";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Relève HEBDOMADAIRE de la veille (le lundi, vercel.json → crons) : chaînes YouTube + flux RSS,
 * 90 vidéos/articles au plus par passe (un appel Claude Haiku chacun, ~15 centimes et ~1 min la passe), rangés dans « Veille »
 * selon mes goûts. Fermée sans CRON_SECRET : chaque passe coûte des appels IA.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, raison: "non autorisé" }, { status: 401 });
  }
  const debut = Date.now();
  try {
    const r = await releverVeille(prisma, envApis(), { max: 90, avant: debut + 240_000 });
    invalidateCaches();
    revalidatePath("/");
    revalidatePath(`/l/${SLUG_VEILLE}`);
    const resume = {
      ok: true,
      sources: r.etat,
      lus: r.traites,
      restants: r.restants,
      ajoutes: r.ajoutes,
      dejaAuCatalogue: r.dejaAuCatalogue.length,
      ranges: r.rangement?.ranges ?? 0,
      nonReconnus: r.nonReconnus,
      erreurs: r.erreurs,
      duree: `${Math.round((Date.now() - debut) / 1000)} s`,
    };
    console.log("[releve-veille]", JSON.stringify(resume));
    return NextResponse.json(resume);
  } catch (e) {
    const raison = e instanceof Error ? e.message : String(e);
    console.error("[releve-veille] échec :", raison);
    return NextResponse.json({ ok: false, raison }, { status: 500 });
  }
}
