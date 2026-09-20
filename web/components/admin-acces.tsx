"use client";
import { useState } from "react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Check, Loader2, Minus, Plug, X } from "lucide-react";
import { verifierAcces } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";

type Service = { cle: string; titre: string; role: string; etat: "ok" | "absent" | "erreur"; detail: string };

const PASTILLE = {
  ok: { icone: Check, classe: "bg-emerald-500/15 text-emerald-500", mot: "OK" },
  absent: { icone: Minus, classe: "bg-muted text-muted-foreground", mot: "non configuré" },
  erreur: { icone: X, classe: "bg-destructive/15 text-destructive", mot: "refusé" },
} as const;

/**
 * « Est-ce que tout est branché ? » — chaque service est appelé pour de vrai : une clé
 * posée mais refusée (restreinte par référent, quota épuisé, révoquée) ne se voit pas
 * autrement, sauf un soir en production quand plus rien ne s'enrichit.
 */
export function AdminAcces() {
  const [services, setServices] = useState<Service[] | null>(null);
  const action = useAction(verifierAcces, {
    onSuccess: ({ data }) => setServices((data?.services ?? []) as Service[]),
    onError: ({ error }) => toast.error(error.serverError ?? "Vérification impossible."),
  });

  const compte = services && {
    ok: services.filter((s) => s.etat === "ok").length,
    ko: services.filter((s) => s.etat === "erreur").length,
    absents: services.filter((s) => s.etat === "absent").length,
  };

  return (
    <div className="mt-4 space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={action.isPending} onClick={() => action.execute({})}>
          {action.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plug className="mr-1 h-4 w-4" />}
          Vérifier les accès
        </Button>
        {compte && (
          <span className="text-sm text-muted-foreground">
            {compte.ok} OK · {compte.ko} refusé(s) · {compte.absents} non configuré(s)
          </span>
        )}
      </div>
      {services && (
        <ul className="divide-y rounded-lg border">
          {services.map((s) => {
            const p = PASTILLE[s.etat];
            const Icone = p.icone;
            return (
              <li key={s.cle} className="flex flex-wrap items-start gap-3 px-3 py-2">
                <span className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${p.classe}`}>
                  <Icone className="h-3 w-3" /> {p.mot}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">
                    {s.titre} <span className="font-normal text-muted-foreground">— {s.role}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">{s.detail}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
