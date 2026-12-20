import Link from "next/link";
import { getSession } from "@/lib/session";
import { soldesDuJour, type LigneSolde as Ligne } from "@/lib/soldes";
import { SiteHeader } from "@/components/site-header";
import { gameHref } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Les rabais du jour : mes listes d'abord, puis les gros rabais bien notés (lib/soldes.ts). */
const fmt = (n: number | null | undefined, d = "CHF") =>
  n == null ? "—" : new Intl.NumberFormat("fr-CH", { style: "currency", currency: d }).format(n);
const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long" });

export default async function SoldesPage() {
  const session = await getSession();
  const user = session?.user ?? null;
  const { total, dansMesListes, gros, releve } = await soldesDuJour(user?.id ?? null);

  return (
    <>
      <SiteHeader currentSlug="" currentName="Soldes" />
      <main className="mx-auto max-w-[1200px] px-4 py-6 pb-24">
        <h1 className="text-2xl font-bold tracking-tight">💸 Soldes du jour</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {total} jeux en promo{releve ? ` · prix relevés le ${jour(releve)}` : ""} · source IsThereAnyDeal (Steam, Epic, GOG…)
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
