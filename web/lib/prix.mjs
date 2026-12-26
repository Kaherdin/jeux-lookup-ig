/**
 * Relevé des prix du catalogue — IsThereAnyDeal uniquement, PAR LOTS.
 *
 * À l'ajout, un jeu coûte une dizaine d'appels (IGDB, Steam, IA…). Ici, on ne veut que
 * le prix du jour : trois appels groupés suffisent pour tout le catalogue —
 *   1. identifiant ITAD par appid Steam (un lot),
 *   2. identifiant ITAD par titre pour les jeux hors Steam (un lot),
 *   3. prix du jour, 200 jeux par appel.
 * L'identifiant ITAD est gardé dans `prix.itadId` : dès le deuxième relevé, seules les
 * nouveautés passent par les étapes 1 et 2. La date du relevé va dans `prix.majLe` —
 * sans elle, impossible de savoir si une promo affichée est d'hier ou de septembre.
 *
 * Aucune migration : tout vit dans la colonne JSON `prix`, déjà là.
 */
import { COUNTRY, computeFlags } from "./enrich.mjs";

const API = "https://api.isthereanydeal.com";
const STEAM_SHOP = 61;
const LOT_PRIX = 200;

/**
 * Juste après une relève, ITAD vient de recevoir des dizaines d'appels et peut refuser le suivant
 * (429) : on attend et on réessaie, deux fois au plus, sinon tous les prix neufs restent en euros.
 */
