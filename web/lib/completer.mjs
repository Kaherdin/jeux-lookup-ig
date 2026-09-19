/**
 * Ce qu'un import de BIBLIOTHÈQUE (Steam, PlayStation) a le droit de changer sur une fiche
 * déjà au catalogue : rien d'autre que les trous.
 *
 * Une bibliothèque ne sait presque rien d'un jeu — un titre, une vignette, une machine.
 * Écrire ces lignes par-dessus une fiche enrichie remettait à zéro sa note, ses prix, ses
 * modes et sa description : importer ses 400 jeux Steam aurait vidé autant de fiches.
 * On ne remplit donc qu'un champ VIDE avec une valeur qui dit quelque chose.
 *
 * Le titre et la date d'ajout restent ceux de la fiche : ce sont son identité et son
 * histoire, pas des informations qu'une bibliothèque pourrait corriger.
 */
const INTOUCHABLES = new Set(["cle", "titre", "ajouteLe"]);

const vide = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/** une valeur qui apprend quelque chose — un booléen à false ou un 0 n'apprennent rien */
const parlante = (v) => !vide(v) && v !== false && v !== 0;

/**
 * @param {Record<string, unknown>} existant la fiche en base
 * @param {Record<string, unknown>} entrant la ligne importée, déjà passée par toRow()
 * @returns {Record<string, unknown>} les seuls champs à écrire (objet vide = rien à faire)
 */
export function completer(existant, entrant) {
  const maj = {};
  for (const [k, v] of Object.entries(entrant)) {
    if (INTOUCHABLES.has(k)) continue;
    if (vide(existant[k]) && parlante(v)) maj[k] = v;
  }
  return maj;
}

/**
 * Ce qu'un RAFRAÎCHISSEMENT (enrichissement par lots) écrit sur une fiche : les valeurs
 * fraîches, sauf là où la source n'a rien rendu. Un rafraîchissement le jour où ITAD ou
 * IGDB ne répond pas ne doit pas effacer le prix ou la note connus la veille. Les drapeaux
 * (dispo, bon plan…) sont recalculés et suivent donc toujours la donnée fraîche.
 */
export function rafraichir(existant, entrant) {
  const maj = {};
  for (const [k, v] of Object.entries(entrant)) {
    if (INTOUCHABLES.has(k)) continue;
    if (vide(v) && !vide(existant[k])) continue;
    maj[k] = v;
  }
  return maj;
}
