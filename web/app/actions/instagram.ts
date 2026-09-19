"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { authActionClient } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { invalidateCaches } from "@/lib/store";
import { allow } from "@/lib/ratelimit";
import { estAdmin } from "@/lib/admin";
import { envApis } from "@/lib/api-env.mjs";
import { urlInstagram } from "@/lib/instagram-export.mjs";
import { ingerer, SLUG_DECOUVERTES } from "@/lib/instagram-ingest.mjs";

const POST = z.object({
  url: z.string().max(300),
  legende: z.string().max(8000),
  auteur: z.string().max(100).nullable(),
  le: z.string().max(40).nullable(),
});

/**
 * Import manuel d'un export Instagram (saved_posts.json, lu dans le navigateur). Une passe
 * courte par appel — quelques publications, 40 s au plus — et le navigateur rappelle tant
 * qu'il en reste : une page Vercel coupe à 60 s, un export entier n'y tiendrait pas.
 *
 * Réservé aux admins : ce sont MES favoris, versés dans MA liste Découvertes, et chaque
 * publication coûte un appel IA.
 */
export const importerInstagram = authActionClient
  .inputSchema(z.object({ posts: z.array(POST).min(1).max(60) }))
  .action(async ({ parsedInput: { posts }, ctx }) => {
    if (!estAdmin(ctx.user)) throw new Error("L'import Instagram est réservé aux admins.");
    if (!(await allow("enrich", `u:${ctx.user.id}`))) throw new Error("Import limité — patiente une minute.");

    const propres = posts.flatMap((p) => {
      const url = urlInstagram(p.url);
      return url ? [{ ...p, url }] : [];
    });
    const rapport = await ingerer(prisma, propres, envApis(), { max: 6, avant: Date.now() + 40_000 });

    if (rapport.ajoutes.length || rapport.dejaAuCatalogue.length) {
      invalidateCaches();
      revalidatePath("/");
      revalidatePath(`/l/${SLUG_DECOUVERTES}`);
    }
    return {
      lues: rapport.traites,
      dejaTraites: rapport.dejaTraites,
      restantes: rapport.restants,
      ajoutes: rapport.ajoutes,
      dejaAuCatalogue: rapport.dejaAuCatalogue,
      sansJeu: rapport.sansJeu,
      nonReconnus: rapport.nonReconnus,
      erreurs: rapport.erreurs,
    };
  });
