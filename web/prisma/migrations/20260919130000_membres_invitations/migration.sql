-- Rôles et invitations : les potes contribuent sans pouvoir casser la base.
-- N'ajoute que des tables ; idempotent, comme les autres migrations du dossier.

CREATE TABLE IF NOT EXISTS "list_member" (
  "listId"   TEXT NOT NULL,
  "userId"   TEXT NOT NULL,
  "role"     TEXT NOT NULL,
  "ajouteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "list_member_pkey" PRIMARY KEY ("listId", "userId")
);
CREATE INDEX IF NOT EXISTS "list_member_userId_idx" ON "list_member"("userId");

CREATE TABLE IF NOT EXISTS "invitation" (
  "id"              TEXT NOT NULL,
  "jetonHash"       TEXT NOT NULL,
  "listId"          TEXT NOT NULL,
  "role"            TEXT NOT NULL DEFAULT 'membre',
  "creePar"         TEXT NOT NULL,
  "expireLe"        TIMESTAMP(3) NOT NULL,
  "maxUtilisations" INTEGER NOT NULL DEFAULT 10,
  "utilisations"    INTEGER NOT NULL DEFAULT 0,
  "revoqueLe"       TIMESTAMP(3),
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "invitation_jetonHash_key" ON "invitation"("jetonHash");
CREATE INDEX IF NOT EXISTS "invitation_listId_idx" ON "invitation"("listId");

DO $$ BEGIN
  ALTER TABLE "list_member" ADD CONSTRAINT "list_member_listId_fkey"
    FOREIGN KEY ("listId") REFERENCES "list"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "list_member" ADD CONSTRAINT "list_member_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "invitation" ADD CONSTRAINT "invitation_listId_fkey"
    FOREIGN KEY ("listId") REFERENCES "list"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- chaque propriétaire devient admin de ses listes : le comportement actuel ne change pas
INSERT INTO "list_member" ("listId", "userId", "role")
SELECT "id", "ownerId", 'admin' FROM "list" WHERE "ownerId" IS NOT NULL
ON CONFLICT DO NOTHING;
