import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SRS_INTERVALS, addDays, daysBetween, dueRecallEntries, localDateKey,
  markLead, markPrimerRead, normalizeUserState, reviewRecall, toggleBookmark, weekdayLabel,
} from '../core.js';
import { buildIndex } from './build-index.mjs';
import { loadAll, validateData } from './validate-data.mjs';
import {
  canonicalUrl, dedupeCandidates, isOnTopic, parseFeed, parseHfDailyPapers,
  parseHnHits, scoreCandidate,
} from './lib/feeds.mjs';
import { buildCurateMessages, digestFromModelOutput, selectPromptCandidates } from './curate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (error) {
    console.error(`✗ ${name}`);
    console.error(error.stack || error);
    process.exitCode = 1;
  }
}

await test('日期运算与星期标签', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
  assert.equal(daysBetween('2026-12-20', '2026-12-23'), 3);
  assert.match(weekdayLabel('2026-12-23'), /^星期[日一二三四五六]$/);
  assert.equal(localDateKey(new Date(2026, 11, 23)), '2026-12-23');
});

await test('用户状态清洗：拒绝坏数据，保留合理值', () => {
  const cleaned = normalizeUserState({
    theme: 'neon',
    marks: { a: { status: 'nope' }, b: { status: 'got' } },
    recall: { '2026-12-23': { box: 999, due: 'bad' }, nope: {} },
    bookmarks: { x: true, y: false },
    primerRead: { p: true, q: 0 },
    streak: { date: null, count: 9 },
  });
  assert.equal(cleaned.theme, 'auto');
  assert.deepEqual(cleaned.marks, { b: { status: 'got', at: null } });
  assert.equal(cleaned.recall['2026-12-23'].box, SRS_INTERVALS.length - 1);
  assert.equal(cleaned.recall['2026-12-23'].due, '2026-12-24');
  assert.equal('nope' in cleaned.recall, false);
  assert.deepEqual(cleaned.bookmarks, { x: true });
  assert.deepEqual(cleaned.primerRead, { p: true });
  assert.equal(cleaned.streak.count, 0);
});

await test('读完 → 安排间隔 → 复习反馈', () => {
  let user = normalizeUserState(null);
  user = markLead(user, '2026-12-20', 'd2026-12-20-lead', 'got', '2026-12-23');
  assert.equal(user.marks['d2026-12-20-lead'].status, 'got');
  assert.equal(user.recall['2026-12-20'].box, 1);
  assert.equal(user.recall['2026-12-20'].due, addDays('2026-12-23', 3));
  assert.equal(user.streak.count, 1);

  user = markLead(user, '2026-12-21', 'd2026-12-21-lead', 'saved', '2026-12-24');
  assert.equal(user.bookmarks['d2026-12-21-lead'], true);
  assert.equal(user.recall['2026-12-21'].due, '2026-12-25');
  assert.equal(user.streak.count, 2);

  const due = dueRecallEntries(user, '2026-12-26');
  assert.deepEqual(due.map(([date]) => date).sort(), ['2026-12-20', '2026-12-21']);

  user = reviewRecall(user, '2026-12-20', true, '2026-12-26');
  assert.equal(user.recall['2026-12-20'].box, 2);
  assert.equal(user.recall['2026-12-20'].due, addDays('2026-12-26', 7));
  user = reviewRecall(user, '2026-12-21', false, '2026-12-26');
  assert.equal(user.recall['2026-12-21'].box, 0);
  assert.equal(user.recall['2026-12-21'].due, '2026-12-27');
  assert.equal(dueRecallEntries(user, '2026-12-26').length, 0);

  const fuzzy = markLead(user, '2026-12-22', 'd2026-12-22-lead', 'fuzzy', '2026-12-26');
  assert.equal(fuzzy.recall['2026-12-22'].box, 0);
  assert.equal(fuzzy.recall['2026-12-22'].due, '2026-12-27');
});

await test('收藏与前情地图进度', () => {
  let user = normalizeUserState(null);
  user = toggleBookmark(user, 's1');
  assert.equal(user.bookmarks.s1, true);
  user = toggleBookmark(user, 's1');
  assert.equal(user.bookmarks.s1, undefined);
  user = markPrimerRead(user, 'transformer');
  assert.equal(user.primerRead.transformer, true);
});

