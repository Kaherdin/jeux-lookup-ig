import { AuthForm } from "@/components/auth-form";
import { fournisseurs, cheminSuivant } from "@/lib/auth-providers";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { suivant, erreur } = await searchParams;
  return <AuthForm mode="sign-in" sociaux={fournisseurs()} suivant={cheminSuivant(suivant)} erreur={erreur === "steam" ? "steam" : undefined} />;
}
