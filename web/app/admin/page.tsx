import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { estAdmin } from "@/lib/admin";
import { etatCatalogue, COUT_PAR_JEU_USD } from "@/lib/admin-stats";
import { SiteHeader } from "@/components/site-header";
import { AdminEnrichissement } from "@/components/admin-enrichissement";
import { AdminAcces } from "@/components/admin-acces";
import { AdminSources } from "@/components/admin-sources";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const n = (x: number) => x.toLocaleString("fr-CH");

export default async function Page() {
  const session = await getSession();
  // une page qui n'existe pas pour qui n'est pas admin, plutôt qu'un refus qui l'annonce
  if (!estAdmin(session?.user)) notFound();
  const [e, sources] = await Promise.all([
    etatCatalogue(),
    prisma.veilleSource.findMany({ orderBy: [{ active: "desc" }, { nom: "asc" }] }),
  ]);

  const tuiles: [string, string, string?][] = [
    ["Jeux au catalogue", n(e.jeux)],
    ["Fiches nues", n(e.nues), "importées d'une bibliothèque, jamais enrichies"],
    ["Pas rafraîchies depuis 90 j", n(e.anciennes), "prix et notes ont pu bouger"],
    ["Sans durée de vie", n(e.sansDuree), "enrichies sans IA, ou l'IA n'a pas su"],
    ["Comptes", n(e.utilisateurs)],
    ["Listes", n(e.listes)],
    ["Jeux possédés (Steam, PSN)", n(e.possessions)],
  ];

  return (
    <>
      <SiteHeader currentSlug="" currentName="Administration" />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <h1 className="text-2xl font-bold tracking-tight">Administration</h1>
        <p className="mt-1 text-sm text-muted-foreground">Réservé aux admins du catalogue (ADMIN_EMAILS).</p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tuiles.map(([label, valeur, aide]) => (
            <div key={label} className="rounded-xl border p-3">
              <div className="text-2xl font-bold tabular-nums">{valeur}</div>
              <div className="text-sm font-medium">{label}</div>
              {aide && <div className="mt-0.5 text-xs text-muted-foreground">{aide}</div>}
            </div>
          ))}
        </div>

        <h2 className="mt-8 text-lg font-semibold">Accès aux API</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Chaque service est appelé pour de vrai : une clé posée mais refusée (restreinte par référent, quota épuisé,
          révoquée) ne se voit pas autrement.
        </p>
        <AdminAcces />

        <h2 className="mt-8 text-lg font-semibold">Enrichir le catalogue</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Les API de jeux (Steam, IGDB, IsThereAnyDeal) sont gratuites ; seul l&apos;appel à Claude Haiku coûte,
          environ {COUT_PAR_JEU_USD * 1000} $ pour 1000 jeux. Le mode sans IA ne coûte rien, mais laisse vides la durée
          de vie, l&apos;envergure et parfois le nombre de joueurs. Tout avance par lots de 8 : ferme l&apos;onglet pour arrêter.
        </p>
        <AdminEnrichissement nues={e.nues} anciennes={e.anciennes} coutParJeu={COUT_PAR_JEU_USD} />

        <h2 className="mt-8 text-lg font-semibold">Sources de veille</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Lues chaque lundi matin. Les jeux neufs qui te ressemblent arrivent dans ta liste « Veille ».
        </p>
        <AdminSources sources={sources} />

        <h2 className="mt-8 text-lg font-semibold">Favoris Instagram</h2>
        {e.instagram ? (
          <p className="mt-1 text-sm text-muted-foreground">
            {Object.entries(e.instagram).map(([statut, c]) => `${c} ${statut}`).join(" · ") || "aucune publication lue pour l'instant"}
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">La mémoire des publications n&apos;existe pas encore (migration à jouer).</p>
        )}
      </main>
    </>
  );
}
