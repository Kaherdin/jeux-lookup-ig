import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { invalidateCaches } from "@/lib/store";
import { envApis } from "@/lib/api-env.mjs";
import { releverPrix, SELECT_PRIX } from "@/lib/prix.mjs";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/**
 * Relevé quotidien des prix (vercel.json → crons). Tout le catalogue en une passe :
 * trois appels ITAD groupés, puis une écriture par jeu relevé — ~15 s pour 800 jeux.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, raison: "non autorisé" }, { status: 401 });
  }
  const debut = Date.now();
  try {
    const jeux = await prisma.game.findMany({ select: SELECT_PRIX });
    const rapport = await releverPrix(prisma, jeux, envApis());
    invalidateCaches();
    revalidatePath("/");
    revalidatePath("/soldes");
    const resume = { ok: true, ...rapport, duree: `${Math.round((Date.now() - debut) / 1000)} s` };
    console.log("[releve-prix]", JSON.stringify(resume));
    return NextResponse.json(resume);
  } catch (e) {
    const raison = e instanceof Error ? e.message : String(e);
    console.error("[releve-prix] échec :", raison);
    return NextResponse.json({ ok: false, raison }, { status: 500 });
  }
}
