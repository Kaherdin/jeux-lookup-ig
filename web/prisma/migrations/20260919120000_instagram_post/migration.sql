-- Mémoire des favoris Instagram déjà ingérés : une publication n'est lue qu'une fois,
-- l'appel IA qui en extrait les jeux n'est jamais repayé. Idempotent, comme les autres :
-- la base a déjà connu des reprises où le schéma précédait l'historique.
CREATE TABLE IF NOT EXISTS "instagram_post" (
  "url"        TEXT NOT NULL,
  "auteur"     TEXT,
  "legende"    TEXT,
  "sauveLe"    TIMESTAMP(3),
  "statut"     TEXT NOT NULL,
  "jeux"       TEXT[],
  "tentatives" INTEGER NOT NULL DEFAULT 1,
  "traiteLe"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "instagram_post_pkey" PRIMARY KEY ("url")
);
CREATE INDEX IF NOT EXISTS "instagram_post_statut_idx" ON "instagram_post"("statut");
