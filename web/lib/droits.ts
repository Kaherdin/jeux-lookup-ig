/**
 * Qui peut faire quoi sur une liste. Logique PURE — la lecture du rôle en base vit dans
 * store.ts (droitsSur) — pour qu'elle se teste sans base (lib/droits.test.mjs).
 *
 * Trois étages :
 *  - membre : ajouter des jeux, en retirer de la liste, rescanner ;
 *  - admin  : en plus, inviter, changer les rôles, retirer quelqu'un ;
 *  - propriétaire : admin d'office, et seul à pouvoir supprimer la liste.
 * Supprimer un jeu du CATALOGUE n'est pas un droit de liste : c'est lib/admin.ts.
 *
 * Une liste SANS propriétaire reste collaborative, exactement comme avant : tout le monde
 * y ajoute, un compte suffit pour y retirer, et personne ne l'administre.
 */
export type Role = "admin" | "membre";
export type Acteur = { id: string } | null | undefined;

export function roleEffectif(list: { ownerId: string | null }, user: Acteur, roleMembre?: string | null): Role | null {
  if (!user) return null;
  if (list.ownerId === user.id) return "admin";
  return roleMembre === "admin" || roleMembre === "membre" ? roleMembre : null;
}

export function droits(list: { ownerId: string | null }, user: Acteur, roleMembre?: string | null) {
  const role = roleEffectif(list, user, roleMembre);
  const collaborative = list.ownerId === null;
  return {
    role,
    ajouter: collaborative || role !== null,
    gerer: !!user && (collaborative || role !== null),
    administrer: !collaborative && role === "admin",
    supprimer: !!user && list.ownerId === user.id,
  };
}
export type Droits = ReturnType<typeof droits>;
