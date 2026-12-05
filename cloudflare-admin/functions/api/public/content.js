import { getPublishedContent, listPublishedContent } from "../../_shared/content-store.mjs";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function onRequestGet(context) {
  try {
    const url = new URL(context.request.url);
    const slug = (url.searchParams.get("slug") || "").trim().toLowerCase();
    if (slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return json({ error: "এই কনটেন্ট ঠিকানাটি সঠিক নয়।" }, 400);
    }
    if (slug) {
      const record = await getPublishedContent(context.env, slug);
      return record ? json({ record }) : json({ error: "প্রকাশিত কনটেন্টটি পাওয়া যায়নি।" }, 404);
    }
    return json({ records: await listPublishedContent(context.env) });
  } catch {
    return json({ error: "প্রকাশিত কনটেন্ট এই মুহূর্তে লোড করা যাচ্ছে না।" }, 503);
  }
}

export function onRequest(context) {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
}
