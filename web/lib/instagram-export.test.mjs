// Test du lecteur d'export Instagram :
//   npx tsx lib/instagram-export.test.mjs [chemin/vers/saved_posts.json]
//
// Sans argument, on teste sur des échantillons construits ici, recopiés de la forme réelle
// des exports de juillet et septembre 2026. Avec un fichier, on vérifie en plus qu'un vrai
// export se lit en entier et que l'encodage est réparé.
import { readFileSync } from 'node:fs';
import { lireExport, reparerTexte, codeInstagram, urlInstagram, dedoublonner } from './instagram-export.mjs';

let echecs = 0;
function verifie(nom, ok, detail = '') {
  console.log(`${ok ? '✅' : '❌'} ${nom}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) echecs++;
}

// l'encodage de Meta : UTF-8 relu comme du latin-1
const casse = (s) => String.fromCharCode(...new TextEncoder().encode(s));

verifie('les accents cassés sont réparés', reparerTexte(casse('après la défaite')) === 'après la défaite');
verifie('les emojis cassés sont réparés', reparerTexte(casse('money 😭')) === 'money 😭');
verifie('un texte déjà propre ne bouge pas', reparerTexte('déjà propre 🎮') === 'déjà propre 🎮');
verifie('un latin-1 légitime qui n\'est pas de l\'UTF-8 ne bouge pas', reparerTexte('café') === 'café');

verifie('code depuis un reel', codeInstagram('https://www.instagram.com/reel/DdUvLc3Sic1/') === 'DdUvLc3Sic1');
verifie('code depuis un post partagé avec ?igsh', codeInstagram('https://instagram.com/p/Da_eFQ2oPPJ/?igsh=abc') === 'Da_eFQ2oPPJ');
verifie('code depuis un lien /compte/reel/', codeInstagram('https://www.instagram.com/lunium_/reel/DdJ7CUKlBeI/') === 'DdJ7CUKlBeI');
verifie('les /reels/ deviennent /reel/', urlInstagram('https://www.instagram.com/reels/DdJ7CUKlBeI/') === 'https://www.instagram.com/reel/DdJ7CUKlBeI/');
verifie('un lien qui n\'est pas une publication est refusé', urlInstagram('https://www.instagram.com/lunium_/') === null);

const nouveau = [
  {
    timestamp: 1789564002,
    label_values: [
      { label: 'URL', value: 'https://www.instagram.com/reel/DdUvLc3Sic1/', href: 'https://www.instagram.com/reel/DdUvLc3Sic1/' },
      { label: 'Caption', value: casse('Dear Passengers est un jeu coop 🎮') },
      { label: 'Title', value: '' },
      { label: 'Caption', value: 'doublon que Meta écrit parfois' },
      { title: 'Owner', dict: [{ title: '', dict: [{ label: 'URL', value: '' }, { label: 'Name', value: 'x' }, { label: 'Username', value: 'petitjusgames' }] }] },
    ],
    fbid: '1',
  },
  // même publication sauvegardée une seconde fois : une seule entrée
  { timestamp: 1789000000, label_values: [{ label: 'URL', value: 'https://www.instagram.com/reel/DdUvLc3Sic1/?igsh=zz' }] },
  { timestamp: 1789500000, label_values: [{ label: 'URL', value: 'https://www.instagram.com/p/Da_eFQ2oPPJ/' }] },
  { timestamp: 1, label_values: [{ label: 'Caption', value: 'sans lien : ignoré' }] },
];
{
  const posts = lireExport(nouveau);
  verifie('format 2026 : une entrée par publication', posts.length === 2, `${posts.length} entrées`);
  verifie('format 2026 : la légende est lue et réparée', posts[0].legende === 'Dear Passengers est un jeu coop 🎮', posts[0].legende);
  verifie('format 2026 : l\'auteur est lu', posts[0].auteur === 'petitjusgames');
  verifie('format 2026 : la date de favori est lue', posts[0].le === '2026-09-16T13:06:42.000Z', posts[0].le);
  verifie('le plus récent d\'abord', posts[0].url.endsWith('DdUvLc3Sic1/'));
}

const ancien = {
  saved_saved_media: [
    { title: 'lunium_', string_map_data: { 'Saved on': { href: 'https://www.instagram.com/reel/Da5ry4FMH6T/', timestamp: 1784424767 } } },
  ],
};
{
  const posts = lireExport(ancien);
  verifie('ancien format : lien, auteur et date', posts.length === 1 && posts[0].auteur === 'lunium_' && !!posts[0].le);
  verifie('ancien format : pas de légende', posts[0]?.legende === '');
}

{
  // la même publication vue par l'ancien export (sans légende) et par un export récent
  const fusion = dedoublonner([...lireExport(ancien), ...lireExport([
    { timestamp: 1784500000, label_values: [{ label: 'URL', value: 'https://www.instagram.com/reel/Da5ry4FMH6T/' }, { label: 'Caption', value: 'Crimson Moon en coop' }] },
  ])]);
  verifie('deux exports qui se recoupent : une seule entrée', fusion.length === 1);
  verifie('…qui garde la légende de celui qui l\'a', fusion[0].legende === 'Crimson Moon en coop');
  verifie('…et l\'auteur de l\'autre', fusion[0].auteur === 'lunium_');
}

verifie('une semaine à un seul favori (objet nu, sans tableau) est lue',
  lireExport({ timestamp: 1784500000, label_values: [{ label: 'URL', value: 'https://www.instagram.com/reel/DgcNwxURI0X/' }] }).length === 1);
verifie('un contenu inattendu donne une liste vide', lireExport({ autre: 1 }).length === 0 && lireExport(null).length === 0);

const fichier = process.argv[2];
if (fichier) {
  const posts = lireExport(JSON.parse(readFileSync(fichier, 'utf8')));
  const avecLegende = posts.filter((p) => p.legende).length;
  const restesCasses = posts.filter((p) => /Ã.|â|ð/.test(p.legende)).length;
  console.log(`\n${fichier}\n   ${posts.length} publications, ${avecLegende} avec légende`);
  verifie('vrai export : lu en entier', posts.length > 0);
  verifie('vrai export : plus aucun caractère cassé', restesCasses === 0, `${restesCasses} légendes encore cassées`);
  for (const p of posts.slice(0, 5)) console.log(`   ${p.le?.slice(0, 10)} @${p.auteur} ${p.legende.replace(/\s+/g, ' ').slice(0, 70)}`);
}

if (echecs) {
  console.log(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log('\nTout est vert.');
