// Test du rapprochement Steam ↔ IGDB (aucun appel réseau) :
//   npx tsx lib/enrich.test.mjs
import { steamEstUnAutreJeu } from './enrich.mjs';

let echecs = 0;
const verifie = (nom, ok) => { console.log(`${ok ? '✅' : '❌'} ${nom}`); if (!ok) echecs++; };

verifie('« Orbitals » (Switch 2) n\'est pas « Orbital Sea »', steamEstUnAutreJeu('Orbitals', 'Orbital Sea', 'Orbitals'));
verifie('une édition reste le même jeu', !steamEstUnAutreJeu('Sekiro: Shadows Die Twice', 'Sekiro™: Shadows Die Twice - GOTY Edition', 'Sekiro: Shadows Die Twice'));
verifie('un ™ collé ne sépare pas le jeu de sa fiche', !steamEstUnAutreJeu('Puyo Puyo Tetris', 'Puyo Puyo™Tetris®', 'Puyo Puyo Tetris'));
verifie('apostrophe oubliée : même jeu', !steamEstUnAutreJeu('Baldurs Gate 3', "Baldur's Gate 3", "Baldur's Gate 3"));
verifie('titre inconnu d\'IGDB : on garde Steam', !steamEstUnAutreJeu('Orbitalz', 'Orbital Sea', 'Orbitals'));

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
