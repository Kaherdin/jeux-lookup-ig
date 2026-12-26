import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { limiteMemoire } from "./limite-memoire.mjs";

// Rate-limit distribué via Upstash Redis.
// SECOURS : Upstash absent, supprimé ou en panne → un compteur en mémoire prend le relais
// avec les mêmes paliers. On ne bloque pas l'app, mais on ne l'ouvre pas non plus : une
// analyse anonyme coûte des appels facturés.
// Accepte les 2 conventions de nommage : Upstash direct (UPSTASH_REDIS_REST_*)
// ET l'intégration Vercel Marketplace / Vercel KV (KV_REST_API_*).
const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token, retry: { retries: 1 } }) : null;

function make(limit: number, minutes: number, prefix: string) {
  return {
    memoire: limiteMemoire({ max: limit, fenetreMs: minutes * 60_000 }),
    distribue: redis && new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${minutes} m`),
      prefix,
      analytics: false,
      timeout: 2000,
    }),
  };
}

// Paliers : general = garde-fou global, enrich = actions qui tapent les APIs,
// heavy = actions très coûteuses (rescan de toute la liste).
const limiters = {
  general: make(40, 1, "rl:gen"),
  enrich: make(15, 1, "rl:enrich"),
  heavy: make(4, 10, "rl:heavy"),
  // visiteur sans compte : une analyse = plusieurs appels API + un appel IA facturé.
  // Serré volontairement, c'est le garde-fou anti-abus de la liste partagée.
  anon: make(5, 10, "rl:anon"),
};

export type RateTier = keyof typeof limiters;

/** Après un échec, Upstash n'est pas rappelé avant ce délai : chaque action attendrait pour rien. */
const PAUSE_MS = 5 * 60_000;
let upstashEnPauseJusqua = 0;

/** true = autorisé. Upstash d'abord, le compteur en mémoire s'il ne répond pas. */
export async function allow(tier: RateTier, key: string): Promise<boolean> {
  const { distribue, memoire } = limiters[tier];
  if (distribue && Date.now() > upstashEnPauseJusqua) {
    try {
      const { success, reason } = await distribue.limit(key);
      // à l'expiration du délai, la bibliothèque répond « autorisé » : ce n'est pas un vrai oui
      if (reason !== "timeout") return success;
      throw new Error("délai dépassé");
    } catch (e) {
      upstashEnPauseJusqua = Date.now() + PAUSE_MS;
      console.error("[rate-limit] Upstash ne répond pas, compteur en mémoire :", e instanceof Error ? e.message : e);
    }
  }
  return memoire(key);
}

/** Clé d'identification : IP (proxy Vercel) pour le rate-limit anonyme. */
export function ipFrom(h: Headers): string {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
