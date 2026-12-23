import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isHttpUrl(value) {
  if (!isText(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function validateUrlAndDate(item, label, errors) {
  if (!isHttpUrl(item.sourceUrl)) errors.push(`${label}: sourceUrl must be an http(s) URL`);
  if (!isText(item.sourceName)) errors.push(`${label}: sourceName is empty`);
  if (!DATE_RE.test(item.sourceDate || '')) errors.push(`${label}: sourceDate must be YYYY-MM-DD`);
  if (!isText(item.title)) errors.push(`${label}: title is empty`);
  if (!Array.isArray(item.tags) || item.tags.length === 0) errors.push(`${label}: tags is empty`);
}

export async function loadAll(root = ROOT) {
  const digestDir = path.join(root, 'data', 'digests');
  const names = (await fs.readdir(digestDir)).filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort();
  const dates = names.map((name) => name.slice(0, 10));
  const digests = [];
  for (const date of dates) digests.push(await readJson(path.join(digestDir, `${date}.json`)));
  const threads = await readJson(path.join(root, 'data', 'threads.json'));
  const primer = await readJson(path.join(root, 'data', 'primer.json'));
  let index = null;
  try { index = await readJson(path.join(root, 'data', 'index.json')); } catch { /* index is built separately */ }
  return { dates, digests, threads, primer, index };
}

export async function validateData(root = ROOT, { verbose = true } = {}) {
  const errors = [];
  let data;
  try {
    data = await loadAll(root);
  } catch (error) {
    throw new Error(`无法读取数据文件：${error.message}`);
  }
  const { dates, digests, threads, primer, index } = data;
  if (dates.length < 7) errors.push(`至少需要 7 天内容，目前只有 ${dates.length} 天`);
  if (new Set(dates).size !== dates.length) errors.push('digests has duplicate dates');
  for (let i = 1; i < dates.length; i += 1) {
    const prev = new Date(`${dates[i - 1]}T00:00:00Z`);
    const curr = new Date(`${dates[i]}T00:00:00Z`);
    if (curr - prev !== 86400000) errors.push(`digest dates are not consecutive: ${dates[i - 1]} → ${dates[i]}`);
  }
  if (!DATE_RE.test(index?.latest || '')) errors.push('data/index.json has no latest date');
  else if (index.latest !== dates[dates.length - 1]) errors.push('data/index.json latest is not the newest digest');
  if (JSON.stringify(index?.dates) !== JSON.stringify(dates)) errors.push('data/index.json dates do not match data/digests');

  const threadIds = new Set();
  for (const [i, thread] of threads.entries()) {
    for (const field of ['id', 'name', 'glyph', 'accent', 'blurb']) {
      if (!isText(thread[field])) errors.push(`threads[${i}]: ${field} is empty`);
    }
    if (threadIds.has(thread.id)) errors.push(`duplicate thread id ${thread.id}`);
    threadIds.add(thread.id);
  }
  if (threadIds.size < 4) errors.push('需要至少 4 条主题线');

  const primerIds = new Set();
  for (const [i, item] of primer.entries()) {
    for (const field of ['term', 'tagline', 'body']) if (!isText(item[field])) errors.push(`primer[${i}]: ${field} is empty`);
    if (!item.id || primerIds.has(item.id)) errors.push(`primer[${i}]: invalid or duplicate id`);
    primerIds.add(item.id);
    if (!threadIds.has(item.relatedThread)) errors.push(`primer[${i}]: unknown relatedThread ${item.relatedThread}`);
  }
  if (primer.length < 8) errors.push('前情地图至少要有 8 张卡');

  const allIds = new Set();
  const itemCountsByThread = new Map([...threadIds].map((id) => [id, 0]));
  let totalItems = 0;
  for (const [dayIndex, digest] of digests.entries()) {
    const date = dates[dayIndex];
    const prefix = `${date}`;
    if (digest.date !== date) errors.push(`${prefix}: digest.date does not match file name`);
    for (const field of ['masthead', 'deck']) if (!isText(digest[field])) errors.push(`${prefix}: ${field} is empty`);
    if (!digest.lead || typeof digest.lead !== 'object') { errors.push(`${prefix}: lead missing`); continue; }
    const lead = digest.lead;
    if (!isText(lead.id)) errors.push(`${prefix}: lead.id missing`);
    if (allIds.has(lead.id)) errors.push(`${prefix}: duplicate id ${lead.id}`);
    allIds.add(lead.id);
    for (const field of ['kicker', 'title', 'hook', 'background', 'whyMatters']) {
      if (!isText(lead[field])) errors.push(`${prefix} lead: ${field} is empty`);
    }
    if (!Array.isArray(lead.bullets) || lead.bullets.length < 3 || lead.bullets.some((b) => !isText(b))) {
      errors.push(`${prefix} lead: bullets needs at least 3 non-empty entries`);
    }
    if (!Number.isInteger(lead.readMinutes) || lead.readMinutes < 1 || lead.readMinutes > 15) errors.push(`${prefix} lead: readMinutes invalid`);
    validateUrlAndDate(lead, `${prefix} lead`, errors);
    if (!Array.isArray(lead.threads) || lead.threads.length === 0) errors.push(`${prefix} lead: threads empty`);
    for (const threadId of lead.threads || []) {
      if (!threadIds.has(threadId)) errors.push(`${prefix} lead: unknown thread ${threadId}`);
      else itemCountsByThread.set(threadId, itemCountsByThread.get(threadId) + 1);
    }
    if (!lead.concept || !isText(lead.concept.term) || !isText(lead.concept.definition) || !isText(lead.concept.example)) {
      errors.push(`${prefix} lead: concept incomplete`);
    }
    if (!lead.recall || !isText(lead.recall.question) || !isText(lead.recall.answer)) errors.push(`${prefix} lead: recall incomplete`);
    if (!Array.isArray(lead.connections)) errors.push(`${prefix} lead: connections must be an array`);
    for (const connection of lead.connections || []) {
      if (!isText(connection.id) || !isText(connection.note)) errors.push(`${prefix} lead: malformed connection`);
      else if (!allIds.has(connection.id)) errors.push(`${prefix} lead: connection target ${connection.id} not found earlier`);
      if (connection.id === lead.id) errors.push(`${prefix} lead: connection points to itself`);
    }
    if (!Array.isArray(digest.signals) || digest.signals.length < 1 || digest.signals.length > 3) {
      errors.push(`${prefix}: signals must have 1–3 entries`);
    }
    for (const [signalIndex, signal] of (digest.signals || []).entries()) {
      const label = `${prefix} signal[${signalIndex}]`;
      if (!isText(signal.id)) errors.push(`${label}: id missing`);
      if (allIds.has(signal.id)) errors.push(`${label}: duplicate id ${signal.id}`);
      allIds.add(signal.id);
      for (const field of ['oneLiner', 'detail']) if (!isText(signal[field])) errors.push(`${label}: ${field} is empty`);
      validateUrlAndDate(signal, label, errors);
      if (!Array.isArray(signal.threads) || signal.threads.length === 0) errors.push(`${label}: threads empty`);
      for (const threadId of signal.threads || []) {
        if (!threadIds.has(threadId)) errors.push(`${label}: unknown thread ${threadId}`);
        else itemCountsByThread.set(threadId, itemCountsByThread.get(threadId) + 1);
      }
    }
    totalItems += 1 + (digest.signals || []).length;
  }
  for (const [threadId, count] of itemCountsByThread) {
    if (count < 2) errors.push(`thread ${threadId} has only ${count} item(s); need at least 2 to make a line`);
  }
  if (!digests.every((d) => d.lead && d.lead.id)) errors.push('some digest has no lead');
  if (errors.length > 0) throw new Error(`数据校验失败（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
  const summary = { dates: dates.length, items: totalItems, threads: threads.length, primer: primer.length, latest: dates[dates.length - 1] };
  if (verbose) console.log(`[validate] ok · ${summary.dates} days · ${summary.items} items · ${summary.threads} threads · ${summary.primer} primer cards · latest ${summary.latest}`);
  return summary;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await validateData();
}
