"use client";
import { useState } from "react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import type { VeilleSource } from "@prisma/client";
import { activerSource, ajouterSource } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { jourFr } from "@/lib/utils";

const TYPES: Record<string, string> = { youtube: "YouTube", rss: "Flux RSS", steam: "Steam" };

function dernierPassage(s: VeilleSource) {
  if (!s.lueLe) return "pas encore lue";
  if (s.erreur) return `échec le ${jourFr(s.lueLe)} : ${s.erreur}`;
  return `lue le ${jourFr(s.lueLe)} · ${s.lus ?? 0} publications, ${s.retenus ?? 0} retenues`;
}

/** Les sources de la veille : ajouter une chaîne ou un flux, mettre en pause, voir le dernier passage. */
export function AdminSources({ sources }: { sources: VeilleSource[] }) {
  const [adresse, setAdresse] = useState("");
  const [nom, setNom] = useState("");
  const [tout, setTout] = useState(true);
  const ajout = useAction(ajouterSource, {
    onSuccess: ({ data }) => {
      toast.success(`« ${data?.nom} » ajoutée : ${data?.publications} publications lisibles.`);
      setAdresse("");
      setNom("");
    },
    onError: ({ error }) => toast.error(error.serverError ?? "Vérifie l'adresse et le nom."),
  });
  const bascule = useAction(activerSource, {
    onError: ({ error }) => toast.error(error.serverError ?? "Changement impossible."),
  });

  return (
    <div className="mt-4 space-y-4 rounded-xl border p-4">
      <ul className="divide-y rounded-lg border">
        {sources.map((s) => (
          <li key={s.id}>
            <Label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 font-normal">
              <Checkbox
                className="mt-0.5"
                checked={s.active}
                disabled={bascule.isPending}
                onCheckedChange={(v) => bascule.execute({ id: s.id, active: v === true })}
              />
              <span className={`min-w-0 flex-1 ${s.active ? "" : "opacity-60"}`}>
                <span className="block text-sm font-medium">
                  {s.nom} <span className="font-normal text-muted-foreground">— {TYPES[s.type] ?? s.type}{s.active ? "" : ", en pause"}</span>
                </span>
                <span className={`mt-0.5 block text-xs ${s.erreur ? "text-destructive" : "text-muted-foreground"}`}>{dernierPassage(s)}</span>
              </span>
            </Label>
          </li>
        ))}
      </ul>

      <form
        className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end"
        onSubmit={(e) => { e.preventDefault(); ajout.execute({ adresse, nom, tout }); }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="source-adresse">Chaîne YouTube ou flux RSS</Label>
          <Input id="source-adresse" type="url" required placeholder="https://www.youtube.com/@…" value={adresse} onChange={(e) => setAdresse(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="source-nom">Nom</Label>
          <Input id="source-nom" required maxLength={60} value={nom} onChange={(e) => setNom(e.target.value)} />
        </div>
        <Button type="submit" disabled={ajout.isPending}>
          {ajout.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}
          Ajouter
        </Button>
        <Label className="flex items-center gap-2 font-normal text-muted-foreground sm:col-span-3">
          <Checkbox checked={tout} onCheckedChange={(v) => setTout(v === true)} />
          Tout lire. Décoche pour un site d&apos;actualité : seuls les titres proches de tes goûts seront lus.
        </Label>
      </form>
    </div>
  );
}
