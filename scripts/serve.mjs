import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const portArgIndex = args.indexOf('--port');
const port = Number(process.env.PORT || (portArgIndex >= 0 ? args[portArgIndex + 1] : 0) || 4173);
const host = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

function resolvePath(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(urlPath, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const resolved = path.resolve(ROOT, `.${pathname}`);
  if (resolved !== ROOT && !resolved.startsWith(`${ROOT}${path.sep}`)) return null;
  return resolved;
}

const server = http.createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end('Method Not Allowed');
    return;
  }
  const filePath = resolvePath(request.url || '/');
  if (!filePath) {
    response.writeHead(400);
    response.end('Bad Request');
    return;
  }
  try {
    let stat = await fs.stat(filePath);
    let target = filePath;
    if (stat.isDirectory()) {
      target = path.join(filePath, 'index.html');
      stat = await fs.stat(target);
    }
    if (!stat.isFile()) {
      response.writeHead(404);
      response.end('Not Found');
      return;
    }
    const data = await fs.readFile(target);
    const ext = path.extname(target).toLowerCase();
    response.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': ext === '.json' ? 'no-store' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') response.end();
    else response.end(data);
  } catch {
    response.writeHead(404);
    response.end('Not Found');
  }
});

server.on('error', (error) => {
  console.error(`[serve] ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`[serve] 知更 running at http://${host}:${port}/`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
