-- Veille : mémoire des vidéos et articles déjà lus (même forme que instagram_post).
-- Additive : aucune table existante n'est touchée.
CREATE TABLE "veille_item" (
    "url" TEXT NOT NULL,
    "auteur" TEXT,
    "legende" TEXT,
    "sauveLe" TIMESTAMP(3),
    "statut" TEXT NOT NULL,
    "jeux" TEXT[],
    "tentatives" INTEGER NOT NULL DEFAULT 1,
    "traiteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "veille_item_pkey" PRIMARY KEY ("url")
);
CREATE INDEX "veille_item_statut_idx" ON "veille_item"("statut");