async function post(chemin, key, corps, essais = 2) {
  const sep = chemin.includes("?") ? "&" : "?";
  const r = await fetch(`${API}${chemin}${sep}key=${key}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
  });
  if (!r.ok && essais > 0 && (r.status === 429 || r.status >= 500)) {
    const attente = Number(r.headers.get("retry-after") ?? 10);
    await new Promise((ok) => setTimeout(ok, Math.min(Number.isFinite(attente) ? attente : 10, 30) * 1000));
    return post(chemin, key, corps, essais - 1);
  }
  if (!r.ok) throw new Error(`ITAD ${chemin} → ${r.status}`);
  return r.json();
}

/**
 * Les prix s'affichent en francs suisses. ITAD n'a pas de marché suisse : pour
 * country=CH il répond en EUR (parfois en USD/GBP selon la boutique). On convertit
 * au taux du jour de la BCE (frankfurter.dev, gratuit, sans clé) ; s'il ne répond
 * pas, un taux de repli prudent — un prix à 2 % près vaut mieux qu'un prix en euros.
 */
const REPLI_CHF = { EUR: 0.93, USD: 0.87, GBP: 1.11 };
export async function tauxVersChf() {
  try {
    const r = await fetch("https://api.frankfurter.dev/v1/latest?from=CHF&to=EUR,USD,GBP");
    const j = await r.json();
    // j.rates.EUR = combien d'euros pour 1 CHF → 1 EUR = 1 / j.rates.EUR CHF
    const t = Object.fromEntries(Object.entries(j.rates ?? {}).map(([d, v]) => [d, 1 / v]));
    return t.EUR ? { ...t, CHF: 1, source: `BCE ${j.date}` } : { ...REPLI_CHF, CHF: 1, source: "repli" };
  } catch {
    return { ...REPLI_CHF, CHF: 1, source: "repli" };
  }
}
const arrondi = (n) => (n == null ? n : Math.round(n * 100) / 100);
/** Un deal en CHF ; une devise inconnue reste telle quelle plutôt que d'être mal convertie. */
export function enChf(deal, taux) {
  const t = taux[deal.devise];
  if (!t || deal.devise === "CHF") return deal;
  return {
    ...deal,
    meilleur: arrondi(deal.meilleur * t),
    regulier: arrondi(deal.regulier == null ? null : deal.regulier * t),
    plusBasHisto: arrondi(deal.plusBasHisto == null ? null : deal.plusBasHisto * t),
    devise: "CHF",
    deviseOrigine: deal.devise,
  };
}

const tranches = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

/** Le meilleur prix du jour parmi les boutiques, et ce qui sert à juger une promo. */
export function lireDeals(node) {
  const deals = node?.deals ?? [];
  const best = deals.reduce((a, d) => (a && a.price.amount <= d.price.amount ? a : d), null);
  if (!best) return null;
  return {
    meilleur: best.price.amount,
    regulier: best.regular?.amount ?? null,
    devise: best.price.currency ?? "CHF",
    store: best.shop?.name ?? "",
    reducPct: best.cut ?? 0,
    plusBasHisto: node.historyLow?.all?.amount ?? node.historyLow?.y1?.amount ?? null,
    finPromo: best.expiry ?? null,
    url: best.url ?? "",
  };
}

/**
 * Relève les prix des jeux donnés et écrit ceux qui ont un résultat.
 * `jeux` : lignes { id, titre, steamAppId, prix, prixSteam, reducPct, gratuit, comingSoon, sortieISO, note, metacritic }.
 * Rend un rapport : combien relevés, combien en promo, combien sans prix connu.
 */
export async function releverPrix(prisma, jeux, env, { ecrire = true } = {}) {
  const key = env.ITAD_KEY;
  if (!key) throw new Error("ITAD_KEY absent");
  const majLe = new Date().toISOString();
  const taux = await tauxVersChf();

  // 1-2. identifiants ITAD manquants : par appid Steam d'abord, par titre ensuite
  const ids = new Map(jeux.filter((g) => g.prix?.itadId).map((g) => [g.id, g.prix.itadId]));
  const parSteam = jeux.filter((g) => !ids.has(g.id) && g.steamAppId);
  for (const lot of tranches(parSteam, 500)) {
    const r = await post(`/lookup/id/shop/${STEAM_SHOP}/v1`, key, lot.map((g) => `app/${g.steamAppId}`));
    for (const g of lot) if (r[`app/${g.steamAppId}`]) ids.set(g.id, r[`app/${g.steamAppId}`]);
  }
  const parTitre = jeux.filter((g) => !ids.has(g.id));
  for (const lot of tranches(parTitre, 500)) {
    const r = await post(`/lookup/id/title/v1`, key, lot.map((g) => g.titre));
    for (const g of lot) if (r[g.titre]) ids.set(g.id, r[g.titre]);
  }

  // 3. prix du jour
  const parItad = new Map();
  for (const lot of tranches([...new Set(ids.values())], LOT_PRIX)) {
    const r = await post(`/games/prices/v3?country=${COUNTRY}`, key, lot);
    for (const node of r ?? []) parItad.set(node.id, node);
  }

  const rapport = { taux: taux.source, jeux: jeux.length, releves: 0, enPromo: 0, sansPrix: 0, sansId: jeux.length - ids.size };
  for (const g of jeux) {
    const itadId = ids.get(g.id);
    const brut = itadId ? lireDeals(parItad.get(itadId)) : null;
    const deal = brut ? enChf(brut, taux) : null;
    if (!deal) { if (itadId) rapport.sansPrix++; continue; }
    rapport.releves++;
    if (deal.reducPct > 0) rapport.enPromo++;
    if (!ecrire) continue;
    const prix = { ...(g.prix ?? {}), ...deal, itadId, majLe };
    const { bonPlan } = computeFlags({ ...g, prix, reducPct: deal.reducPct });
    await prisma.game.update({
      where: { id: g.id },
      data: { prix, reducPct: deal.reducPct, bonPlan, ...(deal.meilleur === 0 ? { gratuit: true } : {}) },
    });
  }
  return rapport;
}

/** Colonnes à lire pour un relevé — à passer en `select` à prisma.game.findMany. */
export const SELECT_PRIX = {
  id: true, titre: true, steamAppId: true, prix: true, prixSteam: true, reducPct: true,
  gratuit: true, comingSoon: true, sortieISO: true, note: true, metacritic: true,
};