await test('真实数据通过结构校验（8 天 / 25 条 / 5 条主题线）', async () => {
  const summary = await validateData(ROOT, { verbose: false });
  assert.equal(summary.dates, 8);
  assert.equal(summary.items, 25);
  assert.equal(summary.threads, 5);
  assert.equal(summary.primer, 10);
  assert.equal(summary.latest, '2026-12-23');
});

await test('RSS / Atom 解析、HTML 实体与链接清洗', () => {
  const rss = `<rss><channel><item><title>Alpha &amp; Beta</title><link>https://example.com/a?utm_source=x&amp;ref=feed</link><pubDate>Wed, 23 Dec 2026 08:00:00 GMT</pubDate><description><![CDATA[<p>Hello <b>world</b></p>]]></description></item></channel></rss>`;
  const items = parseFeed(rss, 'Demo', 4);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Alpha & Beta');
  assert.equal(canonicalUrl(items[0].url), 'https://example.com/a');
  assert.equal(items[0].summary, 'Hello world');
  assert.equal(items[0].sourceWeight, 4);
  assert.equal(new Date(items[0].publishedAt).toISOString(), '2026-12-23T08:00:00.000Z');
  const atom = `<feed><entry><title>Atom Item</title><link rel="alternate" href="https://example.com/atom"/><published>2026-12-23T01:00:00Z</published><summary>Short summary</summary></entry></feed>`;
  const atomItems = parseFeed(atom, 'Atom');
  assert.equal(atomItems[0].url, 'https://example.com/atom');
  assert.equal(atomItems[0].summary, 'Short summary');
});

await test('HN / HF 候选归一化、去重与主题过滤', () => {
  const hn = parseHnHits([
    { objectID: 1, title: 'OpenAI ships a new model', url: 'https://openai.com/index/model', points: 180, num_comments: 42, created_at_i: 1797921900 },
    { objectID: 2, title: 'A random story', url: 'https://example.com/random', points: 90, num_comments: 1, created_at_i: 1797921900 },
  ], 70);
  assert.equal(hn.length, 2);
  assert.equal(hn[0].sourceName, 'openai.com');
  assert.equal(hn[0].points, 180);
  assert.equal(hn[0].hnUrl, 'https://news.ycombinator.com/item?id=1');
  const config = { trustedDomains: ['openai.com'], priorityKeywords: ['model', 'ai'] };
  assert.equal(isOnTopic(hn[0], config), true);
  assert.equal(isOnTopic(hn[1], config), false);
  assert.ok(scoreCandidate(hn[0], config) > scoreCandidate(hn[1], config));

  const deduped = dedupeCandidates([
    { title: 'OpenAI ships a new model', url: 'https://openai.com/index/model?utm_source=a', points: 12, sourceType: 'hn', sourceWeight: 2 },
    { title: 'OpenAI ships a new model', url: 'https://openai.com/index/model', points: 180, sourceType: 'rss', sourceWeight: 5, summary: 'official summary' },
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].points, 180);
  assert.equal(deduped[0].sourceWeight, 5);
  assert.equal(deduped[0].summary, 'official summary');

  const papers = parseHfDailyPapers([{ paper: { id: '2612.12345', title: 'A paper', summary: '<p>Abstract text</p>' } }], '2026-12-23');
  assert.equal(papers.length, 1);
  assert.equal(papers[0].url, 'https://huggingface.co/papers/2612.12345');
  assert.equal(papers[0].summary, 'Abstract text');
});

