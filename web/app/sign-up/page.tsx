import { AuthForm } from "@/components/auth-form";
import { fournisseurs, cheminSuivant } from "@/lib/auth-providers";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { suivant } = await searchParams;
  return <AuthForm mode="sign-up" sociaux={fournisseurs()} suivant={cheminSuivant(suivant)} />;
}
