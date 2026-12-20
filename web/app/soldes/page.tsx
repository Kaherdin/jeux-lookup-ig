import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { getUserLists } from "@/lib/store";
import { SiteHeader } from "@/components/site-header";
import { gameHref } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * Les rabais du jour. Deux blocs, dans l'ordre de ce qui compte :
 *   1. les jeux de MES listes en promo — ceux que j'ai déjà choisis ;
 *   2. les plus gros rabais du catalogue sur des jeux bien notés.
 * Ce que je possède déjà n'y figure jamais : une promo sur un jeu acquis ne sert à rien.
 * Seuls les prix relevés depuis moins de 3 jours comptent — un « -75 % » de septembre
 * n'est pas une promo, c'est un souvenir.
 */
type Prix = {
  meilleur?: number; regulier?: number | null; devise?: string; store?: string;
  reducPct?: number; plusBasHisto?: number | null; finPromo?: string | null; url?: string; majLe?: string;
};
type Ligne = { id: string; titre: string; image: string | null; note: number | null; prix: Prix; listes: string[] };

const FRAIS_MS = 3 * 24 * 3600 * 1000;
const fmt = (n: number | null | undefined, d = "CHF") =>
  n == null ? "—" : new Intl.NumberFormat("fr-CH", { style: "currency", currency: d }).format(n);
const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long" });

export default async function SoldesPage() {
  const session = await getSession();
  const user = session?.user ?? null;
  const mesListes = user ? await getUserLists(user.id) : [];
  const idsListes = mesListes.filter((l) => !l.filtre).map((l) => l.id);

  const rows = await prisma.game.findMany({
    where: { reducPct: { gt: 0 }, ...(user ? { ownerships: { none: { userId: user.id } } } : {}) },
    select: {
      id: true, titre: true, image: true, note: true, prix: true,
      items: { where: { listId: { in: idsListes } }, select: { list: { select: { name: true } } } },
    },
  });

  const maintenant = Date.now();
  const lignes: Ligne[] = rows
    .map((g) => ({ ...g, prix: (g.prix ?? {}) as Prix, listes: g.items.map((i) => i.list.name) }))
    .filter((g) => g.prix.majLe && maintenant - new Date(g.prix.majLe).getTime() < FRAIS_MS && g.prix.meilleur != null);

  const parRabais = (a: Ligne, b: Ligne) => (b.prix.reducPct ?? 0) - (a.prix.reducPct ?? 0) || (b.note ?? 0) - (a.note ?? 0);
  const dansMesListes = lignes.filter((g) => g.listes.length).sort(parRabais);
  const gros = lignes
    .filter((g) => !g.listes.length && (g.prix.reducPct ?? 0) >= 50 && (g.note ?? 0) >= 80)
    .sort(parRabais)
    .slice(0, 40);
  const releve = lignes.map((g) => g.prix.majLe!).sort().at(-1);

  return (
    <>
      <SiteHeader currentSlug="" currentName="Soldes" />
      <main className="mx-auto max-w-[1200px] px-4 py-6 pb-24">
        <h1 className="text-2xl font-bold tracking-tight">💸 Soldes du jour</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {lignes.length} jeux en promo{releve ? ` · prix relevés le ${jour(releve)}` : ""} · source IsThereAnyDeal (Steam, Epic, GOG…)
          {user ? " · ce que tu possèdes déjà est masqué" : ""}
        </p>

        <Bloc titre="Dans mes listes" vide={user ? "Aucun jeu de tes listes n'est en promo aujourd'hui." : "Connecte-toi pour voir les promos de tes listes."}
          jeux={dansMesListes} avecListes />
        <Bloc titre="Gros rabais bien notés" sousTitre="-50 % ou plus, note ≥ 80" vide="Rien sous ce seuil aujourd'hui." jeux={gros} />
      </main>
    </>
  );
}

function Bloc({ titre, sousTitre, vide, jeux, avecListes }: {
  titre: string; sousTitre?: string; vide: string; jeux: Ligne[]; avecListes?: boolean;
}) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">
        {titre} <span className="text-sm font-normal text-muted-foreground">({jeux.length}){sousTitre ? ` · ${sousTitre}` : ""}</span>
      </h2>
      {jeux.length === 0 ? (
        <p className="text-sm text-muted-foreground">{vide}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {jeux.map((g) => <Carte key={g.id} g={g} avecListes={avecListes} />)}
        </div>
      )}
    </section>
  );
}

function Carte({ g, avecListes }: { g: Ligne; avecListes?: boolean }) {
  const p = g.prix;
  const d = p.devise ?? "CHF";
  const auPlusBas = p.plusBasHisto != null && p.meilleur != null && p.meilleur <= p.plusBasHisto;
  return (
    <div className="flex gap-3 rounded-lg border p-2.5 transition hover:bg-muted/40">
      <Link href={gameHref(null, g.titre)} className="relative aspect-video w-[120px] shrink-0 overflow-hidden rounded-md bg-muted">
        {g.image && <img src={g.image} loading="lazy" alt="" className="h-full w-full object-cover" />}
        <span className="absolute left-1 top-1 rounded bg-emerald-600 px-1.5 py-0.5 text-xs font-bold text-white">-{p.reducPct}%</span>
      </Link>
      <div className="min-w-0 flex-1 space-y-0.5">
        <Link href={gameHref(null, g.titre)} className="block truncate font-bold hover:text-primary hover:underline">{g.titre}</Link>
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-bold text-emerald-500">{fmt(p.meilleur, d)}</span>
          {p.regulier != null && <span className="text-xs text-muted-foreground line-through">{fmt(p.regulier, d)}</span>}
          {p.url ? (
            <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground hover:text-foreground hover:underline">
              {p.store} ↗
            </a>
          ) : <span className="text-xs text-muted-foreground">{p.store}</span>}
        </div>
        <div className="text-xs text-muted-foreground">
          {auPlusBas ? <span className="font-semibold text-amber-500">🔥 plus bas historique</span> : <>plus bas : {fmt(p.plusBasHisto, d)}</>}
          {p.finPromo && <> · jusqu&apos;au {jour(p.finPromo)}</>}
          {g.note != null && <> · ⭐ {g.note}</>}
        </div>
        {avecListes && <div className="truncate text-xs text-muted-foreground">dans {g.listes.join(", ")}</div>}
      </div>
    </div>
  );
}
