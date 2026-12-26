/**
 * « Est-ce que tout est branché ? » — un test RÉEL par service, pas une simple présence de
 * clé : une clé posée mais refusée (restriction par référent, quota, clé révoquée) se voit
 * autrement en production, un soir, quand plus rien ne s'enrichit.
 *
 * Chaque test est borné dans le temps et ne rend qu'un verdict + une phrase. Aucune clé
 * n'est jamais renvoyée au navigateur.
 */
import { compteDeService, exportsInstagram } from "./drive.mjs";
import { youtubeApi } from "./enrich.mjs";
import { lireExport } from "./instagram-export.mjs";

const DELAI = 12_000;

/** ok | absent (pas configuré) | erreur (configuré mais refusé) */
const ok = (detail) => ({ etat: "ok", detail });
const absent = (detail) => ({ etat: "absent", detail });
const erreur = (detail) => ({ etat: "erreur", detail: String(detail).slice(0, 300) });

async function json(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(DELAI) });
  const j = await r.json().catch(() => null);
  return { statut: r.status, j };
}

const TESTS = {
  async steam(env) {
    const cle = process.env.STEAM_WEB_API_KEY;
    if (!cle) return absent("STEAM_WEB_API_KEY manquante — pas de connexion Steam ni d'import de bibliothèque.");
    const { statut, j } = await json(`https://api.steampowered.com/ISteamWebAPIUtil/GetSupportedAPIList/v1/?key=${cle}`);
    if (statut === 403) return erreur("Steam refuse la clé (403).");
    const n = j?.apilist?.interfaces?.length ?? 0;
    return n ? ok(`clé acceptée, ${n} interfaces`) : erreur(`réponse inattendue (${statut})`);
  },

  async igdb(env) {
    if (!env.TWITCH_ID || !env.TWITCH_SECRET) return absent("TWITCH_ID / TWITCH_SECRET manquants — ni dates fiables, ni notes, ni plateformes.");
    const { j: t } = await json(`https://id.twitch.tv/oauth2/token?client_id=${env.TWITCH_ID}&client_secret=${env.TWITCH_SECRET}&grant_type=client_credentials`, { method: "POST" });
    if (!t?.access_token) return erreur(t?.message || "Twitch refuse les identifiants.");
    const { statut, j } = await json("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: { "Client-ID": env.TWITCH_ID, Authorization: `Bearer ${t.access_token}` },
      body: 'search "Hades"; fields name; limit 1;',
    });
    return Array.isArray(j) && j.length ? ok(`jeton valide, recherche OK (« ${j[0].name} »)`) : erreur(`requête refusée (${statut})`);
  },

  async itad(env) {
    if (!env.ITAD_KEY) return absent("ITAD_KEY manquante — plus de prix multi-boutiques ni de plus-bas historique.");
    // même appel que l'enrichissement (itadLookup) : si ça marche ici, les prix marchent
    const { statut, j } = await json(`https://api.isthereanydeal.com/games/lookup/v1?key=${env.ITAD_KEY}&title=${encodeURIComponent("Hades")}`);
    if (statut === 401 || statut === 403) return erreur(`clé refusée (${statut})`);
    return j?.found ? ok("clé acceptée, recherche OK") : erreur(`réponse inattendue (${statut})`);
  },

  async youtube(env) {
    if (!env.YOUTUBE_API_KEY) return absent("YOUTUBE_API_KEY manquante — les vidéos et playlists passent par la page HTML, moins fiable.");
    // Une vidéo publique et une playlist publique : ce sont les deux usages de l'app.
    const v = await youtubeApi(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=aqz-KE-bpKQ&key=${env.YOUTUBE_API_KEY}`, env);
    if (v?.error) {
      const msg = v.error.message || "";
      return erreur(/referer/i.test(msg)
        ? `clé restreinte par référent : elle n'accepte pas ${env.APP_URL}. Ajoute ce domaine aux restrictions de la clé.`
        : msg);
    }
    if (!v?.items?.length) return erreur("réponse sans résultat — quota épuisé ?");
    const p = await youtubeApi(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=1&playlistId=PLBCF2DAC6FFB574DE&key=${env.YOUTUBE_API_KEY}`, env);
    if (p?.error) return erreur(`vidéos OK, mais playlists refusées : ${p.error.message}`);
    return ok(`vidéos et playlists OK (« ${v.items[0].snippet.title.slice(0, 40)} »)`);
  },

  async drive() {
    const sa = compteDeService();
    if (!sa) return absent("GOOGLE_SERVICE_ACCOUNT_JSON manquante — la relève quotidienne des favoris Instagram ne peut pas lire le Drive.");
    let exports;
    try {
      exports = await exportsInstagram(sa, { max: 1 });
    } catch (e) {
      return erreur(e instanceof Error ? e.message : e);
    }
    if (!exports.length) {
      return erreur(`connexion OK, mais aucun saved_posts.json visible : partage le dossier « Meta Exports » avec ${sa.client_email} (Lecteur).`);
    }
    const posts = lireExport(exports[0].json);
    return ok(`dernier export du ${exports[0].modifie.slice(0, 10)} · ${posts.length} publications lisibles`);
  },

  async anthropic(env) {
    if (!env.ANTHROPIC_API_KEY) return absent("ANTHROPIC_API_KEY manquante — sans IA, les légendes Instagram et les sélections YouTube ne rendent aucun jeu.");
    const { statut, j } = await json("https://api.anthropic.com/v1/models?limit=1", {
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    });
    if (statut === 401) return erreur("clé refusée (401).");
    return j?.data ? ok(`clé acceptée · modèle utilisé : ${env.ANTHROPIC_MODEL || "claude-haiku-4-5"}`) : erreur(`réponse inattendue (${statut})`);
  },

  async openai(env) {
    if (!env.OPENAI_API_KEY) return absent("OPENAI_API_KEY manquante — pas de secours si Anthropic tombe.");
    const { statut, j } = await json("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` } });
    if (statut === 401) return erreur("clé refusée (401).");
    return j?.data ? ok("clé acceptée (secours de l'IA)") : erreur(`réponse inattendue (${statut})`);
  },

  async redis() {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    if (!url || !token) return absent("Upstash non configuré — limite de secours en mémoire, moins sûre : elle ne compte que par instance du serveur.");
    let rep;
    try {
      rep = await json(`${url.replace(/\/$/, "")}/ping`, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      return erreur("la base Upstash ne répond pas (supprimée pour inactivité ?) — limite de secours en mémoire active. Recrée une base dans Vercel → Storage.");
    }
    const { statut, j } = rep;
    return j?.result === "PONG" ? ok("rate-limit actif") : erreur(`réponse inattendue (${statut})`);
  },

  async cron() {
    return process.env.CRON_SECRET
      ? ok("secret posé — la relève quotidienne peut s'exécuter")
      : absent("CRON_SECRET manquant — la route de relève refuse tout appel, donc rien ne se relève tout seul.");
  },
};

export const SERVICES = {
  steam: { titre: "Steam", role: "connexion et bibliothèque" },
  igdb: { titre: "IGDB (Twitch)", role: "dates, notes, plateformes" },
  itad: { titre: "IsThereAnyDeal", role: "prix et bons plans" },
  youtube: { titre: "YouTube", role: "vidéos et playlists" },
  drive: { titre: "Google Drive", role: "relève des favoris Instagram" },
  anthropic: { titre: "Claude", role: "extraction des jeux" },
  openai: { titre: "OpenAI", role: "secours de l'IA" },
  redis: { titre: "Upstash", role: "rate-limit" },
  cron: { titre: "Relève planifiée", role: "secret du cron" },
};

/** Lance tous les tests en parallèle. Un test qui jette est un test raté, pas une panne. */
export async function diagnostiquer(env) {
  const cles = Object.keys(TESTS);
  const resultats = await Promise.all(cles.map((c) =>
    TESTS[c](env).catch((e) => erreur(e instanceof Error ? e.message : e))
  ));
  return cles.map((cle, i) => ({ cle, ...SERVICES[cle], ...resultats[i] }));
}
