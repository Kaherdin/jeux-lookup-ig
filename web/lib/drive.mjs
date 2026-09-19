/**
 * Lecture des exports Instagram déposés par Meta dans Google Drive, avec un COMPTE DE
 * SERVICE — pas avec le compte Google de l'utilisateur : une app OAuth restée en mode
 * « test » voit ses jetons expirer tous les 7 jours, la relève tomberait en panne en
 * silence. Le compte de service ne voit que ce qu'on lui a partagé (le dossier
 * « Meta Exports », en lecture), et n'expire pas.
 *
 * Pas de SDK Google : un JWT signé avec node:crypto et deux appels REST suffisent, et
 * googleapis pèse plus lourd que tout le reste de l'app.
 */
import { createSign } from "node:crypto";

/**
 * GOOGLE_SERVICE_ACCOUNT_JSON : la clé JSON du compte de service, telle quelle ou en
 * base64 (plus simple à coller dans Vercel, qui n'aime pas les retours à la ligne).
 */
export function compteDeService() {
  const brut = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!brut) return null;
  try {
    const json = brut.startsWith("{") ? brut : Buffer.from(brut, "base64").toString("utf8");
    const sa = JSON.parse(json);
    return sa.client_email && sa.private_key ? sa : null;
  } catch {
    return null;
  }
}

async function jeton(sa) {
  const maintenant = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const corps = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: maintenant,
    exp: maintenant + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(corps).sign(sa.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${corps}.${signature}` }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error(`Google refuse le compte de service : ${j.error_description || j.error || r.status}`);
  return j.access_token;
}

/**
 * Les fichiers saved_posts.json visibles par le compte de service, du plus récent au plus
 * ancien, avec leur contenu. `depuis` (ISO) écarte les exports déjà anciens ; `max` borne
 * le nombre de fichiers lus — les exports hebdomadaires se recoupent de toute façon, et la
 * mémoire des publications absorbe les doublons.
 */
export async function exportsInstagram(sa, { depuis = null, max = 3 } = {}) {
  const token = await jeton(sa);
  const auth = { Authorization: `Bearer ${token}` };
  const q = ["name = 'saved_posts.json'", "trashed = false", depuis ? `modifiedTime > '${depuis}'` : null].filter(Boolean).join(" and ");
  const u = new URL("https://www.googleapis.com/drive/v3/files");
  u.searchParams.set("q", q);
  u.searchParams.set("orderBy", "modifiedTime desc");
  u.searchParams.set("pageSize", String(max));
  u.searchParams.set("fields", "files(id,modifiedTime,size)");
  u.searchParams.set("includeItemsFromAllDrives", "true");
  u.searchParams.set("supportsAllDrives", "true");
  const liste = await fetch(u, { headers: auth }).then((r) => r.json());
  if (liste.error) throw new Error(`Drive : ${liste.error.message}`);
  const out = [];
  for (const f of liste.files ?? []) {
    const json = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`, { headers: auth })
      .then((r) => r.json())
      .catch(() => null);
    if (json) out.push({ id: f.id, modifie: f.modifiedTime, json });
  }
  return out;
}
