"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { authActionClient } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { invalidateCaches } from "@/lib/store";
import { allow } from "@/lib/ratelimit";
import { assertAdmin } from "@/lib/admin";
import { envApis } from "@/lib/api-env.mjs";
import { enrichGame } from "@/lib/enrich.mjs";
import { toRow, recPourRescan } from "@/lib/game-row.mjs";
import { rafraichir } from "@/lib/completer.mjs";
import { FICHES_NUES, limiteAnciennes } from "@/lib/admin-stats";
import { diagnostiquer } from "@/lib/diagnostics.mjs";

/**
 * Teste pour de vrai chaque accès d'API (Steam, IGDB, ITAD, YouTube, Drive, IA, Upstash).
 * Réservé aux admins : les réponses disent ce qui est configuré côté serveur.
 */
export const verifierAcces = authActionClient
  .inputSchema(z.object({}))
  .action(async ({ ctx }) => {
    assertAdmin(ctx.user);
    if (!(await allow("enrich", `u:${ctx.user.id}`))) throw new Error("Trop de vérifications d'affilée — patiente une minute.");
    return { services: await diagnostiquer(envApis()) };
  });

/** jeux enrichis par appel : 4 en parallèle, ~20 s — large marge sous la coupure de 60 s */
const TAILLE_LOT = 8;
const CONC = 4;

/**
 * Enrichit le catalogue PAR LOTS, depuis /admin. Le navigateur rappelle tant qu'il reste
 * du travail : 500 fiches, c'est un quart d'heure d'appels d'API — aucune fonction Vercel
 * ne tient ça d'un bloc, et IGDB n'accepte que 4 requêtes par seconde.
 *
 * - « nues » : fiches sans IGDB, sans note, sans genre (imports de bibliothèque) ;
 * - « anciennes » : les fiches les moins récemment mises à jour (prix et notes bougent).
 * `depuis` = début de la session : chaque fiche n'est tentée qu'une fois par session, même
 * introuvable — sinon le lot suivant reprendrait éternellement les mêmes.
 * `sansIA` : pas d'appel à Claude (durée de vie, envergure, studio restent vides) — gratuit.
 */
export const enrichirLot = authActionClient
  .inputSchema(z.object({
    cible: z.enum(["nues", "anciennes"]),
    sansIA: z.boolean(),
    depuis: z.string().datetime(),
  }))
  .action(async ({ parsedInput: { cible, sansIA, depuis }, ctx }) => {
    assertAdmin(ctx.user);
    if (!(await allow("enrich", `u:${ctx.user.id}`))) throw new Error("Trop de lots d'affilée — patiente une minute.");

    const where = cible === "nues"
      ? { updatedAt: { lt: new Date(depuis) }, ...FICHES_NUES }
      // une fiche rafraîchie dans ce lot passe sous la limite des 90 jours et sort de la file
      : { updatedAt: { lt: limiteAnciennes() } };
    const [jeux, total] = await Promise.all([
      prisma.game.findMany({ where, orderBy: { updatedAt: "asc" }, take: TAILLE_LOT }),
      prisma.game.count({ where }),
    ]);
    const env = sansIA ? { ...envApis(), ANTHROPIC_API_KEY: undefined, OPENAI_API_KEY: undefined } : envApis();

    const enrichis: string[] = [];
    const introuvables: string[] = [];
    let curseur = 0;
    await Promise.all(Array.from({ length: Math.min(CONC, jeux.length) }, async () => {
      while (curseur < jeux.length) {
        const g = jeux[curseur++];
        const e = await enrichGame(recPourRescan(g), env).catch(() => null);
        // rien trouvé ni sur Steam ni sur IGDB : on n'écrit rien (écraser une fiche avec du
        // vide serait pire que ne pas la toucher), on la repousse juste en fin de file
        if (e && (e.igdbId || e.steamAppId)) {
          await prisma.game.update({ where: { id: g.id }, data: rafraichir(g, toRow(e)) });
          enrichis.push(g.titre);
        } else {
          await prisma.game.update({ where: { id: g.id }, data: { updatedAt: new Date() } });
          introuvables.push(g.titre);
        }
      }
    }));

    if (enrichis.length) {
      invalidateCaches();
      revalidatePath("/");
    }
    return { enrichis, introuvables, restants: Math.max(0, total - jeux.length) };
  });
