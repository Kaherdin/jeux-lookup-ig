"use client";
import { useState } from "react";
import { Play } from "lucide-react";

/** Vignette YouTube : la vidéo ne se charge qu'au clic (rien de lourd sur la page d'accueil). */
export function BandeAnnonce({ id, titre, image }: { id: string; titre: string; image?: string | null }) {
  const [lancee, setLancee] = useState(false);
  if (lancee) {
    return (
      <iframe className="aspect-video w-full rounded-lg" src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`}
        title={`Bande-annonce de ${titre}`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
    );
  }
  return (
    <button type="button" onClick={() => setLancee(true)} aria-label={`Lire la bande-annonce de ${titre}`}
      className="group relative block aspect-video w-full overflow-hidden rounded-lg bg-muted">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" className="h-full w-full object-cover transition group-hover:scale-105" />
      <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/35">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
          <Play className="ml-1 h-6 w-6 fill-current" />
        </span>
      </span>
    </button>
  );
}
