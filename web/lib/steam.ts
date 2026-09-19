export type SteamGame = { titre: string; image: string; steamAppId: string; plateforme: string };

// La connexion et le rattachement Steam (OpenID 2.0) passent par better-auth-steam (lib/auth.ts).
// Ne reste ici que la lecture de la bibliothèque, faite avec le SteamID64 que le plugin mémorise.

type OwnedGame = { appid: number; name?: string; playtime_forever?: number };

// Récupère la bibliothèque Steam (jeux possédés) via la Web API + SteamID64.
// Profil « Détails du jeu » public requis, sinon la liste renvoyée est vide.
export async function fetchSteamLibrary(steamId: string, apiKey: string, max = 1000): Promise<SteamGame[]> {
  const u = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
  u.searchParams.set("key", apiKey);
  u.searchParams.set("steamid", steamId);
  u.searchParams.set("include_appinfo", "1");
  u.searchParams.set("include_played_free_games", "1");
  u.searchParams.set("format", "json");

  const j = await fetch(u).then((r) => r.json()).catch(() => null);
  const games: OwnedGame[] = j?.response?.games ?? [];

  games.sort((a, b) => (b.playtime_forever ?? 0) - (a.playtime_forever ?? 0));

  const out: SteamGame[] = [];
  const seen = new Set<string>();
  for (const g of games) {
    const titre = (g.name || "").replace(/[™®©]/g, "").replace(/\s+/g, " ").trim();
    const key = titre.toLowerCase();
    if (!titre || seen.has(key)) continue;
    seen.add(key);
    out.push({
      titre,
      image: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/header.jpg`,
      steamAppId: String(g.appid),
      plateforme: "PC (Steam)",
    });
    if (out.length >= max) break;
  }
  return out;
}
