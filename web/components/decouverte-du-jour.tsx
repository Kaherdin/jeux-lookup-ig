import Link from "next/link";
import { Sparkles, Telescope } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { decouvertesDuJour, SLUG_VEILLE } from "@/lib/veille.mjs";
import { gameHref } from "@/lib/utils";
import { BandeAnnonce } from "@/components/bande-annonce";

type Prix = { meilleur?: number | null; devise?: string | null } | null;
type Jeu = Awaited<ReturnType<typeof decouvertesDuJour>>[number];

const dateFr = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(+d)) return iso;
  const futur = iso > new Date().toISOString().slice(0, 10);
  const txt = iso.length <= 7
    ? d.toLocaleDateString("fr-CH", { month: "long", year: "numeric" })
    : d.toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric" });
  return futur ? `sortie prévue ${txt}` : `sorti le ${txt}`;
};
const lienDe = (g: Jeu) => gameHref(g.depuisVeille ? SLUG_VEILLE : "decouvertes", g.titre);
const prixDe = (g: Jeu) => {
  const p = (g.prix as Prix)?.meilleur ?? g.prixSteam;
  return p == null ? null : p === 0 ? "gratuit" : `${p.toFixed(2)} CHF`;
};
const noteDe = (g: Jeu) => g.note ?? g.metacritic;

/** Cinq jeux par jour, tirés de la Veille : les mêmes toute la journée, jamais un jeu que j'ai. */
export async function DecouverteDuJour({ userId }: { userId: string | null }) {
  const jeux = await decouvertesDuJour(prisma, userId).catch(() => []);
  if (!jeux.length) return null;
  const [v, ...autres] = jeux;
  return (
    <section className="mb-5 rounded-xl border bg-gradient-to-br from-primary/10 via-card to-card p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-primary">
          <Sparkles className="h-4 w-4" /> Découvertes du jour
        </h2>
        <Link href={`/l/${SLUG_VEILLE}`} className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <Telescope className="h-4 w-4" /> Toute la veille
        </Link>
      </div>

      {/* téléphone : une seule bande à faire glisser, sinon la recherche est à plus d'un écran */}
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-4 md:overflow-visible md:px-0">
        {/* la vedette : bande-annonce si on en a une */}
        <div className="w-[78%] min-w-0 shrink-0 snap-start md:w-auto">
          {v.trailerYoutube ? <BandeAnnonce id={v.trailerYoutube} titre={v.titre} image={v.image} />
            : v.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.image} alt="" className="aspect-video w-full rounded-lg object-cover" />
            )}
          <div className="mt-2.5">
            {v.raison && <p className="text-xs font-semibold uppercase tracking-wide text-primary">{v.raison}</p>}
            <Link href={lienDe(v)} className="text-lg font-bold leading-tight hover:underline">{v.titre}</Link>
            <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground md:line-clamp-none">
              {[dateFr(v.sortieISO), noteDe(v) ? `⭐ ${noteDe(v)}` : null, v.dureeVie, v.nbJoueurs ? `${v.nbJoueurs} joueur${v.nbJoueurs === "1" ? "" : "s"}` : null, prixDe(v)]
                .filter(Boolean).join(" · ")}
            </p>
            {v.description && <p className="mt-1 hidden text-sm md:line-clamp-2">{v.description}</p>}
          </div>
        </div>

        {/* les quatre autres, en vignettes */}
        <ul className="contents gap-3 self-start md:grid md:grid-cols-2">
          {autres.map((g) => (
            <li key={g.id} className="w-[62%] min-w-0 shrink-0 snap-start md:w-auto">
              <Link href={lienDe(g)} className="group block">
                {g.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={g.image} alt="" className="aspect-video w-full rounded-md object-cover transition group-hover:opacity-85" />
                ) : <div className="aspect-video w-full rounded-md bg-muted" />}
                <p className="mt-1.5 truncate text-sm font-semibold group-hover:underline">{g.titre}</p>
              </Link>
              <p className="truncate text-xs text-muted-foreground">
                {[g.raison, noteDe(g) ? `⭐ ${noteDe(g)}` : null, prixDe(g)].filter(Boolean).join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
