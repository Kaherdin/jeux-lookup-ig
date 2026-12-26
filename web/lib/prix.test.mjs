// Test du relevé de prix quand ITAD refuse (réseau simulé) :
//   npx tsx lib/prix.test.mjs
import { releverPrix } from './prix.mjs';

let echecs = 0;
const verifie = (nom, ok) => { console.log(`${ok ? '✅' : '❌'} ${nom}`); if (!ok) echecs++; };

const itad = (refus) => async (u) => {
  u = String(u);
  const rep = (o, init) => new Response(JSON.stringify(o), init);
  if (u.includes('frankfurter')) return rep({ date: 'test', rates: { EUR: 1, USD: 1, GBP: 1 } });
  if (refus.reste-- > 0) return rep({}, { status: refus.statut, headers: { 'retry-after': '0' } });
  if (u.includes('/lookup/id/shop')) return rep({ 'app/1': 'x' });
  return rep([{ id: 'x', deals: [{ price: { amount: 5, currency: 'EUR' }, cut: 0, shop: { name: 'Steam' } }] }]);
};
const jeu = { id: 'a', titre: 'Jeu', steamAppId: '1', prix: null };
const passe = async (reste, statut) => { globalThis.fetch = itad({ reste, statut }); return releverPrix({}, [jeu], { ITAD_KEY: 'k' }, { ecrire: false }).catch((e) => e); };

verifie('ITAD refuse un instant : le prix est relevé quand même', (await passe(2, 429)).releves === 1);
verifie('ITAD refuse toujours : l\'erreur remonte', (await passe(9, 429)) instanceof Error);
verifie('une clé refusée ne se réessaie pas', /403/.test((await passe(1, 403)).message ?? ''));

if (echecs) { console.log(`\n${echecs} échec(s).`); process.exit(1); }
