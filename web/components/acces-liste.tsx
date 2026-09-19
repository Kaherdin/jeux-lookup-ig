"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Check, Copy, Link2, Loader2, Share2, UserMinus, Users } from "lucide-react";
import { creerInvitation, revoquerInvitation, changerRole, retirerMembre } from "@/app/actions/invitations";
import type { AccesListe } from "@/lib/store";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const date = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long" });

/**
 * « Qui a accès » — réservé aux admins de la liste. Inviter se fait par lien : on le copie
 * dans le groupe des potes (pas d'e-mail envoyé). Le lien n'est montré qu'à sa création ;
 * ensuite on ne peut plus que le révoquer.
 */
export function AccesListeDialog({ slug, nom, acces, moi }: { slug: string; nom: string; acces: AccesListe; moi: string }) {
  const router = useRouter();
  const [role, setRole] = useState<"membre" | "admin">("membre");
  const [lien, setLien] = useState<{ url: string; expireLe: string } | null>(null);
  const [copie, setCopie] = useState(false);

  const rafraichir = () => router.refresh();
  const erreur = ({ error }: { error: { serverError?: string } }) => toast.error(error.serverError ?? "Échec.");

  const creer = useAction(creerInvitation, {
    onSuccess: ({ data }) => {
      if (!data) return;
      setLien({ url: `${window.location.origin}/invitation/${data.jeton}`, expireLe: data.expireLe });
      setCopie(false);
      rafraichir();
    },
    onError: erreur,
  });
  const revoquer = useAction(revoquerInvitation, { onSuccess: () => { toast.success("Lien révoqué."); rafraichir(); }, onError: erreur });
  const role_ = useAction(changerRole, { onSuccess: () => { toast.success("Rôle modifié."); rafraichir(); }, onError: erreur });
  const retirer = useAction(retirerMembre, { onSuccess: () => { toast.success("Accès retiré."); rafraichir(); }, onError: erreur });

  async function copier() {
    if (!lien) return;
    try {
      await navigator.clipboard.writeText(lien.url);
      setCopie(true);
      toast.success("Lien copié — colle-le dans le groupe.");
    } catch {
      toast.error("Copie impossible : sélectionne le lien à la main.");
    }
  }

  async function partager() {
    if (!lien) return;
    try {
      await navigator.share({ title: `Rejoins « ${nom} »`, text: `Rejoins ma liste de jeux « ${nom} »`, url: lien.url });
    } catch { /* partage annulé */ }
  }

  return (
    <Dialog onOpenChange={(o) => { if (!o) setLien(null); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2"><Users className="h-4 w-4" /> Partager</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Qui a accès à « {nom} »</DialogTitle></DialogHeader>

        <section className="space-y-3 rounded-lg border p-3">
          <p className="text-sm font-semibold">Inviter des potes</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">en</span>
            {(["membre", "admin"] as const).map((r) => (
              <button key={r} type="button" onClick={() => setRole(r)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${role === r ? "border-primary bg-primary/10 text-primary" : "hover:border-primary"}`}>
                {r === "membre" ? "membre (ajoute, retire)" : "admin (invite aussi)"}
              </button>
            ))}
            <Button size="sm" className="ml-auto" disabled={creer.isPending} onClick={() => creer.execute({ slug, role })}>
              {creer.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Link2 className="mr-1 h-4 w-4" />} Créer un lien
            </Button>
          </div>
          {lien && (
            <div className="space-y-2 rounded-md bg-muted/50 p-2">
              <input readOnly value={lien.url} onFocus={(e) => e.target.select()}
                className="w-full rounded border bg-background px-2 py-1 font-mono text-xs" />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={copier}>
                  {copie ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />} Copier
                </Button>
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <Button size="sm" variant="secondary" onClick={partager}><Share2 className="mr-1 h-4 w-4" /> Partager</Button>
                )}
                <span className="text-xs text-muted-foreground">Valable jusqu&apos;au {date(lien.expireLe)}, 10 personnes. Il ne sera plus affiché ensuite.</span>
              </div>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <p className="text-sm font-semibold">Membres</p>
          <ul className="divide-y rounded-lg border">
            {acces.personnes.map((p) => (
              <li key={p.userId} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.nom || p.contact}{p.userId === moi ? " (toi)" : ""}</div>
                  <div className="truncate text-xs text-muted-foreground">{p.contact}</div>
                </div>
                {p.proprietaire ? (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">propriétaire</span>
                ) : (
                  <>
                    <button type="button" disabled={role_.isPending}
                      onClick={() => role_.execute({ slug, userId: p.userId, role: p.role === "admin" ? "membre" : "admin" })}
                      className="rounded-full border px-2 py-0.5 text-xs font-medium hover:border-primary"
                      title={p.role === "admin" ? "Repasser membre" : "Passer admin"}>
                      {p.role}
                    </button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" disabled={retirer.isPending}
                      aria-label="Retirer l'accès"
                      onClick={() => { if (confirm(`Retirer l'accès de ${p.nom || p.contact} ?`)) retirer.execute({ slug, userId: p.userId }); }}>
                      <UserMinus className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>

        {acces.invitations.length > 0 && (
          <section className="space-y-2">
            <p className="text-sm font-semibold">Liens en circulation</p>
            <ul className="divide-y rounded-lg border">
              {acces.invitations.map((i) => (
                <li key={i.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <div className="flex-1 text-xs text-muted-foreground">
                    Lien {i.role} · {i.utilisations}/{i.max} utilisé(s) · jusqu&apos;au {date(i.expireLe)}
                  </div>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={revoquer.isPending}
                    onClick={() => revoquer.execute({ slug, id: i.id })}>
                    Révoquer
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
