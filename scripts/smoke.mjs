import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchCandidates, shanghaiDateKey } from './fetch-candidates.mjs';
import { curateCandidates } from './curate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
};

// Live fetch + real LLM call, but in a throw-away copy: never touches the repo,
// never edits the checked-in digest, never deploys.
const date = arg('--date') || shanghaiDateKey();
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'zhigeng-smoke-'));
try {
  await fs.cp(path.join(ROOT, 'data'), path.join(temp, 'data'), { recursive: true });
  await fs.cp(path.join(ROOT, 'config'), path.join(temp, 'config'), { recursive: true });
  console.log(`[smoke] date=${date} · live fetch in temporary copy`);
  const fetched = await fetchCandidates({ date, root: temp });
  console.log(`[smoke] candidates: rss=${fetched.counts.rss} hf=${fetched.counts.hf} hn=${fetched.counts.hn} → merged=${fetched.candidates.length}; warnings=${fetched.warnings.length}`);
  if (fetched.candidates.length === 0) throw new Error('no candidates fetched');
  const result = await curateCandidates({ date, root: temp, force: true });
  const digest = result.digest;
  console.log(`[smoke] PASS masthead="${digest.masthead}" lead="${digest.lead.title}" signals=${digest.signals.length} tokens=${result.usage?.total_tokens ?? '?'}`);
  console.log(`[smoke] validators passed; temp copy discarded (nothing published)`);
} catch (error) {
  console.error(`[smoke] FAIL: ${error.message}`);
  process.exitCode = 1;
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
