import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildIndex } from './build-index.mjs';
import { loadAll, validateData } from './validate-data.mjs';
import { shanghaiDateKey } from './fetch-candidates.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';
const DEFAULT_MODEL = 'deepseek-flash';

function asText(value, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function asList(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string' && entry.trim()).map((entry) => entry.trim()) : [];
}

function slugCandidate(candidate, index) {
  try {
    const host = new URL(candidate.url).hostname.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 24);
    return `${host || 'item'}-${index + 1}`;
  } catch {
    return `item-${index + 1}`;
  }
}

function sourceFromCandidate(candidate, fallbackDate) {
  return {
    sourceName: asText(candidate.sourceName, 'source'),
    sourceUrl: asText(candidate.url, ''),
    sourceDate: asText(candidate.sourceDate, fallbackDate),
  };
}

export function selectPromptCandidates(candidates, digestHistory, limit = 28) {
  const usedUrls = new Set();
  for (const digest of digestHistory) {
    for (const item of [digest.lead, ...(digest.signals || [])]) {
      if (item?.sourceUrl) usedUrls.add(item.sourceUrl.replace(/\/$/, ''));
    }
  }
  const fresh = candidates.filter((candidate) => !usedUrls.has(String(candidate.url || '').replace(/\/$/, '')));
  return (fresh.length >= 5 ? fresh : candidates).slice(0, limit);
}

export function buildCurateMessages({ date, candidates, digestHistory, threads, maxCandidates = 28 }) {
  const selected = selectPromptCandidates(candidates, digestHistory, maxCandidates);
  const threadIds = threads.map((thread) => `${thread.id} (${thread.name})`).join('、');
  const recent = [];
  const history = [...digestHistory].sort((a, b) => b.date.localeCompare(a.date));
  for (const digest of history) {
    for (const item of [...(digest.signals || [])].reverse().concat([digest.lead])) {
      if (!item) continue;
      recent.push(`id=${item.id} · ${digest.date} · ${item.title}`);
      if (recent.length >= 14) break;
    }
    if (recent.length >= 14) break;
  }
  const list = selected.map((candidate, index) => {
    const extras = [];
    if (candidate.points) extras.push(`HN ${candidate.points} points / ${candidate.comments || 0} comments`);
    if (candidate.sourceType) extras.push(`type=${candidate.sourceType}`);
    return `[${index + 1}] ${candidate.title}\n  source=${candidate.sourceName} | url=${candidate.url} | date=${candidate.sourceDate || date}${extras.length ? ` | ${extras.join(' | ')}` : ''}\n  summary=${(candidate.summary || '(no summary; use title/source only, be careful not to invent)').slice(0, 700)}`;
  }).join('\n\n');

  const system = `你是「知更」的主编。知更是一份给软件开发者与 AI 学习者的每日轻量知识卡：不做新闻汇总，只挑值得花 3 分钟、且过几天还能记住的内容。

筛选标准：
- 优先：官方发布、模型/架构进展、开发工具与语言变化、可验证的安全事件、能改变开发者做法的事实；
- 拒绝：纯融资/人事/口水战、无来源传闻、营销稿、泛泛的清单文、标题党、没有新信息的重复报道；
- 有任何不确定，措辞要谨慎；绝不能编造数字、日期、人名、能力或评测结果。只能使用给出的候选信息；
- 没有达到标准的候选也不要硬凑主线；但本次必须选出 1 条主线 + 1–3 条小信号。

用简体中文写。语气聪明、清楚、略带一点轻松的编辑感，但不要把事实写成段子。
输出必须是一个合法 JSON 对象，不要 markdown 代码块，不要额外解释。`;

  const user = `目标日期：${date}（Asia/Shanghai）
可用主题线（threads 只能从中选）：${threadIds}

候选：
${list}

最近已发布的内容（connections 只能引用这些 id；没有真正关系就返回 []）：
${recent.join('\n') || '(暂无)'}

请输出以下 JSON（字段不要改名）：
{
  "masthead": "4–12 个汉字的今日主题词，像一个好标题",
  "deck": "一句 20–45 字的副题",
  "lead": {
    "candidateIndex": 1,
    "kicker": "例如 AI 模型 · Google / 软件安全 · Linux",
    "title": "清晰的中文标题，不要夸张",
    "hook": "一句让人想继续看的话，≤45 字",
    "readMinutes": 3,
    "bullets": ["三句话抓住它：事实 bullet 1", "事实 bullet 2", "事实 bullet 3（可 4 条）"],
    "background": "前情 30 秒：让完全不知道背景的人也能看懂，2–3 句",
    "whyMatters": "为什么值得知道 / 对开发者意味着什么，2–3 句",
    "evidence": "一句关键证据或口径说明（可引用候选信息）",
    "tags": ["3–5 个短标签"],
    "threads": ["models", "industry"],
    "connections": [{"id": "上面最近已发布的 id", "note": "一句话说明它和这条主线的具体关系"}],
    "concept": {"term": "这条内容里的 1 个关键概念", "definition": "用一句话说清", "example": "一个具体例子"},
    "recall": {"question": "读完应该能回答的 1 个问题", "answer": "简短正确答案", "hint": "一个提示"}
  },
  "signals": [
    {"candidateIndex": 2, "title": "≤28 字的中文标题", "oneLiner": "2–3 句一针见血的小信号；保留关键数字与口径", "detail": "为什么记这一条 / 补充上下文 / 风险提示，2–3 句", "tags": ["2–4 个标签"], "threads": ["trust"]}
  ]
}

注意：
- lead.candidateIndex 必须指向不同候选；每个 signals.candidateIndex 必须不同，且不能和 lead 相同。
- 每个 lead.bullets 至少 3 条，每条是一个有信息量的事实，不要写空话。
- 如果候选只有标题没有摘要，必须克制，不要编造其没给出的事实；可以写作「官方发布了 X」这类最低限度的信息。
- signals 选 1–3 条；宁可 2 条高信号，不要凑 3 条垃圾。
- 每条 threads 选 1–2 条主题线；证据不足时 connections 返回 []。`;

  return {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    selected,
  };
}

