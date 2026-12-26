/**
 * Limiteur de secours, en mémoire : fenêtre glissante par clé. Il ne protège qu'UNE
 * instance du serveur (Vercel peut en avoir plusieurs), donc moins bien qu'Upstash — mais
 * sans lui, une base Upstash supprimée ou en panne laissait passer n'importe quel visiteur
 * sur des analyses facturées, sans aucune limite et sans que rien ne le signale.
 */
export function limiteMemoire({ max, fenetreMs, maxCles = 5000 }) {
  /** @type {Map<string, number[]>} */
  const passages = new Map();
  return function autorise(cle, maintenant = Date.now()) {
    const recents = (passages.get(cle) ?? []).filter((t) => t > maintenant - fenetreMs);
    const ok = recents.length < max;
    if (ok) recents.push(maintenant);
    passages.delete(cle); // réinsérée en fin : la première clé de la Map est la plus ancienne
    passages.set(cle, recents);
    if (passages.size > maxCles) passages.delete(passages.keys().next().value);
    return ok;
  };
}
