import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { prisma } from "@/lib/prisma";
import { getCatalogue, getGames, getListBySlug, droitsSur, linkGames, invalidateCaches, cleDe, getPossessions } from "@/lib/store";
import { famillesPlateformes, PLATEFORMES } from "@/lib/categories";
import { soldesDuJour } from "@/lib/soldes";
import { slugifyTitle } from "@/lib/utils";
import { allow } from "@/lib/ratelimit";
import type { Game } from "@/lib/types";

/**
 * Les outils du serveur MCP de jeux-lookup. Ils lisent les MÊMES données que l'UI
 * (catalogue en cache, listes, droits) ; la seule écriture est ajouter_a_liste, qui
 * ne fait que relier des fiches DÉJÀ au catalogue à une liste qu'on a le droit d'enrichir.
 */
export const INSTRUCTIONS_MCP = `jeux-lookup : le catalogue de jeux vidéo d'un joueur (≈800 jeux enrichis : note, prix en CHF, plateformes, joueurs, coop canapé), ses listes et les soldes du jour.
- chercher_jeux pour toute question « quel jeu… » : filtre plateforme, joueurs, coop, canapé, prix, note. Écarte d'office ce que le joueur possède seulement si pasPossedes=true.
- mes_listes puis voir_liste pour ses listes ; ajouter_a_liste pour y mettre des jeux du catalogue (rien n'est créé hors catalogue).
- soldes pour les promos du jour.
Chaque jeu renvoyé porte le lien de sa fiche : cite-le.`;

const BASE = (process.env.BETTER_AUTH_URL || "https://jeux-lookup-ig.vercel.app").replace(/\/$/, "");
const fiche = (titre: string) => `${BASE}/jeu/${slugifyTitle(titre)}`;

const prixDe = (g: Game) => g.prix?.meilleur ?? g.prixSteam ?? g.prixPsn?.prix ?? null;
const noteDe = (g: Game) => g.note ?? g.metacritic ?? null;
const canape = (g: Game) => {
  const d = (g.modesDetail ?? {}) as Record<string, boolean>;
  return !!(d.coopCouch || d.pvpCouch || d.splitscreen) || (g.joueursLocalMax ?? 0) >= 2;
};

/** Une ligne lisible par un modèle : tout ce qu'il faut pour recommander, rien de plus. */
function ligne(g: Game, possede?: boolean) {
  const p = prixDe(g);
  const prix = g.gratuit ? "gratuit" : p != null ? `${p} ${g.prix?.devise ?? "CHF"}${g.reducPct ? ` (-${g.reducPct} %${g.prix?.store ? ` ${g.prix.store}` : ""})` : ""}` : "prix inconnu";
  const joueurs = [g.nbJoueurs, g.joueursLocalMax ? `${g.joueursLocalMax} en local` : null].filter(Boolean).join(", ");
  const modes = [g.modes?.solo && "solo", g.modes?.coop && "coop", g.modes?.pvp && "pvp", canape(g) && "canapé"].filter(Boolean).join("/");
  return [
    `**${g.titre}**`,
    noteDe(g) != null ? `⭐ ${noteDe(g)}` : null,
    prix,
    famillesPlateformes(g.plateformes).join(", ") || null,
    modes || null,
    joueurs || null,
    g.dureeVie ? `durée ${g.dureeVie}` : null,
    g.genre,
    possede ? "✔ déjà possédé" : null,
    fiche(g.titre),
  ].filter(Boolean).join(" · ");
}

type Extra = { authInfo?: { extra?: Record<string, unknown> } };
function userIdDe(extra: Extra): string {
  const id = extra.authInfo?.extra?.userId;
  if (typeof id !== "string") throw new Error("clé MCP manquante");
  return id;
}
const texte = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

async function garde(userId: string) {
  if (!(await allow("general", `mcp:${userId}`))) throw new Error("Trop de requêtes : réessaie dans une minute.");
}

