import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { droitsSur } from "@/lib/store";
import { empreinte, motifInvalide } from "@/lib/invitation";
import { SiteHeader } from "@/components/site-header";
import { RejoindreBouton } from "@/components/rejoindre-bouton";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

/**
 * Page d'arrivée d'un lien d'invitation. Sans compte, on propose de se connecter (Google,
 * Steam ou e-mail) puis de REVENIR ici — le bouton « Rejoindre » n'agit qu'une fois
 * connecté, pour que l'appartenance soit posée sur le bon compte.
 */
export default async function Page({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const session = await getSession();
  const inv = await prisma.invitation.findUnique({
    where: { jetonHash: empreinte(jeton) },
    include: { list: { include: { owner: { select: { name: true } } } } },
  });

  const cadre = (contenu: React.ReactNode) => (
    <>
      <SiteHeader currentSlug="" currentName="Invitation" />
      <main className="mx-auto max-w-md px-4 py-16 text-center">{contenu}</main>
    </>
  );

  const invalide = inv ? motifInvalide(inv) : "Ce lien d'invitation est inconnu.";
  if (!inv || invalide) {
    return cadre(
      <>
        <h1 className="mb-3 text-xl font-bold">Invitation impossible</h1>
        <p className="mb-6 text-muted-foreground">{invalide} Demande un nouveau lien à la personne qui t&apos;a invité.</p>
        <Link href="/" className="text-primary underline">Voir le catalogue</Link>
      </>
    );
  }

  const liste = inv.list;
  const hote = liste.owner?.name || "Quelqu'un";
  const entete = (
    <>
      <p className="mb-2 text-sm text-muted-foreground">{hote} t&apos;invite à rejoindre la liste</p>
      <h1 className="mb-2 text-2xl font-bold">{liste.name}</h1>
      {liste.description && <p className="mb-4 text-sm text-muted-foreground">{liste.description}</p>}
      <p className="mb-8 text-sm text-muted-foreground">
        {inv.role === "admin"
          ? "En admin : tu pourras ajouter des jeux, inviter d'autres potes et gérer les accès."
          : "Tu pourras y ajouter des jeux et en retirer — sans rien casser au catalogue."}
      </p>
    </>
  );

  if (!session?.user) {
    const suivant = encodeURIComponent(`/invitation/${jeton}`);
    return cadre(
      <>
        {entete}
        <div className="flex flex-col gap-2">
          <Button asChild size="lg"><Link href={`/sign-in?suivant=${suivant}`}>Se connecter pour rejoindre</Link></Button>
          <Button asChild variant="outline"><Link href={`/sign-up?suivant=${suivant}`}>Créer un compte</Link></Button>
        </div>
      </>
    );
  }

  if ((await droitsSur(liste, session.user)).role) {
    return cadre(
      <>
        {entete}
        <p className="mb-4">Tu fais déjà partie de cette liste.</p>
        <Button asChild><Link href={`/l/${liste.slug}`}>Ouvrir la liste</Link></Button>
      </>
    );
  }

  return cadre(
    <>
      {entete}
      <RejoindreBouton jeton={jeton} />
      <p className="mt-3 text-xs text-muted-foreground">Connecté en tant que {session.user.name || session.user.email}.</p>
    </>
  );
}
