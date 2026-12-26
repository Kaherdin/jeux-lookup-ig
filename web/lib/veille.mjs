/**
 * Veille : des chaînes YouTube et des flux RSS lus chaque jour, les jeux qu'ils citent
 * passés par le même moteur que les favoris Instagram (lib/instagram-ingest.mjs), puis
 * triés par goût : seuls ceux qui me ressemblent entrent dans la liste « Veille ».
 *
 * Aucune clé : YouTube publie un flux Atom public par chaîne
 * (youtube.com/feeds/videos.xml?channel_id=…), les sites publient leur RSS.
 * Coût : un appel IA par vidéo/article lu, plafonné par passe (`max`).
 */
import { ingerer } from "./instagram-ingest.mjs";
import { releverPrix, SELECT_PRIX } from "./prix.mjs";
import { cleDe } from "../prisma/catalogue.mjs";

export const SLUG_VEILLE = "veille";

/**
 * Les sources vivent en base (table veille_source), réglées depuis /admin. `tout: true` :
 * chaîne déjà triée sur le volet, chaque vidéo parle d'un jeu à découvrir. Sinon, seuls les
 * articles dont le titre évoque mes goûts sont lus — un site d'actualité publie 50 articles
 * par jour, dont 45 sans intérêt (et un appel IA chacun).
 */
export const sourcesActives = (prisma) => prisma.veilleSource.findMany({ where: { active: true }, orderBy: { nom: "asc" } });

/** ce qu'un titre d'article doit évoquer pour valoir un appel IA */
export const MOTS_GOUT = /co-?op|coop[ée]ratif|local|couch|canap[ée]|split-?screen|[ée]cran partag[ée]|friends|amis|4 joueurs|four players|party|indie|ind[ée]|roguelike|roguelite|platformer|plateforme|metroidvania|hidden gem|p[ée]pite|underrated|cosy|cozy|relax|short|court|demo|d[ée]mo|next fest|wishlist|best .*games|meilleurs jeux|games like/i;

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const entites = (t = "") => t
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
  .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const balise = (bloc, nom) => entites(bloc.match(new RegExp(`<${nom}[^>]*>([\\s\\S]*?)</${nom}>`))?.[1] ?? "");

/** Un flux RSS ou Atom → [{ url, titre, texte, le }] (sans dépendance : les deux formats sont simples). */
export function lireFlux(xml) {
  const blocs = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/g) ?? [];
  return blocs.map((b) => {
    const url = balise(b, "link") || b.match(/<link[^>]*href="([^"]+)"/)?.[1] || "";
    const texte = balise(b, "media:description") || balise(b, "description") || balise(b, "summary") || balise(b, "content:encoded");
    const le = balise(b, "published") || balise(b, "pubDate") || balise(b, "updated") || null;
    return { url: url.trim(), titre: balise(b, "title"), texte: texte.slice(0, 1500), le: le && !isNaN(Date.parse(le)) ? new Date(le).toISOString() : null };
  }).filter((x) => x.url && x.titre);
}

/** Les rayons de la boutique Steam : un titre exact par jeu, sans clé. type 0 = jeu (1 = lot, extension…) */
export const RAYONS_STEAM = { new_releases: "Steam · nouveautés", top_sellers: "Steam · meilleures ventes" };
export function lireRayonSteam(json, rayon) {
  return (json?.[rayon]?.items ?? []).filter((i) => i.type === 0 && i.id && i.name)
    .map((i) => ({ url: `https://store.steampowered.com/app/${i.id}`, titre: i.name, texte: "Jeu mis en avant sur la boutique Steam.", le: null }));
}

/** Lit une source ; lève une erreur lisible si elle ne répond pas. */
export async function lireSource(s) {
  const url = s.type === "youtube" ? `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(s.ref)}`
    : s.type === "steam" ? "https://store.steampowered.com/api/featuredcategories?cc=ch&l=french"
    : s.ref;
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (s.type === "steam") return lireRayonSteam(await r.json(), s.ref);
  const xml = await r.text();
  // un site refait répond souvent 200 avec une page web à l'adresse de l'ancien flux
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error("ce n'est pas un flux RSS");
  return lireFlux(xml);
}

/**
 * Ce que je colle dans /admin → { type, ref }. Une chaîne YouTube se donne par son adresse
 * (/@nom, /channel/UC…) : l'identifiant se lit dans la page de la chaîne. Le reste est un flux.
 */
