/**
 * Administrateurs du CATALOGUE : les seuls à pouvoir supprimer une fiche partout (donc de
 * toutes les listes à la fois). Gérer une liste ne suffit pas — un pote invité gère ses
 * listes, il ne doit pas pouvoir effacer le travail de tout le monde.
 *
 * La liste vit dans ADMIN_EMAILS (séparés par des virgules). Absente, personne n'est admin :
 * la suppression globale est fermée plutôt qu'ouverte à tous. L'e-mail suffit comme preuve
 * parce que le compte existe déjà (unicité) et que Google fournit des e-mails vérifiés ;
 * les comptes Steam reçoivent un e-mail synthétique qui ne peut pas y figurer.
 */
export function estAdmin(user: { email?: string | null } | null | undefined): boolean {
  const email = user?.email?.trim().toLowerCase();
  if (!email) return false;
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(email);
}

export function assertAdmin(user: { email?: string | null } | null | undefined) {
  if (!estAdmin(user)) throw new Error("Seul un administrateur peut supprimer un jeu du catalogue.");
}
