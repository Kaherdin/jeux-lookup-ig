"use client";
import { createAuthClient } from "better-auth/react";
import { steamOpenIDClient } from "better-auth-steam/client";

// Le client Steam est toujours déclaré : il ne fait qu'exposer authClient.steam.*, et les
// boutons qui s'en servent n'apparaissent que si le serveur a branché Steam (auth-providers.ts).
export const authClient = createAuthClient({ plugins: [steamOpenIDClient()] });

export const { useSession, signIn, signUp, signOut } = authClient;
