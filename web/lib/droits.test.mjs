// Test des droits sur une liste :
//   npx tsx lib/droits.test.mjs
//
// La promesse du milestone « Rôles et invitations » : un pote invité contribue, il ne
// casse rien ; et une liste collaborative se comporte exactement comme avant.
import { droits } from './droits.ts';

let echecs = 0;
function verifie(nom, attendu, obtenu) {
  const ok = Object.entries(attendu).every(([k, v]) => obtenu[k] === v);
  console.log(`${ok ? '✅' : '❌'} ${nom}${ok ? '' : ` — obtenu ${JSON.stringify(obtenu)}`}`);
  if (!ok) echecs++;
}

const moi = { id: 'moi' }, pote = { id: 'pote' }, inconnu = { id: 'inconnu' };
const maListe = { ownerId: 'moi' };
const collaborative = { ownerId: null };

verifie('visiteur sans compte sur ma liste : rien',
  { ajouter: false, gerer: false, administrer: false, supprimer: false }, droits(maListe, null));
verifie('compte quelconque sur ma liste : rien',
  { ajouter: false, gerer: false, administrer: false, supprimer: false, role: null }, droits(maListe, inconnu));
verifie('pote membre : ajoute, retire de la liste, n\'administre pas',
  { ajouter: true, gerer: true, administrer: false, supprimer: false, role: 'membre' }, droits(maListe, pote, 'membre'));
verifie('pote admin : administre, mais ne supprime pas la liste',
  { ajouter: true, gerer: true, administrer: true, supprimer: false, role: 'admin' }, droits(maListe, pote, 'admin'));
verifie('propriétaire : tout, même sans ligne de membre',
  { ajouter: true, gerer: true, administrer: true, supprimer: true, role: 'admin' }, droits(maListe, moi));
verifie('un rôle inconnu en base ne donne rien',
  { ajouter: false, gerer: false, role: null }, droits(maListe, pote, 'superadmin'));

verifie('liste collaborative, visiteur : ajoute, ne retire rien (comme avant)',
  { ajouter: true, gerer: false, administrer: false, supprimer: false }, droits(collaborative, null));
verifie('liste collaborative, compte : ajoute et retire, n\'administre pas (comme avant)',
  { ajouter: true, gerer: true, administrer: false, supprimer: false }, droits(collaborative, inconnu));

if (echecs) {
  console.log(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log('\nTout est vert.');
