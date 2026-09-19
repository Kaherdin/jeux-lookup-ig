import { createHash } from "node:crypto";

/** empreinte stockée en base à la place du jeton : le lien seul donne accès */
export function empreinte(jeton: string) {
  return createHash("sha256").update(jeton).digest("hex");
}

/** ce qui rend une invitation inutilisable, ou null si elle est bonne */
export function motifInvalide(inv: { revoqueLe: Date | null; expireLe: Date; utilisations: number; maxUtilisations: number }) {
  if (inv.revoqueLe) return "Ce lien a été révoqué.";
  if (inv.expireLe.getTime() <= Date.now()) return "Ce lien a expiré.";
  if (inv.utilisations >= inv.maxUtilisations) return "Ce lien a déjà servi le nombre de fois prévu.";
  return null;
}
