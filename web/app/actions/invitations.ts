"use server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { authActionClient } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { getListBySlug, droitsSur, invalidateCaches } from "@/lib/store";
import { empreinte } from "@/lib/invitation";

const ROLE = z.enum(["admin", "membre"]);
const DUREE_JOURS = 7;

async function assertAdministre(slug: string, user: { id: string }) {
  const list = await getListBySlug(slug);
  if (!list) throw new Error("Liste introuvable.");
  if (!(await droitsSur(list, user)).administrer) throw new Error("Seul un admin de la liste peut gérer ses accès.");
  return list;
}

function rafraichir(slug: string) {
  invalidateCaches();
  revalidatePath("/");
  revalidatePath(`/l/${slug}`);
}

/**
 * Crée un lien d'invitation. Le jeton n'est rendu qu'ICI, une seule fois : la base n'en
 * garde que l'empreinte, on ne pourra pas le réafficher — seulement le révoquer.
 * Valable 7 jours et 10 utilisations : de quoi le poster dans le groupe des potes.
 */
export const creerInvitation = authActionClient
  .inputSchema(z.object({ slug: z.string(), role: ROLE.default("membre") }))
  .action(async ({ parsedInput: { slug, role }, ctx }) => {
    const list = await assertAdministre(slug, ctx.user);
    const jeton = randomBytes(24).toString("base64url");
    const inv = await prisma.invitation.create({
      data: {
        jetonHash: empreinte(jeton),
        listId: list.id,
        role,
        creePar: ctx.user.id,
        expireLe: new Date(Date.now() + DUREE_JOURS * 86_400_000),
      },
    });
    revalidatePath(`/l/${slug}`);
    return { jeton, expireLe: inv.expireLe.toISOString(), role };
  });

export const revoquerInvitation = authActionClient
  .inputSchema(z.object({ slug: z.string(), id: z.string() }))
  .action(async ({ parsedInput: { slug, id }, ctx }) => {
    const list = await assertAdministre(slug, ctx.user);
    const r = await prisma.invitation.updateMany({ where: { id, listId: list.id, revoqueLe: null }, data: { revoqueLe: new Date() } });
    if (!r.count) throw new Error("Invitation introuvable ou déjà révoquée.");
    revalidatePath(`/l/${slug}`);
    return { ok: true };
  });

/**
 * Rejoindre une liste avec un lien. Le compteur d'utilisations est pris d'un seul
 * UPDATE conditionnel : deux potes qui cliquent en même temps sur la dernière place ne
 * passent pas tous les deux.
 */
export const accepterInvitation = authActionClient
  .inputSchema(z.object({ jeton: z.string().min(20).max(100) }))
  .action(async ({ parsedInput: { jeton }, ctx }) => {
    const inv = await prisma.invitation.findUnique({ where: { jetonHash: empreinte(jeton) }, include: { list: true } });
    if (!inv) throw new Error("Lien d'invitation inconnu.");
    const d = await droitsSur(inv.list, ctx.user);
    if (d.role) return { slug: inv.list.slug, deja: true };

    const pris = await prisma.invitation.updateMany({
      where: { id: inv.id, revoqueLe: null, expireLe: { gt: new Date() }, utilisations: { lt: inv.maxUtilisations } },
      data: { utilisations: { increment: 1 } },
    });
    if (!pris.count) throw new Error("Ce lien n'est plus valable (expiré, révoqué ou déjà utilisé).");
    await prisma.membre.upsert({
      where: { listId_userId: { listId: inv.listId, userId: ctx.user.id } },
      create: { listId: inv.listId, userId: ctx.user.id, role: inv.role },
      update: {},
    });
    rafraichir(inv.list.slug);
    return { slug: inv.list.slug, deja: false };
  });

/** Passer un membre admin ou membre. Le propriétaire reste admin, quoi qu'on demande. */
export const changerRole = authActionClient
  .inputSchema(z.object({ slug: z.string(), userId: z.string(), role: ROLE }))
  .action(async ({ parsedInput: { slug, userId, role }, ctx }) => {
    const list = await assertAdministre(slug, ctx.user);
    if (userId === list.ownerId) throw new Error("Le propriétaire de la liste reste admin.");
    const r = await prisma.membre.updateMany({ where: { listId: list.id, userId }, data: { role } });
    if (!r.count) throw new Error("Ce compte n'est pas membre de la liste.");
    rafraichir(slug);
    return { ok: true };
  });

/**
 * Retirer quelqu'un d'une liste — un admin le fait pour les autres, chacun peut se
 * retirer lui-même. Effet immédiat : ses droits sont relus à chaque action.
 */
export const retirerMembre = authActionClient
  .inputSchema(z.object({ slug: z.string(), userId: z.string() }))
  .action(async ({ parsedInput: { slug, userId }, ctx }) => {
    const list = userId === ctx.user.id ? await getListBySlug(slug) : await assertAdministre(slug, ctx.user);
    if (!list) throw new Error("Liste introuvable.");
    if (userId === list.ownerId) throw new Error("Le propriétaire ne peut pas être retiré de sa liste.");
    await prisma.membre.deleteMany({ where: { listId: list.id, userId } });
    rafraichir(slug);
    return { ok: true };
  });
