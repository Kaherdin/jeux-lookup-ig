"use client";
import { useEffect, useState } from "react";
import { Palette, Check } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Les palettes de l'app (app/globals.css). Deux claires, deux sombres : « Nuit » est
 * l'ancien noir, adouci ; « Ardoise » est un sombre bleuté, moins triste.
 * Le fond et l'accent de chaque pastille reprennent les vraies valeurs du thème.
 */
export const THEMES = [
  { id: "light", label: "Clair", fond: "oklch(0.985 0.004 290)", accent: "oklch(0.606 0.25 292.7)" },
  { id: "creme", label: "Crème", fond: "oklch(0.97 0.018 80)", accent: "oklch(0.62 0.17 40)" },
  { id: "ardoise", label: "Ardoise", fond: "oklch(0.27 0.03 255)", accent: "oklch(0.72 0.15 200)" },
  { id: "dark", label: "Nuit", fond: "oklch(0.19 0.015 285)", accent: "oklch(0.6 0.24 293)" },
] as const;

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // le thème n'est connu qu'au client : sans ça, la coche diffère entre serveur et client
  const [monte, setMonte] = useState(false);
  useEffect(() => setMonte(true), []);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Choisir le thème">
          <Palette className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>Thème</DropdownMenuLabel>
        {THEMES.map((t) => (
          <DropdownMenuItem key={t.id} onClick={() => setTheme(t.id)} className="gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border" style={{ background: t.fond }}>
              <span className="h-2 w-2 rounded-full" style={{ background: t.accent }} />
            </span>
            <span className="flex-1">{t.label}</span>
            {monte && theme === t.id && <Check className="h-4 w-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