function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('模型没有返回 JSON 对象');
  return JSON.parse(candidate.slice(start, end + 1));
}

export function digestFromModelOutput(output, { date, candidates, digestHistory = [], threads = [] }) {
  if (!output || typeof output !== 'object') throw new Error('模型输出为空');
  const threadIds = new Set(threads.map((thread) => thread.id));
  const existing = new Map();
  for (const digest of digestHistory) {
    for (const item of [digest.lead, ...(digest.signals || [])]) if (item?.id) existing.set(item.id, item);
  }
  const pickCandidate = (indexValue) => {
    const index = Number(indexValue) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= candidates.length) throw new Error(`candidateIndex 越界：${indexValue}`);
    return { candidate: candidates[index], index };
  };
  const cleanThreads = (value, fallback = ['models']) => {
    const list = asList(value).filter((id) => threadIds.has(id));
    return list.length ? [...new Set(list)].slice(0, 2) : fallback.filter((id) => threadIds.has(id));
  };
  const leadOut = output.lead || {};
  const { candidate: leadCandidate, index: leadIndex } = pickCandidate(leadOut.candidateIndex);
  const leadSource = sourceFromCandidate(leadCandidate, date);
  const connections = (Array.isArray(leadOut.connections) ? leadOut.connections : [])
    .filter((connection) => connection && typeof connection.id === 'string' && existing.has(connection.id) && connection.id !== `d${date}-lead`)
    .map((connection) => ({ id: connection.id, note: asText(connection.note, '同一主题线的上一条') }))
    .slice(0, 2);
  const lead = {
    id: `d${date}-lead`,
    kicker: asText(leadOut.kicker, `今日主线 · ${leadCandidate.sourceName}`),
    title: asText(leadOut.title, leadCandidate.title),
    sourceName: leadSource.sourceName,
    sourceUrl: leadSource.sourceUrl,
    sourceDate: leadSource.sourceDate,
    hook: asText(leadOut.hook, leadCandidate.title),
    readMinutes: Math.min(8, Math.max(2, Math.round(Number(leadOut.readMinutes) || 3))),
    bullets: asList(leadOut.bullets).slice(0, 5),
    background: asText(leadOut.background, ''),
    whyMatters: asText(leadOut.whyMatters, ''),
    evidence: asText(leadOut.evidence, ''),
    tags: asList(leadOut.tags).slice(0, 6).length ? asList(leadOut.tags).slice(0, 6) : [leadCandidate.sourceName],
    threads: cleanThreads(leadOut.threads, ['models']),
    connections,
    concept: {
      term: asText(leadOut.concept?.term, ''),
      definition: asText(leadOut.concept?.definition, ''),
      example: asText(leadOut.concept?.example, ''),
    },
    recall: {
      question: asText(leadOut.recall?.question, ''),
      answer: asText(leadOut.recall?.answer, ''),
      hint: asText(leadOut.recall?.hint, ''),
    },
  };
  if (lead.bullets.length < 3) throw new Error('lead.bullets 少于 3 条');
  if (!lead.background || !lead.whyMatters || !lead.concept.term || !lead.concept.definition || !lead.concept.example || !lead.recall.question || !lead.recall.answer) {
    throw new Error('模型输出的 lead 缺少 background / whyMatters / concept / recall 字段');
  }

  const usedIndices = new Set([leadIndex]);
  const signals = [];
  for (const raw of Array.isArray(output.signals) ? output.signals : []) {
    let picked;
    try { picked = pickCandidate(raw.candidateIndex); } catch { continue; }
    if (usedIndices.has(picked.index)) continue;
    usedIndices.add(picked.index);
    const source = sourceFromCandidate(picked.candidate, date);
    const oneLiner = asText(raw.oneLiner, '');
    const detail = asText(raw.detail, '');
    if (!oneLiner || !detail) continue;
    signals.push({
      id: `d${date}-s${signals.length + 1}`,
      title: asText(raw.title, picked.candidate.title),
      sourceName: source.sourceName,
      sourceUrl: source.sourceUrl,
      sourceDate: source.sourceDate,
      oneLiner,
      detail,
      tags: asList(raw.tags).slice(0, 5).length ? asList(raw.tags).slice(0, 5) : [picked.candidate.sourceName],
      threads: cleanThreads(raw.threads, ['models']),
    });
    if (signals.length >= 3) break;
  }
  if (signals.length === 0) throw new Error('模型没有输出有效的小信号');
  return {
    date,
    masthead: asText(output.masthead, '今日知更'),
    deck: asText(output.deck, lead.title),
    lead,
    signals,
  };
}

