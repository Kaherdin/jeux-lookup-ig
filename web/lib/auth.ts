import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { steamOpenID } from "better-auth-steam";
import { prisma } from "./prisma";

const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET }
  : null;

/**
 * Steam (OpenID 2.0, que better-auth ne sait pas faire seul) passe par better-auth-steam,
 * relu avant adoption le 2026-09-19 : signature vérifiée auprès de Steam, return_to exact,
 * nonce réservé contre le rejeu, état lié au navigateur, aucune dépendance. Version figée
 * dans package.json — en 0.x, une mineure a déjà changé l'API (connexion GET → POST).
 * Sans clé API, le plugin n'est pas branché : il retomberait en silence sur « Steam User ».
 */
const steamKey = process.env.STEAM_WEB_API_KEY;

/** domaine des e-mails synthétiques que le plugin donne aux comptes Steam (sans e-mail réel) */
const DOMAINE_STEAM = "@steam.invalid";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 6,
  },
  // Google n'est branché que si ses identifiants existent (voir lib/auth-providers.ts).
  // Un pote déjà inscrit par e-mail qui clique « Continuer avec Google » avec la même
  // adresse retrouve SON compte : better-auth relie les deux parce que Google certifie
  // l'adresse (comportement par défaut, rien à déclarer).
  socialProviders: google ? { google } : {},
  account: {
    accountLinking: {
      enabled: true,
      // indispensable au rattachement de Steam, qui n'a pas d'e-mail : sans ça, un compte
      // Google ou e-mail ne pourrait jamais y lier son Steam
      allowDifferentEmails: true,
    },
  },
  hooks: {
    // Personne ne s'inscrit par e-mail avec une adresse @steam.invalid : ce serait occuper
    // d'avance l'adresse synthétique d'un joueur Steam et lui bloquer sa connexion.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-up/email" && String(ctx.body?.email ?? "").toLowerCase().endsWith(DOMAINE_STEAM)) {
        throw new APIError("BAD_REQUEST", { message: "Cette adresse est réservée." });
      }
    }),
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 jours
    updateAge: 60 * 60 * 24,
  },
  // nextCookies() doit rester le dernier plugin
  plugins: [...(steamKey ? [steamOpenID({ apiKey: steamKey })] : []), nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
