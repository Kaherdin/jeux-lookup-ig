"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { authClient, signIn, signUp } from "@/lib/auth-client";
import type { Fournisseurs } from "@/lib/auth-providers";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const schema = z.object({
  name: z.string().optional(),
  email: z.string().email("Email invalide"),
  password: z.string().min(6, "6 caractères minimum"),
});

export function AuthForm({
  mode, sociaux = { google: false, steam: false }, suivant = "/", erreur,
}: {
  mode: "sign-in" | "sign-up";
  /** retour en échec d'un fournisseur (?erreur=steam) */
  erreur?: "steam";
  /** méthodes de connexion branchées côté serveur (lib/auth-providers.ts) */
  sociaux?: Fournisseurs;
  /** chemin interne où revenir après la connexion (déjà validé par cheminSuivant) */
  suivant?: string;
}) {
  const isSignUp = mode === "sign-up";
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [social, setSocial] = useState<"google" | "steam" | null>(null);
  const q = suivant !== "/" ? `?suivant=${encodeURIComponent(suivant)}` : "";

  async function viaGoogle() {
    setSocial("google");
    // better-auth redirige vers Google ; on ne revient ici qu'en cas d'échec immédiat
    const res = await signIn.social({ provider: "google", callbackURL: suivant });
    if (res?.error) { toast.error(res.error.message ?? "Connexion Google impossible."); setSocial(null); }
  }

  async function viaSteam() {
    setSocial("steam");
    // Au retour, la page Mon compte propose d'importer la bibliothèque Steam — sauf si l'on
    // arrive d'une invitation, qu'on rejoint d'abord.
    const res = await authClient.steam.login({
      callbackURL: suivant === "/" ? "/compte?steam=connecte" : suivant,
      errorCallbackURL: `/sign-in?erreur=steam${q ? `&${q.slice(1)}` : ""}`,
    });
    if (res?.error) { toast.error(res.error.message ?? "Connexion Steam impossible."); setSocial(null); }
  }
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(isSignUp ? schema.extend({ name: z.string().min(2, "Nom trop court") }) : schema),
    defaultValues: { name: "", email: "", password: "" },
  });

  async function onSubmit(v: z.infer<typeof schema>) {
    setLoading(true);
    const res = isSignUp
      ? await signUp.email({ email: v.email, password: v.password, name: v.name ?? "" })
      : await signIn.email({ email: v.email, password: v.password });
    setLoading(false);
    if (res.error) {
      toast.error(res.error.message ?? "Échec de l'authentification.");
      return;
    }
    toast.success(isSignUp ? "Compte créé, bienvenue !" : "Connecté !");
    router.push(suivant);
    router.refresh();
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>{isSignUp ? "Créer un compte" : "Se connecter"}</CardTitle>
          <CardDescription>Pour créer et gérer tes listes de jeux.</CardDescription>
        </CardHeader>
        <CardContent>
          {erreur === "steam" && (
            <p className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              La connexion Steam n&apos;a pas abouti. Réessaie ; si tu avais déjà un compte ici, connecte-toi
              autrement puis lie ton Steam depuis « Mon compte ».
            </p>
          )}
          {(sociaux.google || sociaux.steam) && (
            <div className="mb-4 space-y-2">
              {sociaux.google && (
                <Button type="button" variant="outline" className="w-full" disabled={!!social} onClick={viaGoogle}>
                  {social === "google" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Continuer avec Google
                </Button>
              )}
              {sociaux.steam && (
                <Button type="button" variant="outline" className="w-full" disabled={!!social} onClick={viaSteam}>
                  {social === "steam" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Continuer avec Steam
                </Button>
              )}
              <div className="flex items-center gap-3 pt-2 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" /> ou par e-mail <span className="h-px flex-1 bg-border" />
              </div>
            </div>
          )}
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {isSignUp && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Nom</Label>
                <Input id="name" {...form.register("name")} />
                {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
              {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Mot de passe</Label>
              <Input id="password" type="password" autoComplete={isSignUp ? "new-password" : "current-password"} {...form.register("password")} />
              {form.formState.errors.password && <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>}
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              {isSignUp ? "Créer le compte" : "Se connecter"}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            {isSignUp ? (
              <>Déjà un compte ? <Link href={`/sign-in${q}`} className="text-primary hover:underline">Se connecter</Link></>
            ) : (
              <>Pas encore de compte ? <Link href={`/sign-up${q}`} className="text-primary hover:underline">Créer un compte</Link></>
            )}
          </p>
          <p className="mt-2 text-center text-sm"><Link href="/" className="text-muted-foreground hover:underline">← Retour</Link></p>
        </CardContent>
      </Card>
    </div>
  );
}
