import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Clé personnelle du serveur MCP : `jl_<userId>.<signature>`.
 *
 * Rien n'est stocké : la signature est un HMAC de l'id du compte par le secret de
 * l'app. La page « Mon compte » la recalcule pour l'afficher, la route MCP la recalcule
 * pour la vérifier. Pour révoquer TOUTES les clés d'un coup, changer MCP_CLE_SEL
 * (variable facultative) suffit — les anciennes ne correspondent plus.
 */
function secret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET absent");
  return `${s}:mcp:${process.env.MCP_CLE_SEL ?? "v1"}`;
}

const signer = (userId: string) => createHmac("sha256", secret()).update(userId).digest("base64url").slice(0, 32);

export function cleMcp(userId: string): string {
  return `jl_${userId}.${signer(userId)}`;
}

/** L'id du compte si la clé est bonne, sinon null. */
export function verifierCleMcp(cle: string | null | undefined): string | null {
  const m = (cle ?? "").trim().match(/^jl_([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{32})$/);
  if (!m) return null;
  const attendu = Buffer.from(signer(m[1]));
  const recu = Buffer.from(m[2]);
  return attendu.length === recu.length && timingSafeEqual(attendu, recu) ? m[1] : null;
}
