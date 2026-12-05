const encoder = new TextEncoder();
const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 20;
const TOKEN_HEADER = "X-Ead-Admin-Token";

function authError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function allowedAdminOrigins(env) {
  return String(env.ADMIN_ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      try {
        const url = new URL(value);
        if (url.protocol !== "https:" || url.origin !== value.replace(/\/$/, "")) return "";
        return url.origin;
      } catch {
        return "";
      }
    })
    .filter(Boolean);
}

export function isAllowedAdminOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  const requestOrigin = new URL(request.url).origin;
  return origin === requestOrigin || allowedAdminOrigins(env).includes(origin);
}

export function assertAllowedAdminOrigin(request, env) {
  if (!isAllowedAdminOrigin(request, env)) {
    throw authError("এই উৎস থেকে অ্যাডমিন অনুরোধ অনুমোদিত নয়।", 403);
  }
}

export async function verifyAdminPasswordRequest(request, env) {
  const expected = typeof env.ADMIN_PASSWORD === "string" ? env.ADMIN_PASSWORD : "";
  if (expected.length < MIN_PASSWORD_LENGTH || expected.length > MAX_PASSWORD_LENGTH) {
    throw authError("অ্যাডমিন পাসওয়ার্ড কনফিগার করা নেই বা ১০–২০ অক্ষরের সীমার বাইরে।", 503);
  }

  const encoded = request.headers.get(TOKEN_HEADER) || "";
  if (!encoded || encoded.length > 1024) {
    throw authError("অ্যাডমিন পাসওয়ার্ড দিন।", 401);
  }

  let supplied;
  try {
    supplied = decodeURIComponent(encoded);
  } catch {
    throw authError("অ্যাডমিন পাসওয়ার্ড সঠিক নয়।", 401);
  }
  if (supplied.length < MIN_PASSWORD_LENGTH || supplied.length > MAX_PASSWORD_LENGTH) {
    throw authError("অ্যাডমিন পাসওয়ার্ড সঠিক নয়।", 401);
  }

  const [actualDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const actual = new Uint8Array(actualDigest);
  const wanted = new Uint8Array(expectedDigest);
  let difference = 0;
  for (let index = 0; index < wanted.length; index++) difference |= actual[index] ^ wanted[index];
  if (difference !== 0) throw authError("অ্যাডমিন পাসওয়ার্ড সঠিক নয়।", 401);
  return { email: "অ্যাডমিন" };
}

export const ADMIN_TOKEN_HEADER = TOKEN_HEADER;
export const ADMIN_PASSWORD_MIN_LENGTH = MIN_PASSWORD_LENGTH;
export const ADMIN_PASSWORD_MAX_LENGTH = MAX_PASSWORD_LENGTH;
