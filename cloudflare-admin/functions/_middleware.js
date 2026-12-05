import { verifyAccessRequest } from "./_shared/access.mjs";
import { errorResponse } from "./_shared/http.mjs";

function isProtectedPath(pathname) {
  return pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/api/");
}

export async function onRequest(context) {
  const { request, env } = context;
  const pathname = new URL(request.url).pathname;
  if (!isProtectedPath(pathname)) return context.next();

  try {
    context.data.adminIdentity = await verifyAccessRequest(request, env);
  } catch (error) {
    const configured = Boolean(env.CF_ACCESS_TEAM_DOMAIN && env.CF_ACCESS_AUD && env.ADMIN_EMAILS);
    return errorResponse(
      configured ? "Cloudflare Access দিয়ে অনুমোদিত অ্যাডমিন হিসেবে প্রবেশ করুন।" : "অ্যাডমিন সার্ভার কনফিগার করা হয়নি। deployment নির্দেশিকা দেখুন।",
      configured ? 401 : 503,
    );
  }
  return context.next();
}
