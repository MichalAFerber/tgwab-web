// Serve one site's dist/ locally with the SAME headers Cloudflare Pages will
// apply in production — parsed straight out of its dist/_headers — so the
// Playwright harness (§15) exercises each site under the real deployed CSP,
// not a permissive dev server. Also mimics Pages' 404.html behavior.
// Select the site with SITE=<ferber|tgwab|dev|kj4dia|ferberme> and PORT=<n>.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';

const SITE = process.env.SITE ?? 'ferber';
const ROOT = new URL(`../sites/${SITE}/dist/`, import.meta.url).pathname;
const PORT = Number(process.env.PORT ?? 4321);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.pf_meta': 'application/octet-stream',
  '.pf_fragment': 'application/octet-stream',
  '.pf_index': 'application/octet-stream',
};

// Parse dist/_headers into its rules: { path, unset, set }. Absolute-URL rules
// (the *.pages.dev noindex) never match here and are skipped.
async function loadRules() {
  const rules = [];
  try {
    const raw = await readFile(join(ROOT, '_headers'), 'utf8');
    for (const line of raw.split('\n')) {
      if (!line.trim() || line.startsWith('#')) continue;
      if (!/^\s/.test(line)) {
        rules.push({ path: line.trim(), unset: [], set: [] });
        continue;
      }
      const text = line.trim();
      const i = text.indexOf(':');
      if (text.startsWith('! ')) rules.at(-1).unset.push(text.slice(2).trim().toLowerCase());
      else if (i > -1) rules.at(-1).set.push([text.slice(0, i).trim().toLowerCase(), text.slice(i + 1).trim()]);
    }
  } catch {
    console.warn(`[serve-with-csp] no ${SITE} dist/_headers found — serving without CSP`);
  }
  return rules.filter((r) => r.path.startsWith('/'));
}

// Pages applies every rule that matches, in file order. "! Name" removes what an
// earlier rule set; a name set twice is joined with a comma.
function headersFor(pathname) {
  const map = {};
  for (const { path, unset, set } of rules) {
    const hit = path.endsWith('*') ? pathname.startsWith(path.slice(0, -1)) : pathname === path;
    if (!hit) continue;
    for (const name of unset) delete map[name];
    for (const [name, value] of set) map[name] = map[name] ? `${map[name]}, ${value}` : value;
  }
  return map;
}

async function resolveFile(pathname) {
  let p = normalize(decodeURIComponent(pathname.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  let file = join(ROOT, p);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    else if (!extname(file)) file = join(ROOT, p, 'index.html');
    await stat(file);
    return { file, status: 200 };
  } catch {
    try {
      const idx = join(ROOT, p, 'index.html');
      await stat(idx);
      return { file: idx, status: 200 };
    } catch {
      return { file: join(ROOT, '404.html'), status: 404 };
    }
  }
}

const rules = await loadRules();

createServer(async (req, res) => {
  const { file, status } = await resolveFile(req.url ?? '/');
  const headers = headersFor(new URL(req.url ?? '/', 'http://localhost').pathname);
  try {
    const body = await readFile(file);
    res.writeHead(status, { ...headers, 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(500, headers);
    res.end('500');
  }
}).listen(PORT, () =>
  console.log(`[serve-with-csp] ${SITE}/dist on http://localhost:${PORT} under production headers`),
);
