/**
 * Les clés et réglages que lib/enrich.mjs attend. Un seul endroit, partagé par les actions
 * serveur, les routes (relève planifiée) et les scripts de prisma/ : lib/enrich.mjs ne lit
 * jamais process.env lui-même, ce qui le garde testable.
 */
export function envApis() {
  return {
    TWITCH_ID: process.env.TWITCH_ID,
    TWITCH_SECRET: process.env.TWITCH_SECRET,
    ITAD_KEY: process.env.ITAD_KEY,
    ITAD_ID: process.env.ITAD_ID,
    YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
    // URL publique du site : envoyée en Referer à l'API YouTube, dont la clé est restreinte
    // par référent (sinon Google refuse tout appel serveur).
    APP_URL: process.env.BETTER_AUTH_URL
      || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")
      || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "")
      || "http://localhost:3000",
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL,
    // secours automatique quand Anthropic est indisponible (quota, panne)
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    // jeton oEmbed Meta : sans lui, les légendes Instagram passent par l'aperçu de lien
    INSTAGRAM_OEMBED_TOKEN: process.env.INSTAGRAM_OEMBED_TOKEN,
    META_APP_ID: process.env.META_APP_ID,
    META_CLIENT_TOKEN: process.env.META_CLIENT_TOKEN,
  };
}
