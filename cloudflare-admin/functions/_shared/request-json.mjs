export async function readJsonObject(request, { maxBytes, label = "অনুরোধ" } = {}) {
  const contentType = request.headers.get("Content-Type") || "";
  if (contentType.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    const error = new Error("অনুরোধের Content-Type application/json হতে হবে।");
    error.status = 415;
    throw error;
  }
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > maxBytes) {
    const error = new Error(`${label}টি খুব বড়।`);
    error.status = 413;
    throw error;
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    const error = new Error(`${label}টি খুব বড়।`);
    error.status = 413;
    throw error;
  }
  let value;
  try { value = JSON.parse(raw); }
  catch {
    const error = new Error("অনুরোধের JSON সঠিক নয়।");
    error.status = 400;
    throw error;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    const error = new Error("অনুরোধের তথ্য সঠিক JSON অবজেক্ট নয়।");
    error.status = 400;
    throw error;
  }
  return value;
}