async function callChat(messages, { baseUrl, apiKey, model, timeoutMs = 90000, fetchImpl = fetch }) {
  const url = `${String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '')}/chat/completions`;
  const body = {
    model,
    messages,
    temperature: 0.35,
    max_tokens: 3200,
    stream: false,
  };
  if (/api\.deepseek\.com/i.test(url)) body.thinking = { type: 'disabled' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 240);
      throw new Error(`LLM HTTP ${response.status}: ${detail}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('LLM 响应里没有 choices[0].message.content');
    return { content, usage: data.usage || null };
  } finally {
    clearTimeout(timer);
  }
}

export async function curateCandidates({
  date,
  root = ROOT,
  candidates,
  force = false,
  baseUrl = process.env.ZHIGENG_LLM_BASE_URL || DEFAULT_BASE_URL,
  apiKey = process.env.DEEPSEEK_API_KEY || process.env.ZHIGENG_LLM_API_KEY || '',
  model = process.env.ZHIGENG_LLM_MODEL || DEFAULT_MODEL,
  fetchImpl = fetch,
} = {}) {
  const dateKey = date || shanghaiDateKey();
  if (!apiKey) throw new Error('缺少 API Key：设置 DEEPSEEK_API_KEY（或 ZHIGENG_LLM_API_KEY）后再运行 curate');
  const outFile = path.join(root, 'data', 'digests', `${dateKey}.json`);
  if (!force) {
    try {
      await fs.access(outFile);
      throw new Error(`${dateKey} 已存在；使用 --force 才会覆盖`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const data = await loadAll(root);
  const candidateList = candidates || (JSON.parse(await fs.readFile(path.join(root, 'data', 'candidates', `${dateKey}.json`), 'utf8')).candidates || []);
  if (!Array.isArray(candidateList) || candidateList.length === 0) throw new Error(`${dateKey} 没有候选可筛选`);
  const history = data.digests.filter((digest) => digest.date < dateKey);
  const { messages, selected } = buildCurateMessages({ date: dateKey, candidates: candidateList, digestHistory: history, threads: data.threads });
  const { content, usage } = await callChat(messages, { baseUrl, apiKey, model, fetchImpl });
  const parsed = extractJson(content);
  const digest = digestFromModelOutput(parsed, { date: dateKey, candidates: selected, digestHistory: history, threads: data.threads });
  await fs.writeFile(outFile, `${JSON.stringify(digest, null, 2)}\n`, 'utf8');
  try {
    await buildIndex(root);
    await validateData(root, { verbose: false });
  } catch (error) {
    await fs.rm(outFile, { force: true });
    await buildIndex(root);
    throw new Error(`生成内容未通过校验，已回滚：${error.message}`);
  }
  return { digest, usage, candidateCount: selected.length };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const arg = (name) => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : null;
  };
  try {
    const date = arg('--date') || shanghaiDateKey();
    const result = await curateCandidates({ date, force: process.argv.includes('--force') });
    const usage = result.usage ? ` · ${result.usage.total_tokens || '?'} tokens` : '';
    console.log(`[curate] ${date}: ${result.digest.masthead}${usage}`);
  } catch (error) {
    console.error(`[curate] failed: ${error.message}`);
    process.exit(1);
  }
}
