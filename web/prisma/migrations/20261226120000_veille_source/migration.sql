-- Sources de la veille, réglables depuis /admin (elles étaient écrites en dur dans lib/veille.mjs).
-- Additive : aucune table existante n'est touchée. Reprend les 7 sources actuelles, ajoute Steam.
CREATE TABLE "veille_source" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "tout" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lueLe" TIMESTAMP(3),
    "lus" INTEGER,
    "retenus" INTEGER,
    "erreur" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "veille_source_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "veille_source_nom_key" ON "veille_source"("nom");
CREATE UNIQUE INDEX "veille_source_type_ref_key" ON "veille_source"("type", "ref");

INSERT INTO "veille_source" ("id", "nom", "type", "ref", "tout") VALUES
  ('src_splattercat', 'Splattercat', 'youtube', 'UC8nZUXCwCTffxthKLtOp6ng', true),
  ('src_wanderbots', 'Wanderbots', 'youtube', 'UC2wac-sRkNMPSFEnaOHCL3g', true),
  ('src_retromation', 'Retromation', 'youtube', 'UC4Xj6emHTXnKHUq8btUuN6A', true),
  ('src_cooptimus', 'Co-Optimus', 'youtube', 'UC7KcRG5w9ZfqR9s0pIzVI0w', true),
  ('src_indiegamesplus', 'Indie Games Plus', 'rss', 'https://www.indiegamesplus.com/feed', true),
  ('src_rps', 'Rock Paper Shotgun', 'rss', 'https://www.rockpapershotgun.com/feed', false),
  ('src_gamekult', 'Gamekult', 'rss', 'https://www.gamekult.com/feed.xml', false),
  ('src_steam_new', 'Steam · nouveautés', 'steam', 'new_releases', false),
  ('src_steam_top', 'Steam · meilleures ventes', 'steam', 'top_sellers', false);
