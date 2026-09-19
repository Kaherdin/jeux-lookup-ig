-- Connexion Steam (better-auth-steam) : un SteamID et un compte de fournisseur
-- n'appartiennent qu'à un seul utilisateur. Sans ces contraintes, le rattachement
-- n'est pas atomique et un double compte reste possible.
-- Sûr à appliquer le 2026-09-19 : aucun utilisateur n'a de steamId, un seul compte
-- (credential). Idempotent.
CREATE UNIQUE INDEX IF NOT EXISTS "user_steamId_key" ON "user"("steamId");
CREATE UNIQUE INDEX IF NOT EXISTS "account_providerId_accountId_key" ON "account"("providerId", "accountId");
