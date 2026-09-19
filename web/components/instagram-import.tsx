"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Upload } from "lucide-react";
import { importerInstagram } from "@/app/actions/instagram";
import { lireExport } from "@/lib/instagram-export.mjs";
import { Button } from "@/components/ui/button";

type Post = { url: string; legende: string; auteur: string | null; le: string | null };
type Bilan = { lues: number; ajoutes: string[]; dejaAuCatalogue: string[]; sansJeu: number; nonReconnus: string[]; erreurs: number };

/**
 * Import d'un export Instagram à la main. La relève quotidienne fait la même chose depuis
 * le Drive ; ceci sert au rattrapage, ou tant que le compte de service n'est pas branché.
 */
export function InstagramImport({ releveActive }: { releveActive: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [bilan, setBilan] = useState<Bilan | null>(null);

  async function lire(f: File) {
    setBilan(null);
    try {
      const lus = lireExport(JSON.parse(await f.text())) as Post[];
      if (!lus.length) toast.error("Aucune publication dans ce fichier — c'est bien saved_posts.json ?");
      setPosts(lus.length ? lus : null);
    } catch {
      toast.error("Fichier illisible : il faut le saved_posts.json de l'export (format JSON).");
      setPosts(null);
    }
  }

  async function importer() {
    if (!posts) return;
    setEnCours(true);
    const total: Bilan = { lues: 0, ajoutes: [], dejaAuCatalogue: [], sansJeu: 0, nonReconnus: [], erreurs: 0 };
    setBilan(total);
    try {
      // Par paquets de 40 : une action serveur refuse plus d'1 Mo, et un export complet
      // en pèse presque 2. Dans chaque paquet, une passe courte par appel, qu'on relance
      // tant qu'il reste du travail et qu'on avance.
      for (let i = 0; i < posts.length; i += 40) {
        const paquet = posts.slice(i, i + 40);
        for (let tour = 0; tour < 30; tour++) {
          const r = await importerInstagram({ posts: paquet });
          if (r?.serverError) throw new Error(r.serverError);
          const d = r?.data;
          if (!d) throw new Error("Réponse vide du serveur.");
          total.lues += d.lues;
          total.ajoutes.push(...d.ajoutes);
          total.dejaAuCatalogue.push(...d.dejaAuCatalogue);
          total.sansJeu += d.sansJeu;
          total.nonReconnus.push(...d.nonReconnus);
          total.erreurs += d.erreurs;
          setBilan({ ...total });
          if (!d.restantes || !d.lues) break;
        }
      }
      toast.success(`${total.ajoutes.length} nouveau(x) jeu(x) dans Découvertes.`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Échec de l'import.");
    } finally {
      setEnCours(false);
    }
  }

  const dates = posts?.map((p) => p.le).filter(Boolean).sort() as string[] | undefined;

  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">Favoris Instagram</h3>
        <span className={releveActive
          ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-500"
          : "rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground"}>
          {releveActive ? "Relève quotidienne active" : "Relève automatique non branchée"}
        </span>
        <Link href="/l/decouvertes" className="ml-auto text-sm text-primary hover:underline">Voir Découvertes</Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Les jeux cités dans tes publications sauvegardées entrent dans <strong>Découvertes</strong>, enrichis, avec le lien
        du reel. Chaque publication n&apos;est lue qu&apos;une fois. Le fichier se trouve dans l&apos;export Meta :{" "}
        <code className="rounded bg-muted px-1">your_instagram_activity/saved/saved_posts.json</code>.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept=".json,application/json" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) lire(f); e.target.value = ""; }} />
        <Button variant="outline" disabled={enCours} onClick={() => input.current?.click()}>
          <Upload className="mr-1 h-4 w-4" /> Choisir le fichier
        </Button>
        {posts && (
          <Button disabled={enCours} onClick={importer}>
            {enCours && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Importer {posts.length} publication{posts.length > 1 ? "s" : ""}
          </Button>
        )}
      </div>
      {posts && dates?.length ? (
        <p className="text-xs text-muted-foreground">
          Sauvegardées du {dates[0].slice(0, 10)} au {dates[dates.length - 1].slice(0, 10)} — celles déjà lues seront sautées.
        </p>
      ) : null}
      {bilan && (
        <div className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">
          <div>
            {enCours ? "En cours… " : ""}{bilan.lues} publication(s) lue(s) · <strong>{bilan.ajoutes.length}</strong> nouveau(x) jeu(x)
            · {bilan.dejaAuCatalogue.length} déjà au catalogue · {bilan.sansJeu} sans jeu
            {bilan.erreurs ? ` · ${bilan.erreurs} à réessayer` : ""}
          </div>
          {bilan.ajoutes.length > 0 && <div className="text-muted-foreground">🎮 {bilan.ajoutes.join(", ")}</div>}
          {bilan.nonReconnus.length > 0 && (
            <div className="text-xs text-muted-foreground">Non reconnus : {bilan.nonReconnus.join(", ")}</div>
          )}
        </div>
      )}
    </section>
  );
}
