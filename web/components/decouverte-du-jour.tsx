import Link from "next/link";
import { Sparkles, Telescope } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { decouverteDuJour, SLUG_VEILLE } from "@/lib/veille.mjs";
import { gameHref } from "@/lib/utils";

type Prix = { meilleur?: number | null; devise?: string | null } | null;

const dateFr = (iso: string | null) => {
  if (!iso) return "date inconnue";
  const d = new Date(iso);
  if (isNaN(+d)) return iso;
  const futur = iso > new Date().toISOString().slice(0, 10);
  const txt = iso.length <= 7
    ? d.toLocaleDateString("fr-CH", { month: "long", year: "numeric" })
    : d.toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric" });
  return futur ? `sortie prévue ${txt}` : `sorti le ${txt}`;
};

/** Un jeu par jour, tiré de la Veille : le même toute la journée, jamais un jeu que j'ai. */
export async function DecouverteDuJour({ userId }: { userId: string | null }) {
  const g = await decouverteDuJour(prisma, userId).catch(() => null);
  if (!g) return null;
  const note = g.note ?? g.metacritic;
  const prix = (g.prix as Prix)?.meilleur ?? g.prixSteam;
  const lien = gameHref(g.depuisVeille ? SLUG_VEILLE : "decouvertes", g.titre);
  return (
    <section className="mb-5 overflow-hidden rounded-xl border bg-gradient-to-r from-primary/10 via-background to-background">
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
        {g.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={g.image} alt="" className="h-28 w-full shrink-0 rounded-lg object-cover sm:h-24 sm:w-44" />
        )}
        <div className="min-w-0 flex-1">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
            <Sparkles className="h-3.5 w-3.5" /> Découverte du jour{g.raison ? ` · ${g.raison}` : ""}
          </p>
          <Link href={lien} className="text-lg font-bold hover:underline">{g.titre}</Link>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {[dateFr(g.sortieISO), note ? `⭐ ${note}` : null, g.dureeVie, g.nbJoueurs ? `${g.nbJoueurs} joueurs` : null,
              prix != null ? (prix === 0 ? "gratuit" : `${prix.toFixed(2)} CHF`) : null].filter(Boolean).join(" · ")}
          </p>
          {g.description && <p className="mt-1 line-clamp-2 text-sm">{g.description}</p>}
        </div>
        <Link href={`/l/${SLUG_VEILLE}`} className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <Telescope className="h-4 w-4" /> Toute la veille
        </Link>
      </div>
    </section>
  );
}