export function enregistrerOutils(server: McpServer) {
  server.registerTool(
    "chercher_jeux",
    {
      title: "Chercher des jeux",
      description: "Cherche dans le catalogue du joueur. Tous les filtres sont facultatifs et se cumulent. Renvoie les meilleurs jeux (note d'abord) avec prix CHF, plateformes, modes et lien de fiche.",
      inputSchema: {
        texte: z.string().optional().describe("mot du titre, du genre ou de l'univers (« roguelike », « zelda »)"),
        plateforme: z.enum(PLATEFORMES.map((p) => p.key) as [string, ...string[]]).optional().describe("famille de machine"),
        joueurs: z.number().int().min(1).max(16).optional().describe("nombre de joueurs à faire jouer ensemble"),
        coop: z.boolean().optional().describe("seulement les jeux coopératifs"),
        canape: z.boolean().optional().describe("seulement jouable à plusieurs sur le même écran"),
        prixMax: z.number().min(0).optional().describe("prix maximum en CHF"),
        gratuit: z.boolean().optional(),
        enPromo: z.boolean().optional().describe("seulement les jeux en réduction aujourd'hui"),
        noteMin: z.number().int().min(0).max(100).optional(),
        pasPossedes: z.boolean().optional().describe("écarter ce que le joueur possède déjà"),
        tri: z.enum(["note", "prix", "reduction", "recent"]).optional(),
        limite: z.number().int().min(1).max(50).optional().describe("défaut 15"),
      },
    },
    async (a, extra) => {
      const userId = userIdDe(extra as Extra);
      await garde(userId);
      const [rows, possessions] = await Promise.all([getCatalogue(), getPossessions(userId)]);
      const jeux = rows as unknown as Game[];
      const owned = new Set(possessions.map((p) => p.titre.toLowerCase()));
      const q = a.texte?.toLowerCase().trim();
      const res = jeux.filter((g) => {
        if (q && ![g.titre, g.genre, g.univers, g.themes].some((s) => s?.toLowerCase().includes(q))) return false;
        if (a.plateforme && !famillesPlateformes(g.plateformes).includes(a.plateforme)) return false;
        if (a.joueurs && a.joueurs > 1) {
          const max = a.canape ? g.joueursLocalMax : Math.max(g.nbJoueursMax ?? 0, g.joueursLocalMax ?? 0);
          if ((max ?? 0) < a.joueurs) return false;
        }
        if (a.coop && !g.modes?.coop) return false;
        if (a.canape && !canape(g)) return false;
        const p = prixDe(g);
        if (a.prixMax != null && !g.gratuit && (p == null || p > a.prixMax)) return false;
        if (a.gratuit && !g.gratuit) return false;
        if (a.enPromo && !(g.reducPct > 0)) return false;
        if (a.noteMin != null && (noteDe(g) ?? 0) < a.noteMin) return false;
        if (a.pasPossedes && owned.has(g.titre.toLowerCase())) return false;
        return true;
      });
      const tri = a.tri ?? "note";
      res.sort((x, y) =>
        tri === "prix" ? (prixDe(x) ?? 1e9) - (prixDe(y) ?? 1e9)
        : tri === "reduction" ? y.reducPct - x.reducPct
        : tri === "recent" ? (y.sortieISO ?? "").localeCompare(x.sortieISO ?? "")
        : (noteDe(y) ?? 0) - (noteDe(x) ?? 0));
      const n = a.limite ?? 15;
      if (!res.length) return texte("Aucun jeu du catalogue ne correspond. Relâche un filtre (prix, note, joueurs).");
      return texte(`${res.length} jeux correspondent${res.length > n ? `, voici les ${n} premiers (tri : ${tri})` : ""} :\n` +
        res.slice(0, n).map((g) => `- ${ligne(g, owned.has(g.titre.toLowerCase()))}`).join("\n"));
    },
  );

  server.registerTool(
    "mes_listes",
    {
      title: "Mes listes",
      description: "Les listes du joueur (les siennes et celles où il est invité), avec leur slug et leur nombre de jeux.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async (_a, extra) => {
      const userId = userIdDe(extra as Extra);
      const listes = await prisma.list.findMany({
        where: { OR: [{ ownerId: userId }, { membres: { some: { userId } } }] },
        orderBy: { createdAt: "asc" },
        select: { slug: true, name: true, description: true, filtre: true, ownerId: true, _count: { select: { items: true } } },
      });
      if (!listes.length) return texte("Aucune liste.");
      return texte(listes.map((l) =>
        `- **${l.name}** (slug \`${l.slug}\`) · ${l.filtre ? "liste-filtre, se remplit seule" : `${l._count.items} jeux`}${l.ownerId === userId ? "" : " · partagée avec moi"}${l.description ? ` — ${l.description}` : ""} · ${BASE}/l/${l.slug}`,
      ).join("\n"));
    },
  );

  server.registerTool(
    "voir_liste",
    {
      title: "Voir une liste",
      description: "Les jeux d'une liste, par son slug (voir mes_listes).",
      inputSchema: { slug: z.string().describe("slug de la liste") },
      annotations: { readOnlyHint: true },
    },
    async ({ slug }, extra) => {
      const userId = userIdDe(extra as Extra);
      const list = await getListBySlug(slug);
      if (!list) return texte(`Pas de liste « ${slug} ». Appelle mes_listes pour les slugs.`);
      const membre = list.ownerId !== userId && !list.isPublic
        ? await prisma.membre.findUnique({ where: { listId_userId: { listId: list.id, userId } } })
        : true;
      if (!membre) return texte("Cette liste est privée.");
      if (list.filtre) return texte(`« ${list.name} » est une liste-filtre : ses jeux sont calculés. Utilise chercher_jeux avec des critères équivalents.`);
      const [rows, possessions] = await Promise.all([getGames(list.id), getPossessions(userId)]);
      const jeux = rows as unknown as Game[];
      const owned = new Set(possessions.map((p) => p.titre.toLowerCase()));
      jeux.sort((x, y) => (noteDe(y) ?? 0) - (noteDe(x) ?? 0));
      return texte(`**${list.name}** — ${jeux.length} jeux · ${BASE}/l/${list.slug}\n` +
        jeux.map((g) => `- ${ligne(g, owned.has(g.titre.toLowerCase()))}`).join("\n"));
    },
  );

  server.registerTool(
    "ajouter_a_liste",
    {
      title: "Ajouter à une liste",
      description: "Ajoute des jeux DU CATALOGUE à une liste du joueur, par titre exact (tel que renvoyé par chercher_jeux). Un titre inconnu du catalogue est signalé, jamais créé.",
      inputSchema: {
        slug: z.string().describe("slug de la liste (voir mes_listes)"),
        titres: z.array(z.string()).min(1).max(30),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async ({ slug, titres }, extra) => {
      const userId = userIdDe(extra as Extra);
      await garde(userId);
      const list = await getListBySlug(slug);
      if (!list) return texte(`Pas de liste « ${slug} ». Appelle mes_listes pour les slugs.`);
      if (list.filtre) return texte("Une liste-filtre se remplit seule : on n'y ajoute rien à la main.");
      const d = await droitsSur(list, { id: userId });
      if (!d.ajouter) return texte("Tu n'as pas le droit d'ajouter des jeux à cette liste.");
      const fiches = await prisma.game.findMany({ where: { cle: { in: titres.map(cleDe) } }, select: { id: true, titre: true, cle: true } });
      const parCle = new Map(fiches.map((f) => [f.cle, f]));
      const trouves = titres.map((t) => parCle.get(cleDe(t))).filter((f): f is NonNullable<typeof f> => !!f);
      const absents = titres.filter((t) => !parCle.has(cleDe(t)));
      const deja = new Set((await prisma.listItem.findMany({ where: { listId: list.id, gameId: { in: trouves.map((f) => f.id) } }, select: { gameId: true } })).map((i) => i.gameId));
      const nouveaux = trouves.filter((f) => !deja.has(f.id));
      if (nouveaux.length) {
        await linkGames(list.id, nouveaux.map((f) => f.id));
        invalidateCaches();
      }
      return texte([
        nouveaux.length ? `Ajoutés à « ${list.name} » : ${nouveaux.map((f) => f.titre).join(", ")}.` : `Rien de nouveau dans « ${list.name} ».`,
        deja.size ? `Déjà dedans : ${trouves.filter((f) => deja.has(f.id)).map((f) => f.titre).join(", ")}.` : null,
        absents.length ? `Pas au catalogue (non ajoutés) : ${absents.join(", ")}. Le joueur peut les ajouter depuis l'app.` : null,
        `${BASE}/l/${list.slug}`,
      ].filter(Boolean).join("\n"));
    },
  );

  server.registerTool(
    "soldes",
    {
      title: "Soldes du jour",
      description: "Les promos du jour : d'abord les jeux des listes du joueur, puis les gros rabais sur des jeux bien notés. Prix en CHF, jeux possédés exclus.",
      inputSchema: {
        rabaisMin: z.number().int().min(1).max(99).optional().describe("pour les gros rabais, défaut 50"),
        noteMin: z.number().int().min(0).max(100).optional().describe("défaut 80"),
        limite: z.number().int().min(1).max(50).optional().describe("défaut 15"),
      },
      annotations: { readOnlyHint: true },
    },
    async (a, extra) => {
      const userId = userIdDe(extra as Extra);
      const s = await soldesDuJour(userId, { rabaisMin: a.rabaisMin, noteMin: a.noteMin, max: a.limite ?? 15 });
      const l = (g: (typeof s.gros)[number]) =>
        `- **${g.titre}** · ${g.prix.meilleur} ${g.prix.devise ?? "CHF"} (-${g.prix.reducPct} % sur ${g.prix.store})` +
        `${g.prix.plusBasHisto != null && g.prix.meilleur! <= g.prix.plusBasHisto ? " · 🔥 plus bas historique" : ""}` +
        `${g.prix.finPromo ? ` · jusqu'au ${g.prix.finPromo.slice(0, 10)}` : ""}${g.note ? ` · ⭐ ${g.note}` : ""}` +
        `${g.listes.length ? ` · dans ${g.listes.join(", ")}` : ""} · ${fiche(g.titre)}`;
      return texte([
        `${s.total} jeux en promo${s.releve ? ` (prix relevés le ${s.releve.slice(0, 10)})` : ""} · ${BASE}/soldes`,
        `\nDans mes listes (${s.dansMesListes.length}) :`,
        ...(s.dansMesListes.length ? s.dansMesListes.slice(0, a.limite ?? 15).map(l) : ["- aucun aujourd'hui"]),
        `\nGros rabais bien notés (${s.gros.length}) :`,
        ...(s.gros.length ? s.gros.map(l) : ["- aucun sous ces seuils"]),
      ].join("\n"));
    },
  );
}
