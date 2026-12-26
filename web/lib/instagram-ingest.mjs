/**
 * Ingestion des favoris Instagram : de la légende d'une publication aux fiches enrichies,
 * rangées dans la liste « Découvertes ».
 *
 * Un seul chemin pour trois portes d'entrée — le script de rattrapage, l'import manuel
 * d'un fichier dans l'app, la relève planifiée qui lit le Drive. Le client Prisma est
 * passé en paramètre : les scripts n'ont pas le client de l'app (lib/prisma.ts vit dans
 * Next), et ce module ne doit rien savoir des caches de pages — c'est à l'appelant de
 * les invalider.
 *
 * Les favoris vont DIRECTEMENT dans Découvertes, sans file de validation : ce sont des
 * publications que j'ai choisi de garder, un signal bien plus fort qu'une chaîne de veille.
 */
import { llmExtractGamesFromPost, detectMany, instagramGames, jeuDePageSteam, steamAppIdsFrom, hasLLM } from "./enrich.mjs";
import { toRow } from "./game-row.mjs";
import { completer } from "./completer.mjs";
import { codeInstagram } from "./instagram-export.mjs";
import { cleDe } from "../prisma/catalogue.mjs";

export const SLUG_DECOUVERTES = "decouvertes";
/** au-delà, une publication qui fait échouer l'IA est abandonnée plutôt que repayée chaque jour */
const MAX_TENTATIVES = 3;
/** detectMany refuse plus de 40 titres d'un coup (garde-fou de l'ajout manuel) */
const PAQUET = 40;

/** La liste « Découvertes », créée au besoin — au nom du premier admin, sinon collaborative. */
export async function listeDecouvertes(prisma) {
  const l = await prisma.list.findUnique({ where: { slug: SLUG_DECOUVERTES } });
  if (l) return l;
  const email = (process.env.ADMIN_EMAILS || "").split(",")[0]?.trim().toLowerCase();
  const owner = email ? await prisma.user.findUnique({ where: { email }, select: { id: true } }) : null;
  return prisma.list.create({
    data: {
      name: "Découvertes",
      slug: SLUG_DECOUVERTES,
      description: "Jeux repérés dans mes favoris Instagram, enrichis automatiquement.",
      isPublic: true,
      ownerId: owner?.id ?? null,
    },
  });
}

/**
 * Range dans Découvertes tous les jeux déjà venus d'Instagram avant l'ingestion (les 87 du
 * CSV de juillet) : ils portent le lien de leur publication dans `reel`. Idempotent.
 */
export async function rattacherHistorique(prisma) {
  const liste = await listeDecouvertes(prisma);
  const jeux = await prisma.game.findMany({ where: { reel: { contains: "instagram.com" } }, select: { id: true } });
  if (!jeux.length) return 0;
  const r = await prisma.listItem.createMany({
    data: jeux.map((g) => ({ listId: liste.id, gameId: g.id })),
    skipDuplicates: true,
  });
  return r.count;
}

/** la mémoire des publications — absente tant que la migration n'est pas jouée (essai à blanc) */
async function lireMemoire(prisma, urls, dryRun, memoire) {
  try {
    return await prisma[memoire].findMany({
      where: { url: { in: urls } },
      select: { url: true, statut: true, tentatives: true },
    });
  } catch (e) {
    if (dryRun) return [];
    throw e;
  }
}

async function memoriser(prisma, p, statut, jeux, memoire = "instagramPost") {
  const data = { auteur: p.auteur, legende: p.legende?.slice(0, 4000) || null, sauveLe: p.le ? new Date(p.le) : null, statut, jeux };
  await prisma[memoire].upsert({
    where: { url: p.url },
    create: { url: p.url, ...data },
    update: { ...data, traiteLe: new Date(), ...(statut === "erreur" ? { tentatives: { increment: 1 } } : {}) },
  });
}

/**
 * @param {import("@prisma/client").PrismaClient} prisma
 * @param {{ url: string, legende: string, auteur: string | null, le: string | null }[]} posts sortie de lireExport()
 * @param {Record<string, string | undefined>} env clés des APIs (voir lib/api-env.ts)
 * @param {{ max?: number, avant?: number, dryRun?: boolean, log?: (m: string) => void }} [opts]
 *   max : publications lues par passe (chaque lecture = un appel IA facturé) ;
 *   avant : échéance (Date.now()) au-delà de laquelle on ne commence plus rien — une
 *   fonction Vercel a une durée bornée, ce qui n'est pas fait sera repris à la passe suivante ;
 *   dryRun : lit les légendes et montre les jeux trouvés, sans rien enrichir ni écrire.
 */
