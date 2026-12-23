import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Sends one optional push notification through ntfy after a daily issue
// has been deployed. The random topic name is a bearer-style secret and is
// supplied by GitHub Actions Secret NTFY_TOPIC (never committed).

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const topic = (process.env.NTFY_TOPIC || '').trim();
// ntfy.sh rate-limits the shared GitHub Actions egress IPs. mzte.de is a
// community ntfy server that accepts these daily posts.
const server = (process.env.NTFY_SERVER || 'https://ntfy.mzte.de').replace(/\/+$/, '');

if (!topic) {
  console.log('[notify] NTFY_TOPIC is not set; skipping push notification.');
  process.exit(0);
}
if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) {
  throw new Error('NTFY_TOPIC must be 1–64 characters of letters, digits, _ or -');
}

const index = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'index.json'), 'utf8'));
const latest = index.latest;
const digest = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'digests', `${latest}.json`), 'utf8'));
const message = `${digest.masthead}：${digest.lead.title}`;

const payload = {
  topic,
  title: '知更 · 今日新一期',
  message: `${message}\n点开看今天的 3 分钟。`,
  click: 'https://lx411.github.io/zhigeng/',
  tags: ['books'],
  priority: 3,
};

try {
  const response = await fetch(`${server}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`ntfy HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const sent = await response.json().catch(() => ({}));
  console.log(`[notify] sent ntfy id=${sent.id || '?'}`);
} catch (error) {
  console.error(`[notify] failed: ${error.message}`);
  process.exitCode = 1;
}
