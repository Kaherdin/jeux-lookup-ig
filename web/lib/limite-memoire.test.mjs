// Test du limiteur de secours :
//   npx tsx lib/limite-memoire.test.mjs
import { limiteMemoire } from './limite-memoire.mjs';

let echecs = 0;
const verifie = (nom, ok) => { console.log(`${ok ? '✅' : '❌'} ${nom}`); if (!ok) echecs++; };

const l = limiteMemoire({ max: 2, fenetreMs: 1000 });
verifie('les premiers passages sont autorisés', l('a', 0) && l('a', 10));
verifie('au-delà du maximum : refusé', !l('a', 20));
verifie('une autre clé garde son propre compteur', l('b', 20));
verifie('un refus ne prolonge pas la punition', l('a', 1001));
verifie('la fenêtre glisse, elle ne repart pas à zéro', !l('a', 1005) && l('a', 1011));

const petit = limiteMemoire({ max: 1, fenetreMs: 1000, maxCles: 2 });
petit('x', 0); petit('y', 1); petit('z', 2);
verifie('la mémoire est bornée : la clé la plus ancienne sort', petit('x', 3) && !petit('z', 4));

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
