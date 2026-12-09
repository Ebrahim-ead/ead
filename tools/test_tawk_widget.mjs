#!/usr/bin/env node
/**
 * Verify the tawk.to widget is wired into every public HTML page exactly once.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const widgetPath = path.join(ROOT, 'assets', 'tawk-chat.js');
const shellPath = path.join(ROOT, 'assets', 'site-shell.js');
const swPath = path.join(ROOT, 'sw.js');
const expectedUrl = 'https://embed.tawk.to/6b131585a00da33cffcaf91e/1k918o548';

function htmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'assets' || entry.name === 'cloudflare-admin') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) htmlFiles(full, out);
    else if (entry.name.endsWith('.html') && entry.name !== 'admin.html' && !/^google[0-9a-f]+\.html$/i.test(entry.name)) out.push(full);
  }
  return out;
}

const widget = fs.readFileSync(widgetPath, 'utf8');
const shell = fs.readFileSync(shellPath, 'utf8');
const sw = fs.readFileSync(swPath, 'utf8');
const pages = htmlFiles(ROOT);
let pass = 0;
let fail = 0;
function check(ok, message) {
  if (ok) { pass++; console.log('  ✓ ' + message); }
  else { fail++; console.log('  ✗ ' + message); }
}

console.log('\ntawk.to widget');
check(widget.includes(expectedUrl), 'widget script uses the supplied tawk.to property/widget URL');
check(/window\.Tawk_API\s*=\s*window\.Tawk_API\s*\|\|\s*\{\}/.test(widget), 'Tawk_API is initialized globally');
check(/s1\.async\s*=\s*true/.test(widget), 'third-party widget loads asynchronously');
check(/setAttribute\("crossorigin",\s*"\*"\)/.test(widget), 'cross-origin attribute is preserved');
check(/__eadTawkWidgetStarted/.test(widget), 'duplicate bootstrap is guarded');
check(!/chat-launcher|hideWidget|maximize\(/.test(widget), 'no custom launcher or widget visibility override');
check(/new URL\("tawk-chat\.js\?v=\d+",\s*shellScript\.src\)/.test(shell), 'shared site shell resolves the widget asset relative to itself');
const shellVersion = Number(sw.match(/SHELL_VERSION\s*=\s*'v(\d+)'/)?.[1]);
check(shellVersion >= 43, 'service-worker shell version includes the responsive-navigation accessibility styles');

console.log('\nHTML coverage');
for (const file of pages) {
  const html = fs.readFileSync(file, 'utf8');
  const hasShell = /<script\b[^>]*\bsrc=["'][^"']*site-shell\.js(?:[?#][^"']*)?["']/i.test(html);
  const hasDirectWidget = /<script\b[^>]*\bsrc=["'][^"']*tawk-chat\.js(?:[?#][^"']*)?["']/i.test(html);
  const count = (html.match(/tawk-chat\.js/gi) || []).length;
  check((hasShell || hasDirectWidget) && count <= 1, `${path.relative(ROOT, file)}: widget loads through shared shell or one direct include`);
}

console.log(`\n${fail ? '✗' : '✓'} পাশ ${pass} · ফেল ${fail}`);
process.exit(fail ? 1 : 0);
