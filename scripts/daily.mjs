import { fetchCandidates, shanghaiDateKey } from './fetch-candidates.mjs';
import { curateCandidates } from './curate.mjs';

const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
};

async function main() {
  const date = arg('--date') || shanghaiDateKey();
  const force = process.argv.includes('--force');
  console.log(`[daily] ${date} · fetch candidates`);
  const fetched = await fetchCandidates({ date });
  console.log(`[daily] candidates: rss=${fetched.counts.rss} hf=${fetched.counts.hf} hn=${fetched.counts.hn} → ${fetched.candidates.length} merged`);
  if (fetched.candidates.length === 0) throw new Error('没有抓到候选，停止，不硬凑今日内容');
  if (!process.env.DEEPSEEK_API_KEY && !process.env.ZHIGENG_LLM_API_KEY) {
    console.error('[daily] 已抓到候选，但没有 DEEPSEEK_API_KEY；可稍后运行 node scripts/curate.mjs --date ' + date);
    process.exitCode = 2;
    return;
  }
  const result = await curateCandidates({ date, force });
  console.log(`[daily] ${date} published: ${result.digest.masthead} · lead="${result.digest.lead.title}" · signals=${result.digest.signals.length}`);
}

main().catch((error) => {
  console.error(`[daily] failed: ${error.message}`);
  process.exit(1);
});
