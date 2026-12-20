"use client";

import { useState } from "react";
import { Copy, Check, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

/** La clé MCP personnelle : masquée au repos, copiable en un clic, avec l'adresse à coller. */
export function CleMcp({ cle, url }: { cle: string; url: string }) {
  const [voir, setVoir] = useState(false);
  const [copie, setCopie] = useState<string | null>(null);
  const copier = async (quoi: string, t: string) => {
    await navigator.clipboard.writeText(t);
    setCopie(quoi);
    setTimeout(() => setCopie(null), 1500);
  };
  const Ligne = ({ id, label, valeur, affiche }: { id: string; label: string; valeur: string; affiche: string }) => (
    <div className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{affiche}</code>
      <Button size="sm" variant="outline" onClick={() => copier(id, valeur)} aria-label={`Copier ${label}`}>
        {copie === id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      </Button>
    </div>
  );
  return (
    <div className="mt-4 space-y-2 rounded-lg border p-3">
      <Ligne id="url" label="Adresse" valeur={url} affiche={url} />
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Ligne id="cle" label="Clé" valeur={cle} affiche={voir ? cle : `${cle.slice(0, 6)}${"•".repeat(24)}`} />
        </div>
        <Button size="sm" variant="ghost" onClick={() => setVoir((v) => !v)} aria-label={voir ? "Masquer la clé" : "Afficher la clé"}>
          {voir ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
      </div>
      <Ligne id="sans-entete" label="Sans en-tête" valeur={`${url}?cle=${cle}`} affiche={`${url}?cle=${voir ? cle : "jl_…"}`} />
      <p className="pt-1 text-xs text-muted-foreground">
        Dans ton client MCP : l&apos;adresse, et l&apos;en-tête <code>Authorization: Bearer &lt;clé&gt;</code>.
        Un client qui ne sait pas poser d&apos;en-tête prend l&apos;adresse « sans en-tête ». Garde la clé pour toi :
        elle donne accès à tes listes.
      </p>
    </div>
  );
}