/*   memoire / liste / source / garder : la veille (lib/veille.mjs) passe par ce même moteur,
 *   avec sa propre table de mémoire, sa liste, et un filtre de goût sur les fiches enrichies
 *   (garder(fiche) → false : le jeu entre au catalogue, mais pas dans la liste).
 */
export async function ingerer(prisma, posts, env, {
  max = 15, avant = Infinity, dryRun = false, log = () => {},
  memoire: table = "instagramPost", liste: maListe = listeDecouvertes, source = "publication Instagram", garder = () => true,
} = {}) {
  if (!hasLLM(env)) throw new Error("Aucune clé IA (ANTHROPIC_API_KEY ou OPENAI_API_KEY) : les légendes ne peuvent pas être lues.");

  const rapport = {
    lus: posts.length, dejaTraites: 0, traites: 0, restants: 0,
    ajoutes: [], dejaAuCatalogue: [], sansJeu: 0, nonReconnus: [], erreurs: 0,
    /** détail par publication — utile à l'essai à blanc et au journal de la relève */
    detail: [],
  };
  if (!posts.length) return rapport;

  // 1. ce qui reste à faire : ni déjà lu, ni déjà au catalogue par l'ancien chemin (CSV)
  const memoire = new Map((await lireMemoire(prisma, posts.map((p) => p.url), dryRun, table)).map((r) => [r.url, r]));
  const anciens = await prisma.game.findMany({ where: { reel: { contains: "instagram.com" } }, select: { id: true, reel: true, titre: true } });
  const parCode = new Map();
  for (const g of anciens) {
    const c = codeInstagram(g.reel);
    if (c) parCode.set(c, [...(parCode.get(c) ?? []), g]);
  }

  const aFaire = [];
  const connus = [];
  for (const p of posts) {
    const m = memoire.get(p.url);
    if (m && (m.statut !== "erreur" || m.tentatives >= MAX_TENTATIVES)) { rapport.dejaTraites++; continue; }
    const jeux = parCode.get(codeInstagram(p.url));
    if (jeux?.length && !m) connus.push({ p, jeux });
    else aFaire.push(p);
  }
  const lot = aFaire.slice(0, max);
  rapport.restants = aFaire.length - lot.length;

  // 2. les légendes → des titres (un appel IA par publication, 4 en parallèle ; aucun pour une page Steam)
  const extraits = [];
  let curseur = 0;
  await Promise.all(Array.from({ length: Math.min(4, lot.length) }, async () => {
    while (curseur < lot.length && Date.now() < avant) {
      const p = lot[curseur++];
      let titres = null;
      if (steamAppIdsFrom(p.url).length) {
        titres = await jeuDePageSteam(p.url);
      } else if (p.legende) {
        titres = await llmExtractGamesFromPost({ titre: "", texte: p.legende, source }, env, { strict: true }).catch(() => null);
      } else {
        // ancien format d'export : pas de légende, on la relit sur la publication
        const r = await instagramGames(p.url, env).catch(() => null);
        if (r?.caption) p.legende = r.caption;
        titres = r && !r.error ? r.games : null;
      }
      extraits.push({ p, titres });
      log(`${titres === null ? "⚠️" : titres.length ? "🎮" : "·"} @${p.auteur ?? "?"} ${titres?.join(", ") || (titres ? "aucun jeu" : "pas de réponse")}`);
    }
  }));
  rapport.restants += lot.length - extraits.length;

  if (dryRun) {
    for (const { p, titres } of extraits) {
      rapport.detail.push({ url: p.url, auteur: p.auteur, titres });
      if (titres === null) rapport.erreurs++;
      else if (!titres.length) rapport.sansJeu++;
    }
    rapport.traites = extraits.length;
    rapport.dejaAuCatalogue = connus.flatMap((c) => c.jeux.map((j) => j.titre));
    return rapport;
  }

  // 3. les titres → des fiches enrichies (le même moteur que l'ajout manuel)
  // un titre cité par plusieurs publications n'est résolu qu'une fois, puis rendu à CHACUNE
  const postsDe = new Map();
  for (const { p, titres } of extraits) for (const q of titres ?? []) {
    const k = q.trim().toLowerCase();
    if (!postsDe.has(k)) postsDe.set(k, { q, urls: new Set() });
    postsDe.get(k).urls.add(p.url);
  }
  const items = [...postsDe.values()].map(({ q, urls }) => ({ q, reel: [...urls][0] }));
  const catalogue = (await prisma.game.findMany({ select: { titre: true } })).map((g) => g.titre);
  const resolus = [];
  // échéance atteinte : ces publications restent hors mémoire, la passe suivante les relira
  const aRelire = new Set();
  for (let i = 0; i < items.length; i += PAQUET) {
    if (Date.now() >= avant) {
      for (const { q } of items.slice(i)) for (const u of postsDe.get(q.trim().toLowerCase()).urls) aRelire.add(u);
      break;
    }
    const r = await detectMany({ titres: items.slice(i, i + PAQUET) }, env, catalogue);
    if (r.error) continue;
    resolus.push(...(r.games ?? []));
    rapport.nonReconnus.push(...(r.skipped ?? []));
  }

  // 4. écriture : chaque fiche entre au catalogue (ou y est complétée), puis dans sa liste
  const liste = await maListe(prisma);
  const auteurDe = new Map(extraits.map(({ p }) => [p.url, p]));
  const titresParPost = new Map();
  const ids = [];
  for (const g of resolus) {
    const urls = [...(postsDe.get((g.input ?? "").trim().toLowerCase())?.urls ?? (g.reel ? [g.reel] : []))];
    const url = urls[0] ?? null;
    const post = url ? auteurDe.get(url) : null;
    const cle = cleDe(g.titre);
    // même fiche Steam = même jeu, quel que soit le titre (« Sekiro™ … - GOTY Edition »)
    const existant = await prisma.game.findUnique({ where: { cle } })
      ?? (g.steamAppId ? await prisma.game.findFirst({ where: { steamAppId: String(g.steamAppId) } }) : null);
    // le titre du CATALOGUE part en mémoire : c'est par lui que la veille retrouve la fiche
    let titre = existant?.titre;
    if (existant) {
      // déjà au catalogue : on ne touche qu'aux trous (lien de la publication, auteur)
      const maj = completer(existant, { reel: url, createur: post?.auteur ?? null });
      if (Object.keys(maj).length) await prisma.game.update({ where: { id: existant.id }, data: maj });
      if (garder(existant)) ids.push(existant.id);
      // deux publications du même lot peuvent citer un jeu que la première vient de créer
      if (!rapport.ajoutes.includes(existant.titre)) rapport.dejaAuCatalogue.push(existant.titre);
    } else if (!g.duplicate) {
      const data = { ...toRow({ ...g, reel: url, createur: post?.auteur ?? "", ajouteLe: post?.le?.slice(0, 10) ?? "" }), cle };
      const jeu = await prisma.game.create({ data });
      if (garder(jeu)) ids.push(jeu.id);
      rapport.ajoutes.push(jeu.titre);
      titre = jeu.titre;
    } else continue;
    for (const u of urls) titresParPost.set(u, [...new Set([...(titresParPost.get(u) ?? []), titre])]);
  }
  for (const { jeux } of connus) ids.push(...jeux.map((j) => j.id));
  if (ids.length) {
    await prisma.listItem.createMany({
      data: [...new Set(ids)].map((gameId) => ({ listId: liste.id, gameId })),
      skipDuplicates: true,
    });
  }

  // 5. mémoire : aucune de ces publications ne sera relue (sauf échec de l'IA)
  for (const { p, titres } of extraits) {
    if (aRelire.has(p.url)) continue;
    const retenus = titresParPost.get(p.url) ?? [];
    const statut = titres === null ? "erreur" : !titres.length ? "sans-jeu" : retenus.length ? "jeux" : "non-reconnu";
    if (statut === "erreur") rapport.erreurs++;
    if (statut === "sans-jeu") rapport.sansJeu++;
    await memoriser(prisma, p, statut, retenus, table);
    rapport.detail.push({ url: p.url, auteur: p.auteur, titres, retenus, statut });
  }
  for (const { p, jeux } of connus) await memoriser(prisma, p, "deja", jeux.map((j) => j.titre), table);
  rapport.traites = extraits.length - aRelire.size + connus.length;
  rapport.restants += aRelire.size;
  rapport.dejaAuCatalogue = [...new Set(rapport.dejaAuCatalogue.concat(connus.flatMap((c) => c.jeux.map((j) => j.titre))))];
  return rapport;
}
