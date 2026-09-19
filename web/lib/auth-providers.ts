/**
 * Méthodes de connexion réellement branchées. Un fournisseur n'apparaît que si ses
 * identifiants sont configurés : un bouton « Continuer avec Google » qui mène à une
 * erreur OAuth est pire que pas de bouton du tout.
 */
export function fournisseurs() {
  return {
    google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    steam: !!process.env.STEAM_WEB_API_KEY,
  };
}
export type Fournisseurs = ReturnType<typeof fournisseurs>;

/**
 * Où revenir après la connexion. Seuls les chemins internes sont acceptés : un
 * ?suivant=https://ailleurs.example ferait de la page de connexion une redirection ouverte.
 */
export function cheminSuivant(brut: string | string[] | undefined): string {
  const s = Array.isArray(brut) ? brut[0] : brut;
  return s && s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/";
}
