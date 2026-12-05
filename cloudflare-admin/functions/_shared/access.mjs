const encoder = new TextEncoder();
let jwksCache = null;
let jwksExpiry = 0;

function decodeBase64Url(part) {
  const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonPart(part) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(part)));
}

function normalizeTeamDomain(value) {
  const clean = String(value || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!/^[a-z0-9.-]+$/i.test(clean)) throw new Error("CF_ACCESS_TEAM_DOMAIN সেট করা হয়নি বা সঠিক নয়।");
  return `https://${clean}`;
}

async function getJwks(issuer) {
  if (jwksCache && Date.now() < jwksExpiry) return jwksCache;
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`, {
    headers: { Accept: "application/json" },
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (!response.ok) throw new Error("Cloudflare Access-এর signing keys পাওয়া যায়নি।");
  const payload = await response.json();
  if (!Array.isArray(payload.keys)) throw new Error("Cloudflare Access-এর signing key তালিকা সঠিক নয়।");
  jwksCache = payload.keys;
  jwksExpiry = Date.now() + 5 * 60 * 1000;
  return jwksCache;
}

export async function verifyAccessRequest(request, env) {
  if (!env.CF_ACCESS_TEAM_DOMAIN || !env.CF_ACCESS_AUD || !env.ADMIN_EMAILS) {
    throw new Error("অ্যাডমিন Access ও allowlist-এর পরিবেশ-ভেরিয়েবল কনফিগার করা নেই।");
  }
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new Error("Cloudflare Access identity token পাওয়া যায়নি।");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Cloudflare Access token-এর বিন্যাস সঠিক নয়।");

  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("Cloudflare Access token-এর signature algorithm সঠিক নয়।");

  const issuer = normalizeTeamDomain(env.CF_ACCESS_TEAM_DOMAIN);
  if (claims.iss !== issuer) throw new Error("Cloudflare Access token-এর issuer মেলে না।");
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(env.CF_ACCESS_AUD)) throw new Error("Cloudflare Access token-এর audience মেলে না।");
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(claims.exp) || claims.exp <= now) throw new Error("Cloudflare Access token-এর মেয়াদ শেষ।");
  if (Number.isFinite(claims.nbf) && claims.nbf > now + 60) throw new Error("Cloudflare Access token এখনো কার্যকর হয়নি।");
  if (Number.isFinite(claims.iat) && claims.iat > now + 60) throw new Error("Cloudflare Access token-এর সময় সঠিক নয়।");

  const keys = await getJwks(issuer);
  const jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("Cloudflare Access signing key মেলেনি।");
  const publicKey = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    decodeBase64Url(parts[2]),
    encoder.encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw new Error("Cloudflare Access token-এর signature যাচাই হয়নি।");

  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  const allowed = env.ADMIN_EMAILS.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!email || !allowed.includes(email)) throw new Error("এই ইমেইল অ্যাডমিন অনুমতিপ্রাপ্ত নয়।");
  return { email };
}
