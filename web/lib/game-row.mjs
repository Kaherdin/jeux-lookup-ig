/**
 * Ce qu'on redonne à enrichGame pour rescanner une fiche : son identité (titre, appid
 * Steam) et ce qu'aucune API ne sait retrouver (genre/univers saisis, lien du reel,
 * auteur, date d'ajout). Tout le reste est recalculé.
 */
export function recPourRescan(g) {
  return {
    titre: g.titre, steamAppId: g.steamAppId, genre: g.genre, univers: g.univers,
    nbJoueurs: g.nbJoueurs, reel: g.reel, createur: g.createur, ajouteLe: g.ajouteLe,
  };
}

// mapping objet enrichi → colonnes de la table game (hors listId)
export function toRow(g) {
  const num = (v) => (v == null || v === "" ? null : Number(v));
  const str = (v) => (v == null || v === "" ? null : String(v));
  return {
    titre: g.titre,
    igdbId: str(g.igdbId),
    steamAppId: str(g.steamAppId),
    image: str(g.image),
    genre: str(g.genre),
    univers: str(g.univers),
    plateformes: Array.isArray(g.plateformes) ? g.plateformes : [],
    screenshots: Array.isArray(g.screenshots) ? g.screenshots.slice(0, 10) : [],
    trailer: str(g.trailer),
    trailerThumb: str(g.trailerThumb),
    trailerYoutube: str(g.trailerYoutube),
    sortieISO: str(g.sortieISO),
    sortiePrec: str(g.sortiePrec),
    dispo: !!g.dispo,
    gratuit: !!g.gratuit,
    gratuitMention: str(g.gratuitMention),
    bonPlan: !!g.bonPlan,
    bienNote: !!g.bienNote,
    comingSoon: g.comingSoon == null ? null : !!g.comingSoon,
    prix: g.prix ?? null,
    prixSteam: g.prixSteam == null ? null : Number(g.prixSteam),
    prixPsn: g.prixPsn ?? null,
    reducPct: Number(g.reducPct || 0),
    note: num(g.note),
    noteSource: str(g.noteSource),
    metacritic: num(g.metacritic),
    steamPct: num(g.steamPct),
    steamAvis: num(g.steamAvis),
    joueursSteam: num(g.joueursSteam),
    igdbVotes: num(g.igdbVotes),
    modes: g.modes ?? null,
    modesDetail: g.modesDetail ?? null,
    nbJoueurs: str(g.nbJoueurs),
    nbJoueursMax: num(g.nbJoueursMax),
    joueursLocalMax: num(g.joueursLocalMax),
    joueursOnlineMax: num(g.joueursOnlineMax),
    themes: str(g.themes),
    developpeur: str(g.developpeur),
    editeur: str(g.editeur),
    description: str(g.description),
    envergure: str(g.envergure),
    dureeVie: str(g.dureeVie),
    tailleEquipe: str(g.tailleEquipe),
    urlSteam: str(g.urlSteam),
    urlStore: str(g.urlStore),
    urlPsn: str(g.urlPsn),
    reel: str(g.reel),
    createur: str(g.createur),
    ajouteLe: str(g.ajouteLe),
  };
}
