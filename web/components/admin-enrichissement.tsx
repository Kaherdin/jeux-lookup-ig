"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, RefreshCw, Square } from "lucide-react";
import { enrichirLot } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";

type Cible = "nues" | "anciennes";
type Bilan = { cible: Cible; enrichis: number; introuvables: string[]; restants: number; dernier: string[] };

export function AdminEnrichissement({ nues, anciennes, coutParJeu }: { nues: number; anciennes: number; coutParJeu: number }) {
  const router = useRouter();
  const [sansIA, setSansIA] = useState(false);
  const [enCours, setEnCours] = useState<Cible | null>(null);
  const [bilan, setBilan] = useState<Bilan | null>(null);
  const arreter = useRef(false);

  async function lancer(cible: Cible, total: number) {
    const cout = sansIA ? "gratuit" : `~${(total * coutParJeu).toFixed(2)} $ d'IA au plus`;
    if (!confirm(`Enrichir ${total} fiche(s) par lots de 8 (${cout}) ?`)) return;
    arreter.current = false;
    setEnCours(cible);
    // la session ne reprend jamais une fiche déjà tentée, même introuvable (voir enrichirLot)
    const depuis = new Date().toISOString();
    const b: Bilan = { cible, enrichis: 0, introuvables: [], restants: total, dernier: [] };
    setBilan({ ...b });
    try {
      while (!arreter.current) {
        const r = await enrichirLot({ cible, sansIA, depuis });
        if (r?.serverError) throw new Error(r.serverError);
        const d = r?.data;
        if (!d) throw new Error("Réponse vide du serveur.");
        b.enrichis += d.enrichis.length;
        b.introuvables.push(...d.introuvables);
        b.restants = d.restants;
        b.dernier = d.enrichis;
        setBilan({ ...b });
        if (!d.restants || (!d.enrichis.length && !d.introuvables.length)) break;
      }
      toast.success(`${b.enrichis} fiche(s) enrichie(s).`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Échec de l'enrichissement.");
    } finally {
      setEnCours(null);
      router.refresh();
    }
  }

  return (
    <div className="mt-4 space-y-3 rounded-xl border p-4">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={sansIA} onChange={(e) => setSansIA(e.target.checked)} disabled={!!enCours} />
        Mode sans IA (gratuit)
      </label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!!enCours || !nues} onClick={() => lancer("nues", nues)}>
          {enCours === "nues" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />}
          Enrichir les fiches nues ({nues})
        </Button>
        <Button variant="outline" disabled={!!enCours || !anciennes} onClick={() => lancer("anciennes", anciennes)}>
          {enCours === "anciennes" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />}
          Rafraîchir les plus anciennes ({anciennes})
        </Button>
        {enCours && (
          <Button variant="ghost" onClick={() => { arreter.current = true; }}>
            <Square className="mr-1 h-4 w-4" /> Arrêter après ce lot
          </Button>
        )}
      </div>
      {bilan && (
        <div className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">
          <div>
            <strong>{bilan.enrichis}</strong> enrichie(s) · {bilan.introuvables.length} introuvable(s) · {bilan.restants} restante(s)
          </div>
          {bilan.dernier.length > 0 && <div className="text-xs text-muted-foreground">Dernier lot : {bilan.dernier.join(", ")}</div>}
          {bilan.introuvables.length > 0 && (
            <div className="text-xs text-muted-foreground">Introuvables (ni Steam ni IGDB) : {bilan.introuvables.slice(-20).join(", ")}</div>
          )}
        </div>
      )}
    </div>
  );
}
