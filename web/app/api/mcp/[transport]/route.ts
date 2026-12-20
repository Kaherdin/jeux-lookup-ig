import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { prisma } from "@/lib/prisma";
import { verifierCleMcp } from "@/lib/mcp-cle";
import { enregistrerOutils, INSTRUCTIONS_MCP } from "@/lib/mcp-outils";

/**
 * Serveur MCP (Streamable HTTP) — adresse : /api/mcp/mcp
 * Clé personnelle (page « Mon compte ») en `Authorization: Bearer jl_…`, ou en
 * `?cle=jl_…` pour les clients qui ne savent pas poser d'en-tête.
 */
const handler = createMcpHandler(
  (server) => enregistrerOutils(server),
  { serverInfo: { name: "jeux-lookup", version: "1.0.0" }, instructions: INSTRUCTIONS_MCP },
  { basePath: "/api/mcp", disableSse: true, maxDuration: 60 },
);

async function verifier(req: Request, bearer?: string) {
  const cle = bearer || new URL(req.url).searchParams.get("cle");
  const userId = verifierCleMcp(cle);
  if (!userId) return undefined;
  // une clé d'un compte supprimé ne vaut plus rien
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return undefined;
  return { token: cle!, clientId: userId, scopes: ["read", "write"], extra: { userId } };
}

const authed = withMcpAuth(handler, verifier, { required: true });

export { authed as GET, authed as POST, authed as DELETE };
export const maxDuration = 60;