export async function reconnaitreSource(texte) {
  let u;
  try { u = new URL(texte.trim()); } catch { throw new Error("Colle une adresse complète, avec https://"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Colle une adresse complète, avec https://");
  if (!/(^|\.)youtube\.com$/.test(u.hostname)) return { type: "rss", ref: u.href };
  const direct = u.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1] ?? u.searchParams.get("channel_id");
  if (direct) return { type: "youtube", ref: direct };
  if (!/^\/(@|c\/|user\/)/.test(u.pathname)) throw new Error("Colle l'adresse de la chaîne (youtube.com/@nom), pas celle d'une vidéo.");
  const r = await fetch(`https://www.youtube.com${u.pathname}`, { headers: { "User-Agent": UA, Cookie: "SOCS=CAI" }, signal: AbortSignal.timeout(15_000) });
  const id = r.ok ? (await r.text()).match(/"externalId":"(UC[\w-]{22})"/)?.[1] : null;
  if (!id) throw new Error("Chaîne YouTube introuvable.");
  return { type: "youtube", ref: id };
}

/** Toutes les sources → des « publications » au format attendu par ingerer(), les plus récentes d'abord. */
export async function lireSources({ joursMax = 21, sources }) {
  const depuis = Date.now() - joursMax * 86_400_000;
  const parSource = await Promise.all(sources.map(async (s) => {
    try {
      return { s, items: await lireSource(s) };
    } catch (e) {
      return { s, items: [], erreur: e instanceof Error ? e.message : String(e) };
    }
  }));
  const posts = [];
  const etat = [];
  for (const { s, items, erreur } of parSource) {
    const gardes = items
      .filter((i) => !i.le || Date.parse(i.le) >= depuis)
      .filter((i) => s.tout || s.type === "steam" || MOTS_GOUT.test(i.titre));
    etat.push({ id: s.id, source: s.nom, lus: items.length, retenus: gardes.length, erreur });
    for (const i of gardes) {
      posts.push({ url: i.url, auteur: s.nom, le: i.le, legende: `${i.titre}\n\n${i.texte}`.trim() });
    }
  }
  // une source à la fois, la plus récente d'abord : sans ça, un site d'actualité qui publie
  // 50 articles par jour prendrait toute la passe et les chaînes triées ne passeraient jamais
  const parNom = new Map();
  for (const p of posts.sort((x, y) => (y.le ?? "").localeCompare(x.le ?? ""))) parNom.set(p.auteur, [...(parNom.get(p.auteur) ?? []), p]);
  const files = [...parNom.values()];
  const alternes = [];
  while (files.some((f) => f.length)) for (const f of files) if (f.length) alternes.push(f.shift());
  return { posts: alternes, etat };
}

/** La liste « Veille », créée au besoin au nom du premier admin. */
export async function listeVeille(prisma) {
  const l = await prisma.list.findUnique({ where: { slug: SLUG_VEILLE } });
  if (l) return l;
  const email = (process.env.ADMIN_EMAILS || "").split(",")[0]?.trim().toLowerCase();
  const owner = email ? await prisma.user.findUnique({ where: { email }, select: { id: true } }) : null;
  return prisma.list.create({
    data: {
      name: "🔭 Veille",
      slug: SLUG_VEILLE,
      description: "Repérés chaque semaine sur YouTube et dans les flux RSS, triés selon mes goûts : coop à 4 sur PC, local, petits jeux solo, pépites. Retire ce qui ne te dit rien, range le reste dans tes listes.",
      isPublic: true,
      ownerId: owner?.id ?? null,
    },
  });
}

const PC = (g) => !!g.steamAppId || (g.plateformes ?? []).some((p) => /pc|windows|steam/i.test(p));
/** « ~8h », « 5-8h », « 100h+ » → heures (la borne haute), null si inconnu */
export function heures(duree) {
  const n = (duree ?? "").match(/\d+/g)?.map(Number);
  return n?.length ? Math.max(...n) : null;
}

/**
 * Mes goûts. Renvoie la raison pour laquelle un jeu me ressemble, ou null.
 * `fiable` : le jeu vient d'une chaîne triée sur le volet — la présentation est déjà un
 * signal, une nouveauté sans note peut passer. Un site d'actualité doit apporter mieux.
 */
export function gout(g, { fiable = false } = {}) {
  const note = g.note ?? g.metacritic ?? null;
  const avis = g.steamPct ?? null;
  if ((note != null && note < 70) || (avis != null && avis < 70)) return null;
  const bon = (note != null && note >= 78) || (avis != null && avis >= 85);
  const m = g.modes ?? {};
  const d = g.modesDetail ?? {};
  const max = Math.max(g.nbJoueursMax ?? 0, g.joueursOnlineMax ?? 0, g.joueursLocalMax ?? 0);
  const h = heures(g.dureeVie);
  const profil =
    PC(g) && m.coop && max >= 4 ? "coop à 4 sur PC"
    : (d.coopCouch || d.pvpCouch) && (g.joueursLocalMax ?? 0) >= 2 ? "en local"
    : m.coop ? "coop"
    : m.solo !== false && h != null && h <= 12 ? "petit jeu solo"
    : /indie/i.test(g.genre ?? "") && note != null && note >= 85 ? "pépite indé"
    : null;
  if (bon) return profil ?? (note != null && note >= 88 ? "très bien noté" : null);
  if (note == null && avis == null) return fiable ? (profil ?? "nouveauté repérée") : (profil?.startsWith("coop") || profil === "en local" ? profil : null);
  return null;
}

/**
 * Un jeu est NEUF si c'est la veille qui l'a fait entrer au catalogue : sa fiche est née
 * pendant la passe qui l'a cité pour la première fois. Une fiche plus ancienne vient d'une
 * bibliothèque, d'une liste ou d'un favori — je la connais déjà, elle n'est pas une trouvaille.
 * La marge couvre la durée d'une passe (5 min au plus, maxDuration de la route) : la fiche est
 * créée avant que l'article soit mémorisé. Pas plus large : les favoris Instagram arrivent 30 min avant.
 */
const MARGE_PASSE_MS = 6 * 60_000;
export const estNeuf = (creeLe, premiereMention) => +new Date(creeLe) >= +new Date(premiereMention) - MARGE_PASSE_MS;

/**
 * Retirer un jeu de « Veille » (ou du catalogue), c'est l'écarter pour de bon. Le refus se garde
 * dans la mémoire de veille, sous une adresse à lui (« ecarte:<clé> ») : il survit à la fiche, donc
 * un jeu supprimé partout puis recréé par un nouvel article ne revient pas non plus.
 */
export async function ecarterDeVeille(prisma, gameIds) {
  const titres = (await prisma.game.findMany({ where: { id: { in: gameIds } }, select: { titre: true } })).map((g) => g.titre);
  if (!titres.length) return 0;
  const r = await prisma.veilleItem.createMany({
    data: titres.map((t) => ({ url: `ecarte:${cleDe(t)}`, statut: "ecarte", jeux: [t] })),
    skipDuplicates: true,
  });
  return r.count;
}

/**
 * Range dans « Veille » les jeux NEUFS relevés qui me ressemblent. Rejouable : il relit toute
 * la mémoire de veille, donc un réglage des goûts s'applique aussi à ce qui a déjà été lu.
 * Ne retire rien de la liste.
 */
export async function rangerVeille(prisma) {
  const items = await prisma.veilleItem.findMany({ where: { statut: "jeux" }, select: { auteur: true, jeux: true, traiteLe: true }, orderBy: { traiteLe: "asc" } });
  // une source coupée reste triée : ses anciennes trouvailles gardent leur crédit
  const FIABLES = new Set((await prisma.veilleSource.findMany({ where: { tout: true }, select: { nom: true } })).map((s) => s.nom));
  const ecartes = new Set((await prisma.veilleItem.findMany({ where: { statut: "ecarte" }, select: { jeux: true } })).flatMap((i) => i.jeux.map(cleDe)));
  const fiable = new Map();
  const premiere = new Map();
  for (const i of items) for (const t of i.jeux) {
    fiable.set(t, (fiable.get(t) ?? false) || FIABLES.has(i.auteur ?? ""));
    if (!premiere.has(t)) premiere.set(t, i.traiteLe);
  }
  if (!fiable.size) return { ranges: 0, raisons: {} };
  const jeux = await prisma.game.findMany({ where: { titre: { in: [...fiable.keys()] } } });
  const raisons = {};
  const ids = [];
  for (const g of jeux) {
    if (ecartes.has(cleDe(g.titre)) || !estNeuf(g.createdAt, premiere.get(g.titre))) continue;
    const r = gout(g, { fiable: fiable.get(g.titre) });
    if (!r) continue;
    raisons[g.titre] = r;
    ids.push(g.id);
  }
  const liste = await listeVeille(prisma);
  const res = ids.length ? await prisma.listItem.createMany({ data: ids.map((gameId) => ({ listId: liste.id, gameId })), skipDuplicates: true }) : { count: 0 };
  return { ranges: res.count, raisons };
}

/** Une passe de veille : lire les sources, ingérer, ranger ce qui me ressemble. */
export async function releverVeille(prisma, env, { max = 12, avant = Infinity, dryRun = false, log = () => {} } = {}) {
  const { posts, etat } = await lireSources({ sources: await sourcesActives(prisma) });
  if (!dryRun) {
    const lueLe = new Date();
    await Promise.all(etat.map((e) => prisma.veilleSource.updateMany({ where: { id: e.id }, data: { lueLe, lus: e.lus, retenus: e.retenus, erreur: e.erreur ?? null } })));
  }
  const rapport = await ingerer(prisma, posts, env, {
    max, avant, dryRun, log,
    // le rangement se fait après, sur toute la mémoire (rangerVeille) : il sait de quelle source vient chaque jeu
    memoire: "veilleItem", liste: listeVeille, source: "vidéo YouTube ou article de jeu vidéo", garder: () => false,
  });
  const rangement = dryRun ? null : await rangerVeille(prisma);
  // les fiches neuves arrivent avec le prix brut de l'enrichissement (souvent en EUR) :
  // le relevé ITAD les remet en CHF tout de suite, sans attendre la passe de 5 h 30
  if (!dryRun && rapport.ajoutes.length && env.ITAD_KEY) {
    const neufs = await prisma.game.findMany({ where: { titre: { in: rapport.ajoutes } }, select: SELECT_PRIX });
    await releverPrix(prisma, neufs, env).catch((e) => console.error(`[releve-veille] prix non relevés : ${e instanceof Error ? e.message : e}`));
  }
  return { ...rapport, etat, rangement };
}

/**
 * La découverte du jour : un jeu de la Veille (sinon de Découvertes) que je n'ai pas,
 * le même toute la journée (tirage déterministe sur la date), le mieux noté en priorité.
 */
const rang = ({ g, raison }) => (raison && raison !== "nouveauté repérée" ? 4 : raison ? 2 : 0) + (g.sortieISO ? 1 : 0);

export async function decouvertesDuJour(prisma, userId, jour = new Date().toISOString().slice(0, 10), n = 5) {
  const jeux = await prisma.game.findMany({
    where: {
      items: { some: { list: { slug: { in: [SLUG_VEILLE, "decouvertes"] } } } },
      ...(userId ? { ownerships: { none: { userId } } } : {}),
    },
    select: {
      id: true, titre: true, image: true, genre: true, note: true, metacritic: true, steamPct: true, sortieISO: true,
      dureeVie: true, nbJoueurs: true, nbJoueursMax: true, joueursLocalMax: true, joueursOnlineMax: true, modes: true, modesDetail: true,
      plateformes: true, steamAppId: true, comingSoon: true, prix: true, prixSteam: true, reducPct: true, urlSteam: true,
      description: true, trailerYoutube: true,
      items: { select: { list: { select: { slug: true } } } },
    },
  });
  // les jeux déjà rangés dans une de mes listes ne sont plus des découvertes
  const libres = jeux.filter((g) => g.items.every((i) => [SLUG_VEILLE, "decouvertes"].includes(i.list.slug)));
  const tries = (libres.length ? libres : jeux)
    .map((g) => ({ g, raison: gout(g, { fiable: true }) }))
    // un profil précis (coop, local, solo court) passe avant « nouveauté repérée », une date connue avant l'inconnu
    .sort((a, b) => (rang(b) - rang(a)) || ((b.g.note ?? b.g.metacritic ?? 0) - (a.g.note ?? a.g.metacritic ?? 0)) || (b.g.sortieISO ?? "").localeCompare(a.g.sortieISO ?? ""));
  // on tire parmi les meilleurs profils (au moins 3n candidats pour que les jours varient)
  const forts = tries.filter((c) => rang(c) >= 4).length;
  const pool = tries.slice(0, Math.min(40, Math.max(n * 3, forts)));
  if (!pool.length) return [];
  // mélange déterministe : la même sélection toute la journée, une autre demain
  let h = 0;
  for (const c of jour) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const alea = () => ((h = (h * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const melange = pool.map((c) => ({ c, k: alea() })).sort((x, y) => x.k - y.k).map((x) => x.c);
  // variété : un profil (« coop à 4 », « petit jeu solo »…) chacun avant de doubler
  const choix = [], vus = new Set();
  for (const c of melange) if (choix.length < n && !vus.has(c.raison)) { choix.push(c); vus.add(c.raison); }
  for (const c of melange) if (choix.length < n && !choix.includes(c)) choix.push(c);
  // la vedette (en tête) : celle qui a une bande-annonce, de préférence
  const vedette = (c) => (c.g.trailerYoutube ? 2 : 0) + (c.raison && c.raison !== "nouveauté repérée" ? 1 : 0);
  choix.sort((x, y) => vedette(y) - vedette(x));
  return choix.map(({ g, raison }) => {
    const { items, ...jeu } = g;
    return { ...jeu, raison, depuisVeille: items.some((i) => i.list.slug === SLUG_VEILLE) };
  });
}

/** compatibilité : la première découverte seule */
export async function decouverteDuJour(prisma, userId, jour) {
  return (await decouvertesDuJour(prisma, userId, jour, 5))[0] ?? null;
}
