// Servidor local: sirve la web y genera los crucigramas que falten.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensure, localDate } from './scripts/generate.mjs';

const pub = fileURLToPath(new URL('public', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const port = process.env.PORT || 4711;

let busy = false;
async function refresh() {
  if (busy) return;
  busy = true;
  for (const d of [localDate(), localDate(1)]) await ensure(d).catch((e) => console.error(d, e.message));
  busy = false;
}
await refresh();
setInterval(refresh, 30 * 60e3);

createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = join(pub, path === '/' ? 'index.html' : path);
    if (!file.startsWith(pub + '/')) throw new Error('fuera de public');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Crucigrama en http://localhost:${port}`));
