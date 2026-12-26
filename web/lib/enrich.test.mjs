// Test du rapprochement Steam ↔ IGDB (aucun appel réseau) :
//   npx tsx lib/enrich.test.mjs
import { choisirIgdb, choisirSteam, steamEstUnAutreJeu, titreAvecAccroche } from './enrich.mjs';

let echecs = 0;
const verifie = (nom, ok) => { console.log(`${ok ? '✅' : '❌'} ${nom}`); if (!ok) echecs++; };

verifie('« Orbitals » (Switch 2) n\'est pas « Orbital Sea »', steamEstUnAutreJeu('Orbitals', 'Orbital Sea', 'Orbitals'));
verifie('une édition reste le même jeu', !steamEstUnAutreJeu('Sekiro: Shadows Die Twice', 'Sekiro™: Shadows Die Twice - GOTY Edition', 'Sekiro: Shadows Die Twice'));
verifie('un ™ collé ne sépare pas le jeu de sa fiche', !steamEstUnAutreJeu('Puyo Puyo Tetris', 'Puyo Puyo™Tetris®', 'Puyo Puyo Tetris'));
verifie('apostrophe oubliée : même jeu', !steamEstUnAutreJeu('Baldurs Gate 3', "Baldur's Gate 3", "Baldur's Gate 3"));
verifie('titre inconnu d\'IGDB : on garde Steam', !steamEstUnAutreJeu('Orbitalz', 'Orbital Sea', 'Orbitals'));

const nom = (titre, ...noms) => choisirSteam(titre, noms.map((name, id) => ({ id, name })))?.name ?? null;
verifie('le jeu passe devant sa bande-son', nom('Probably Stolen', 'Probably Stolen - Cyberpunk Shopkeeper Sim', 'Probably Stolen Soundtrack') === 'Probably Stolen - Cyberpunk Shopkeeper Sim');
verifie('une démo seule n\'est pas le jeu', nom('Deadzone Rogue 2', 'Deadzone Rogue 2 Demo') === null);
verifie('une démo cherchée se trouve', nom('Deadzone Rogue 2 Demo', 'Deadzone Rogue 2', 'Deadzone Rogue 2 Demo') === 'Deadzone Rogue 2 Demo');
verifie('titre d\'un seul mot : pas de sous-titre deviné', nom('Portal', 'Portal: The Very Long Unofficial Story') === null);
verifie('faux match toujours refusé', nom('God of War II', 'WarOfGods 2') === null);

const id = (titre, ...items) => choisirSteam(titre, items)?.id ?? null;
verifie('l\'extension ne prend pas la place du jeu', id('Divinity: Original Sin 2',
  { id: 715950, name: 'Divinity: Original Sin 2 - Divine Ascension', type: 4, parent: 435150 },
  { id: 435150, name: 'Divinity: Original Sin 2 - Definitive Edition', type: 0 }) === 435150);
verifie('bande-son seule : on remonte au jeu', id('Big Crown: Showdown', { id: 1005040, name: 'Big Crown®: Showdown - OST', type: 4, parent: 793360 }) === 793360);
verifie('une extension cherchée par son nom se trouve', id('Pathfinder: Kingmaker — Bloody Mess', { id: 965950, name: 'Pathfinder: Kingmaker — Bloody Mess', type: 4, parent: 640820 }) === 965950);

verifie('une bande-annonce se lit sans IA', !titreAvecAccroche('Stepball - Official Release Date Trailer (formerly Rabona)') && !titreAvecAccroche('Hades II | Launch Trailer'));
verifie('une accroche se repère, avant ou après le jeu', ['A Zombie Bunker Survival Sandbox With a LOT To Love! - DRUDGE', 'Fantastic Shady Shopkeeping Simulator | Probably Stolen', 'Shift at Midnight - Everyone Sus Yo', 'Playing Path of Exile 2 Blind as a Brand New Player'].every(titreAvecAccroche));

verifie('une suite n\'est pas le premier jeu', id('Beach Buggy Racing', { id: 1230800, name: 'Beach Buggy Racing 2: Island Adventure', type: 0 }, { id: 1721630, name: 'Beach Buggy Racing 2: Oddball Car Pack', type: 4, parent: 1230800 }) === null);
verifie('un jeu vendu seul mais rangé en extension se trouve', id('Halo: Combat Evolved', { id: 1064221, name: 'Halo: Combat Evolved Anniversary', type: 4, parent: 976730 }) === 1064221);

const ig = (igdbId, igdbName, ...steamIds) => ({ igdbId, igdbName, steamIds });
verifie('deux jeux du même nom : le numéro Steam tranche', choisirIgdb('Against the Storm', '1336490', ig(147519, 'Against the Storm', '1336490'), ig(299731, 'Against the Storm')).igdbId === 147519);
verifie('une autre édition ne remplace pas le jeu cherché', choisirIgdb('Persona 5', '1687950', ig(114283, 'Persona 5 Royal', '1687950'), ig(9927, 'Persona 5')).igdbId === 9927);
verifie('même nom mais autre page Steam : ce n\'est pas lui', choisirIgdb('Nebula', '5425390', null, ig(1, 'Nebula', '42')) === null);
verifie('numéro inconnu d\'IGDB : le nom suffit', choisirIgdb('Kill Fee', '5591630', null, ig(2, 'Kill Fee')).igdbId === 2);

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
