# 知更 Cloudflare Cron

这个 Worker 只做一件事：在 Cloudflare 的定时器触发时，调用
`LX411/zhigeng` 的 `daily.yml` 工作流（`workflow_dispatch`）。

- 每天 UTC 23:30（北京 07:30）主触发
- 每天 UTC 01:17（北京 09:17）备用触发
- 不需要个人电脑或手机开机
- GitHub token 保存在 Cloudflare Worker Secret `GITHUB_DISPATCH_TOKEN`
- Cloudflare 侧无需付费；使用 Workers Free 的 Cron Triggers

部署（在已用 `wrangler login` 登录的电脑上）：

```powershell
cd cloudflare/zhigeng-cron
wrangler deploy
wrangler secret put GITHUB_DISPATCH_TOKEN
```

GitHub token 应为只对 `LX411/zhigeng` 有 **Actions: Read and write** 权限的 fine-grained PAT。

可在 Cloudflare 控制台的 Worker 日志中看 `[zhigeng-cron] dispatched daily workflow`，再到
GitHub Actions 查看由 `workflow_dispatch` 触发的 `Daily issue`。
