// Cloudflare Worker Cron -> GitHub Actions workflow_dispatch.
// The Worker runs in Cloudflare's cloud, so neither the user's computer nor
// phone has to stay on. Secrets live in Cloudflare (encrypted Worker secret).

const DISPATCH_URL =
  'https://api.github.com/repos/LX411/zhigeng/actions/workflows/daily.yml/dispatches';

async function dispatchDailyWorkflow(env, source) {
  if (!env.GITHUB_DISPATCH_TOKEN) {
    throw new Error('GITHUB_DISPATCH_TOKEN Worker secret is not set');
  }

  const response = await fetch(DISPATCH_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'zhigeng-cloudflare-cron',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({ ref: 'main' }),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`GitHub workflow_dispatch failed: HTTP ${response.status} ${detail}`);
  }
  console.log(`[zhigeng-cron] dispatched daily workflow · source=${source} · HTTP ${response.status}`);
}

export default {
  async scheduled(controller, env, ctx) {
    await dispatchDailyWorkflow(env, `scheduled ${new Date(controller.scheduledTime).toISOString()}`);
  },

  async fetch() {
    return new Response('zhigeng-cron: Cloudflare Worker cron only', { status: 200 });
  },
};
