// Test de la fusion « bibliothèque → catalogue » :
//   npx tsx lib/completer.test.mjs
//
// La promesse vérifiée : importer sa bibliothèque ne détruit JAMAIS ce que l'enrichissement
// a trouvé. Elle ne fait que boucher les trous.
import { completer, rafraichir } from './completer.mjs';
import { toRow } from './game-row.mjs';

let echecs = 0;
function verifie(nom, ok, detail = '') {
  console.log(`${ok ? '✅' : '❌'} ${nom}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) echecs++;
}

// une fiche enrichie telle qu'elle vit en base
const enrichie = toRow({
  titre: 'Hades II', igdbId: '217590', steamAppId: '1145350',
  image: 'https://cdn.steam/1145350/header.jpg', genre: 'Roguelike',
  plateformes: ['PC', 'PS5', 'Switch'], note: 91, noteSource: 'IGDB critiques',
  modes: { solo: true, coop: false, pvp: false, multi: false },
  prix: { meilleur: 25, devise: 'CHF' }, prixSteam: 28, description: 'Une sorcière…',
  dispo: true, bienNote: true, dureeVie: '~40h', ajouteLe: '2026-07-13',
});

// la même chose vue par un import Steam : titre, vignette, machine — et c'est tout
const ligneSteam = toRow({
  titre: 'Hades II', image: 'https://cdn.steam/1145350/autre.jpg',
  plateformes: ['PC (Steam)'], steamAppId: '1145350', ajouteLe: '2026-09-19',
});

{
  const maj = completer(enrichie, ligneSteam);
  verifie('une fiche enrichie ne perd rien à un import Steam', Object.keys(maj).length === 0,
    `champs écrits : ${Object.keys(maj).join(', ')}`);
}

{
  // même fiche, mais le lien Steam n'avait jamais été trouvé
  const sansSteam = { ...enrichie, steamAppId: null };
  const maj = completer(sansSteam, ligneSteam);
  verifie('le lien Steam manquant est complété', maj.steamAppId === '1145350');
  verifie('…et rien d\'autre', Object.keys(maj).length === 1, Object.keys(maj).join(', '));
}

{
  // fiche nue (entrée par un ancien import) : la vignette et la machine sont bienvenues
  const nue = toRow({ titre: 'Jeu obscur' });
  const maj = completer(nue, toRow({ titre: 'Jeu obscur', image: 'x.jpg', plateformes: ['PS5'] }));
  verifie('une fiche nue reçoit la vignette', maj.image === 'x.jpg');
  verifie('une fiche nue reçoit la machine', maj.plateformes?.[0] === 'PS5');
}

{
  const maj = completer(enrichie, { ...ligneSteam, titre: 'HADES II', ajouteLe: '2030-01-01' });
  verifie('le titre et la date d\'ajout de la fiche ne bougent pas', !('titre' in maj) && !('ajouteLe' in maj));
}

{
  // les booléens et les zéros de toRow() ne sont pas des informations
  const nue = { ...toRow({ titre: 'Jeu obscur' }), dispo: null, reducPct: null };
  const maj = completer(nue, toRow({ titre: 'Jeu obscur' }));
  verifie('un false ou un 0 venus de toRow() ne s\'écrivent pas', !('dispo' in maj) && !('reducPct' in maj),
    Object.keys(maj).join(', '));
}

{
  // rafraîchissement le jour où ITAD ne répond pas : note fraîche, prix d'hier conservé
  const frais = toRow({ titre: 'Hades II', note: 93, prix: null, genre: 'Roguelike', dispo: false });
  const maj = rafraichir(enrichie, frais);
  verifie('rafraîchir : la valeur fraîche remplace l\'ancienne', maj.note === 93);
  verifie('rafraîchir : une source muette n\'efface pas le prix connu', !('prix' in maj));
  verifie('rafraîchir : les drapeaux recalculés suivent la donnée fraîche', maj.dispo === false);
  verifie('rafraîchir : le titre et la date d\'ajout ne bougent pas', !('titre' in maj) && !('ajouteLe' in maj));
}

if (echecs) {
  console.log(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log('\nTout est vert.');
