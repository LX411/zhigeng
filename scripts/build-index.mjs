import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

export async function buildIndex(root = ROOT, { write = true } = {}) {
  const digestDir = path.join(root, 'data', 'digests');
  const names = (await fs.readdir(digestDir)).filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort();
  const dates = names.map((name) => name.slice(0, 10));
  if (dates.length === 0) throw new Error('data/digests has no digest files');
  const issues = [];
  for (const date of dates) {
    const digest = await readJson(path.join(digestDir, `${date}.json`));
    if (digest.date !== date) throw new Error(`digest ${date}.json has a mismatched date field: ${digest.date}`);
    issues.push({
      date,
      issue: issues.length + 1,
      masthead: digest.masthead,
      deck: digest.deck,
      leadId: digest.lead.id,
      leadTitle: digest.lead.title,
      leadHook: digest.lead.hook,
      leadKicker: digest.lead.kicker,
      threads: digest.lead.threads || [],
      sourceDate: digest.lead.sourceDate,
    });
  }
  const index = {
    generatedAt: new Date().toISOString(),
    latest: dates[dates.length - 1],
    dates,
    issues,
  };
  if (write) {
    await fs.writeFile(path.join(root, 'data', 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  }
  return index;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const index = await buildIndex();
  console.log(`[index] ${index.issues.length} issues · latest ${index.latest}`);
}