await test('自动策展：prompt 包含候选，并生成可通过完整校验的新一期', async () => {
  const data = await loadAll(ROOT);
  const candidates = [
    { title: 'Example Model 2 released', url: 'https://openai.com/example-model-2', sourceName: 'openai.com', sourceType: 'hn', sourceDate: '2026-12-23', score: 20, points: 200, summary: 'A new model', publishedAt: '2026-12-23T08:00:00.000Z' },
    { title: 'A new TypeScript release', url: 'https://devblogs.microsoft.com/typescript/example', sourceName: 'Microsoft TypeScript Blog', sourceType: 'rss', sourceDate: '2026-12-23', score: 18, summary: 'New compiler API' },
    { title: 'New security advisory', url: 'https://nvd.nist.gov/vuln/detail/example', sourceName: 'NVD', sourceType: 'hn', sourceDate: '2026-12-23', score: 16, points: 120, summary: 'Advisory details' },
  ];
  const olderLead = data.digests[data.digests.length - 1].lead;
  const { messages, selected } = buildCurateMessages({ date: '2026-12-24', candidates, digestHistory: data.digests, threads: data.threads });
  assert.equal(messages.length, 2);
  assert.match(messages[1].content, /Example Model 2/);
  assert.match(messages[1].content, /candidateIndex/);
  assert.match(messages[0].content, /不得|不能|不要|编造/);
  assert.equal(selected.length, 3);

  const modelOutput = {
    masthead: '明早的测试刊',
    deck: '一条自动策展的测试副题。',
    lead: {
      candidateIndex: 1, kicker: 'AI 模型 · 测试', title: 'Example Model 2 发布', hook: '一句话先说重点。', readMinutes: 3,
      bullets: ['事实一。', '事实二。', '事实三。'], background: '背景一句话。', whyMatters: '为什么重要一句话。', evidence: '来自官方。',
      tags: ['测试', '模型'], threads: ['models'], connections: [{ id: olderLead.id, note: '与昨天那条的关系。' }],
      concept: { term: '测试概念', definition: '定义。', example: '例子。' },
      recall: { question: '测试问题？', answer: '测试答案。', hint: '测试提示。' },
    },
    signals: [
      { candidateIndex: 2, title: '第二条测试信号', oneLiner: '一个小信号。', detail: '为什么值得记。', tags: ['类型'], threads: ['devtools'] },
      { candidateIndex: 3, title: '第三条测试信号', oneLiner: '另一个小信号。', detail: '为什么值得记。', tags: ['安全'], threads: ['security'] },
    ],
  };
  const digest = digestFromModelOutput(modelOutput, { date: '2026-12-24', candidates: selected, digestHistory: data.digests, threads: data.threads });
  assert.equal(digest.date, '2026-12-24');
  assert.equal(digest.lead.sourceUrl, 'https://openai.com/example-model-2');
  assert.equal(digest.signals.length, 2);
  assert.equal(digest.lead.connections[0].id, olderLead.id);

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'zhigeng-test-'));
  try {
    await fs.cp(path.join(ROOT, 'data'), path.join(tmp, 'data'), { recursive: true });
    await fs.writeFile(path.join(tmp, 'data', 'digests', '2026-12-24.json'), JSON.stringify(digest, null, 2));
    const index = await buildIndex(tmp);
    assert.equal(index.latest, '2026-12-24');
    const summary = await validateData(tmp, { verbose: false });
    assert.equal(summary.dates, 9);
    assert.equal(summary.items, 28);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

await test('自动策展拒绝坏输出：少于三条 bullet 或重复候选', async () => {
  const data = await loadAll(ROOT);
  const candidates = [
    { title: 'A', url: 'https://example.com/a', sourceName: 'Example', sourceDate: '2026-12-23', sourceType: 'rss' },
    { title: 'B', url: 'https://example.com/b', sourceName: 'Example', sourceDate: '2026-12-23', sourceType: 'rss' },
  ];
  const base = {
    masthead: 'x', deck: 'y',
    lead: { candidateIndex: 1, title: 'A', bullets: ['one'], background: 'b', whyMatters: 'w', concept: { term: 't', definition: 'd', example: 'e' }, recall: { question: 'q', answer: 'a' } },
    signals: [{ candidateIndex: 2, title: 'B', oneLiner: 'x', detail: 'y', threads: ['models'] }],
  };
  assert.throws(() => digestFromModelOutput(base, { date: '2026-12-24', candidates, digestHistory: data.digests, threads: data.threads }), /bullets/);
  const dup = structuredClone(base);
  dup.lead.bullets = ['1', '2', '3'];
  dup.signals = [{ candidateIndex: 1, title: 'B', oneLiner: 'x', detail: 'y', threads: ['models'] }];
  assert.throws(() => digestFromModelOutput(dup, { date: '2026-12-24', candidates, digestHistory: data.digests, threads: data.threads }), /小信号/);
});

if (process.exitCode) {
  console.error(`\n${passed} passed, some failed.`);
} else {
  console.log(`\n${passed} tests passed.`);
}
