// Only bounded, allowlisted metadata: never persist credentials, raw headers or URLs.
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const cutoff = () => new Date(Date.now() - RETENTION_MS).toISOString();

function safeIp(value) {
  const ip = String(value || '').trim();
  if (ip.length > 45) return '';
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) && ip.split('.').every(part => Number(part) <= 255)) return ip;
  if (ip.includes(':') && /^[0-9a-f:.]+$/i.test(ip)) return ip;
  return '';
}
function deviceInfo(raw) {
  const ua = String(raw || '').slice(0, 512);
  const browser = /Edg\//i.test(ua) ? 'Edge' : /OPR\//i.test(ua) ? 'Opera' : /Firefox\//i.test(ua) ? 'Firefox' : /(?:Chrome|CriOS)\//i.test(ua) ? 'Chrome' : /Safari\//i.test(ua) ? 'Safari' : 'অন্যান্য';
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'অন্যান্য';
  return { browser, os };
}
function database(env) {
  if (!env.CONTENT_DB || typeof env.CONTENT_DB.prepare !== 'function') throw new Error('CONTENT_DB binding অনুপস্থিত।');
  return env.CONTENT_DB;
}
export async function recordSecurityEvent(env, request, type) {
  if (!['invalid_password', 'rate_limited'].includes(type)) throw new Error('অজানা নিরাপত্তা ঘটনা।');
  const date = new Date(), now = date.toISOString(), bucket = now.slice(0, 13);
  const ip = safeIp(request.headers.get('CF-Connecting-IP'));
  const cf = request.cf || {};
  const country = /^[A-Z]{2}$/.test(String(cf.country || '')) ? cf.country : '';
  // Only Cloudflare metadata, not client-supplied geolocation headers.
  const region = /^[\p{L}\p{N} .'-]{1,80}$/u.test(String(cf.region || '')) ? cf.region : '';
  const asn = Number.isSafeInteger(cf.asn) && cf.asn > 0 && cf.asn <= 4294967295 ? cf.asn : 0;
  const { browser, os } = deviceInfo(request.headers.get('User-Agent'));
  await database(env).prepare(`INSERT INTO admin_security_log
    (bucket, event_type, ip, country, region, asn, browser, os, first_seen, last_seen, attempts)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(bucket, event_type, ip, country, region, asn, browser, os)
    DO UPDATE SET last_seen=excluded.last_seen, attempts=admin_security_log.attempts+1`)
    .bind(bucket, type, ip, country, region, asn, browser, os, now, now).run();
}
export async function pruneSecurityEvents(env) {
  await database(env).prepare(`DELETE FROM admin_security_log WHERE last_seen < ? OR id IN
    (SELECT id FROM admin_security_log ORDER BY last_seen DESC, id DESC LIMIT -1 OFFSET 5000)`).bind(cutoff()).run();
}
export async function listSecurityEvents(env) {
  const result = await database(env).prepare(`SELECT id, event_type, ip, country, region, asn, browser, os, first_seen, last_seen, attempts
    FROM admin_security_log WHERE last_seen >= ? ORDER BY last_seen DESC, id DESC LIMIT 200`).bind(cutoff()).all();
  return (result.results || []).map(row => ({
    id: row.id, type: row.event_type, ip: row.ip, country: row.country, region: row.region,
    asn: row.asn, browser: row.browser, os: row.os, firstSeen: row.first_seen,
    lastSeen: row.last_seen, attempts: row.attempts,
  }));
}
