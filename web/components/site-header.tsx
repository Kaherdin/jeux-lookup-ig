import Link from "next/link";
import { Plus, Search, Library, Sparkles, Percent, Telescope } from "lucide-react";
import { getSession } from "@/lib/session";
import { estAdmin } from "@/lib/admin";
import { getPublicLists, getUserLists } from "@/lib/store";
import { ThemeToggle } from "./theme-toggle";
import { ListSwitcher } from "./list-switcher";
import { UserMenu } from "./user-menu";
import { CreateListDialog } from "./create-list-dialog";
import { MatchsBouton } from "./matchs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function SiteHeader({
  currentSlug, currentName, canEdit = false,
}: { currentSlug: string; currentName: string; canEdit?: boolean }) {
  const session = await getSession();
  const [publicRaw, userRaw] = await Promise.all([
    getPublicLists(),
    session?.user ? getUserLists(session.user.id) : Promise.resolve([]),
  ]);
  const publicLists = publicRaw.map((l) => ({ slug: l.slug, name: l.name, count: l._count.items }));
  const userLists = userRaw.map((l) => ({ slug: l.slug, name: l.name, count: l._count.items }));

  // « Trouver » désignait la recherche IGDB par critères : le mot revient maintenant au
  // questionnaire, et l'autre devient « Explorer », ce qu'il est
  const rubriques = [
    { href: "/soldes", nom: "Soldes", Icone: Percent, ici: currentName === "Soldes" },
    { href: "/l/veille", nom: "Veille", Icone: Telescope, ici: currentSlug === "veille" },
    { href: "/trouver", nom: "Trouve-moi un jeu", court: "Trouver", Icone: Sparkles, ici: currentName === "Trouve-moi un jeu" },
    { href: "/?vue=decouvrir", nom: "Explorer", Icone: Search, ici: false },
  ];

  return (
    <>
    <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex max-w-[1500px] items-center gap-2 px-4 py-3">
        <Link href="/" aria-label="Accueil" className="mr-1 text-lg font-bold tracking-tight">🎮</Link>
        <ListSwitcher currentName={currentName} publicLists={publicLists} userLists={userLists} />
        {session?.user && (
          <CreateListDialog trigger={
            <Button variant="ghost" size="icon" aria-label="Nouvelle liste"><Plus className="h-5 w-5" /></Button>
          } />
        )}
        <div className="ml-auto flex items-center gap-1">
          {/* la sélection de « Trouve-moi un jeu » se consulte depuis n'importe quelle
              page ; le bouton n'apparaît que lorsqu'il y a quelque chose dedans */}
          <MatchsBouton />
          {session?.user && (
            <Button asChild variant="ghost" size="sm" className="hidden lg:inline-flex">
              <Link href="/mes-jeux"><Library className="mr-1 h-4 w-4" /> Tous mes jeux</Link>
            </Button>
          )}
          {rubriques.map(({ href, nom, Icone, ici }) => (
            <Button key={href} asChild variant="ghost" size="sm" className={cn("hidden lg:inline-flex", ici && "text-primary")}>
              <Link href={href} aria-current={ici ? "page" : undefined}><Icone className="mr-1 h-4 w-4" /> {nom}</Link>
            </Button>
          ))}
          <ThemeToggle />
          <UserMenu
            user={session?.user ?? null}
            rescanSlug={canEdit && currentSlug ? currentSlug : undefined}
            rescanName={currentName}
            admin={estAdmin(session?.user)}
          />
        </div>
      </div>
    </header>
    {/* sous 1024 px les rubriques ne tiennent pas dans la barre : une rangée à elles, avec
        leur nom. Hors de l'en-tête collant, pour ne pas manger la hauteur en défilant. */}
    <nav aria-label="Rubriques" className="border-b lg:hidden">
      <div className="mx-auto grid max-w-xl grid-cols-4">
        {rubriques.map(({ href, nom, court, Icone, ici }) => (
          <Link key={href} href={href} aria-current={ici ? "page" : undefined}
            className={cn("flex h-11 items-center justify-center gap-1.5 text-[13px] font-medium transition hover:text-primary",
              ici ? "text-primary" : "text-muted-foreground")}>
            <Icone className="h-4 w-4 shrink-0" /> {court ?? nom}
          </Link>
        ))}
      </div>
    </nav>
    </>
  );
}
