import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  parseFeed,
  parseHnHits,
  parseHfDailyPapers,
  dedupeCandidates,
  scoreCandidate,
  isOnTopic,
  canonicalUrl,
} from './lib/feeds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function shanghaiDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

function dateToShanghaiKey(date) {
  return shanghaiDateKey(date);
}

function windowFor(dateKey) {
  const start = new Date(`${dateKey}T00:00:00+08:00`);
  if (Number.isNaN(start.getTime())) throw new Error(`无效日期：${dateKey}`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return {
    start,
    end,
    isoStart: start.toISOString(),
    isoEnd: end.toISOString(),
    since: new Date(start.getTime() - 36 * 60 * 60 * 1000),
    until: new Date(end.getTime() + 3 * 60 * 60 * 1000),
  };
}

async function fetchWithTimeout(url, { timeoutMs = 15000, fetchImpl = fetch, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, options = {}) {
  const response = await fetchWithTimeout(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.text();
}

async function fetchJsonUrl(url, options = {}) {
  const response = await fetchWithTimeout(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json();
}

export async function fetchHackerNews(dateKey, config, { fetchImpl } = {}) {
  const { start, end } = windowFor(dateKey);
  const params = new URLSearchParams({
    tags: 'story',
    numericFilters: `created_at_i>${Math.floor(start.getTime() / 1000)},created_at_i<${Math.floor(end.getTime() / 1000)}`,
    hitsPerPage: '1000',
  });
  const url = `https://hn.algolia.com/api/v1/search_by_date?${params.toString()}`;
  const payload = await fetchJsonUrl(url, { fetchImpl, timeoutMs: 20000 });
  return parseHnHits(payload.hits, config?.hn?.minPoints || 0).filter((candidate) => isOnTopic(candidate, config));
}

export async function fetchHfDailyPapers(dateKey, { fetchImpl } = {}) {
  const url = `https://huggingface.co/api/daily_papers?date=${encodeURIComponent(dateKey)}`;
  const payload = await fetchJsonUrl(url, { fetchImpl, timeoutMs: 20000 });
  return parseHfDailyPapers(payload, dateKey);
}

export async function fetchRssSources(dateKey, config, { fetchImpl, timeoutMs = 15000 } = {}) {
  const { since, until } = windowFor(dateKey);
  const results = [];
  const failures = [];
  await Promise.all((config.rss || []).map(async (source) => {
    try {
      const xml = await fetchText(source.url, { fetchImpl, timeoutMs, headers: { 'User-Agent': 'Zhigeng-Daily/0.1 (+personal news reader)' } });
      const entries = parseFeed(xml, source.name, source.weight || 2)
        .filter((entry) => {
          if (!entry.publishedAt) return false;
          const date = new Date(entry.publishedAt);
          return date >= since && date <= until;
        });
      results.push(...entries);
    } catch (error) {
      failures.push({ source: source.name, error: error.message });
    }
  }));
  return { items: results, failures };
}

function withCandidateMeta(candidate, dateKey, config) {
  const published = candidate.publishedAt ? new Date(candidate.publishedAt) : null;
  return {
    ...candidate,
    url: canonicalUrl(candidate.url),
    sourceDate: candidate.publishedAt ? dateToShanghaiKey(new Date(candidate.publishedAt)) : dateKey,
    inWindowPublished: published ? published.toISOString() : null,
    score: Number(scoreCandidate(candidate, config).toFixed(2)),
  };
}

export async function fetchCandidates({ date, root = ROOT, config, fetchImpl, write = true } = {}) {
  const dateKey = date || shanghaiDateKey();
  const cfg = config || JSON.parse(await fs.readFile(path.join(root, 'config', 'sources.json'), 'utf8'));
  const warnings = [];
  let rssItems = [];
  let hfItems = [];
  let hnItems = [];

  const [rssResult, hfResult, hnResult] = await Promise.allSettled([
    fetchRssSources(dateKey, cfg, { fetchImpl }),
    cfg.hfDailyPapers === false ? Promise.resolve([]) : fetchHfDailyPapers(dateKey, { fetchImpl }),
    fetchHackerNews(dateKey, cfg, { fetchImpl }),
  ]);

  if (rssResult.status === 'fulfilled') {
    rssItems = rssResult.value.items;
    for (const failure of rssResult.value.failures) warnings.push(`RSS ${failure.source}: ${failure.error}`);
  } else {
    warnings.push(`RSS: ${rssResult.reason?.message || rssResult.reason}`);
  }
  if (hfResult.status === 'fulfilled') hfItems = hfResult.value;
  else warnings.push(`HF: ${hfResult.reason?.message || hfResult.reason}`);
  if (hnResult.status === 'fulfilled') hnItems = hnResult.value;
  else warnings.push(`HN: ${hnResult.reason?.message || hnResult.reason}`);

  const merged = dedupeCandidates([...rssItems, ...hfItems, ...hnItems].map((candidate) => withCandidateMeta(candidate, dateKey, cfg)));
  const candidates = merged.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  const payload = {
    date: dateKey,
    generatedAt: new Date().toISOString(),
    timezone: 'Asia/Shanghai',
    window: { start: windowFor(dateKey).isoStart, end: windowFor(dateKey).isoEnd },
    counts: { rss: rssItems.length, hf: hfItems.length, hn: hnItems.length, merged: merged.length },
    warnings,
    candidates,
  };
  if (write) {
    const outDir = path.join(root, 'data', 'candidates');
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, `${dateKey}.json`), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }
  return payload;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const arg = (name) => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : null;
  };
  try {
    const date = arg('--date') || shanghaiDateKey();
    const result = await fetchCandidates({ date });
    console.log(`[fetch] ${date} · rss=${result.counts.rss} hf=${result.counts.hf} hn=${result.counts.hn} → merged=${result.counts.merged}`);
    if (result.warnings.length > 0) console.log(`[fetch] warnings: ${result.warnings.length} (source failures are non-fatal)`);
    console.log(`[fetch] top: ${result.candidates.slice(0, 5).map((c) => c.title).join(' | ')}`);
  } catch (error) {
    console.error(`[fetch] failed: ${error.message}`);
    process.exit(1);
  }
}
