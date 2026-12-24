# 知更 · 每天一页 AI 与软件前沿

> 少一点信息流，多一点真正记住的知识。

知更是一份给软件开发者与 AI 学习者的**每日轻量知识卡**。每天不是推 20 条新闻，而是选出今天最值得知道的一件事，做成一张 30 秒能读完、3 分钟能读透的卡。

它不追热点本身，而是关心三件事：

1. **值得**：有原文、有事实、有判断；营销稿、传闻、榜单文不推。
2. **连得上**：每条主线挂到主题线上，自动告诉你“前情”和“上次聊过什么”。
3. **记得住**：读完标记「懂了 / 有点模糊 / 先收藏」，旧卡会按 1 / 3 / 7 / 14 / 30 / 60 天回来找你。没读的不会消失，进「补课」。

当前线上 **2026-12-16 → 2026-12-24**：9 天、29 条内容、5 条主题线、10 张前情地图，全部带公开来源链接（12-16…12-23 为种子内容，12-24 为每日管线第一次真实生成）。

**在线地址：<https://lx411.github.io/zhigeng/>** · 源码仓库：<https://github.com/LX411/zhigeng>（公开仓库，GitHub Pages）

每日更新已接通；每天部署成功后，会通过免费的 **ntfy** 给手机发一条「今日新一期」通知，点通知直接打开站点。2026-12-23 已在 realme GT7 Pro 上配置好。

![今日一页](docs/screenshots/today.png)

| 脉络 | 回忆 |
|---|---|
| ![脉络](docs/screenshots/threads.png) | ![回忆](docs/screenshots/recall.png) |

手机端（完整页面也可以安装成桌面 PWA）：

<img src="docs/screenshots/today-mobile.png" width="330" alt="手机端今日一页">

更多实际页面截图：[展开 3 分钟版](docs/screenshots/today-expanded.png) · [前情地图](docs/screenshots/primer.png) · [补课队列](docs/screenshots/later.png)

## 怎么用（40 秒）

1. 看「今天」的主线卡。只读标题和一句 hook 也行。
2. 想多看一点，点 **展开读 3 分钟**：有三句话摘要、前情 30 秒、为什么值得知道、原文链接，以及和过去某张卡的关系。
3. 读完后点 **懂了 / 有点模糊 / 先收藏**：
   - 三种状态都会生成一张复习卡；
   - 「懂了」第一次在 3 天后回来，「有点模糊 / 先收藏」明天回来；
   - 连续两天标记就会点亮顶部的连续天数。
4. 「脉络」：按主题线从新到旧翻，每条线把相隔几天的内容接起来。
5. 「回忆」：每天最多一张到期旧卡；答完想起来了就推远，忘了就明天再来。
6. 「补课」：收藏的卡和还没读的往期都留在这里。
7. 第一次来可以点右上「前情地图」：10 个基础词（Transformer、MoE、线性注意力、量化、ZDR 等），每张 30 秒。

所有阅读状态只存在你当前浏览器的 `localStorage`（键 `zhigeng.v1`），不上传任何地方。清理站点数据会重置学习进度。

## 本地运行

需要 Node 22+；没有第三方依赖，不需要 `npm install`。

```powershell
node scripts/serve.mjs
# http://127.0.0.1:4173/
```

也可以 `npm start`。必须通过 HTTP 打开（不要直接双击 `index.html`，ES modules 和 Service Worker 需要 http）。

- 用 Chrome / Edge 打开后地址栏会出现「安装」按钮，可把它装成独立窗口的 PWA；断网也能打开已缓存的页面和期刊数据（首次加载成功后，页面会让 Service Worker 预热全部已载入的日期）。
- 主题：暖纸日读 / 深色夜读；右上角 ◐ 切换。
- 「听 30 秒」用浏览器系统的 `speechSynthesis`，不调用任何外部服务（是否可用取决于系统语音）。
- 窄屏会自动换成底部导航；320–1440px 宽度布局已适配。

## 数据与内容来源

`data/digests/YYYY-MM-DD.json` 是每天的一期；`data/threads.json` 定义 5 条主题线：

| id | 主题线 | 说明 |
|---|---|---|
| `models` | 模型发布与架构 | 模型发布、架构、推理成本 |
| `trust` | 信任与数据 | 数据保留、隐私、AI 安全与监管 |
| `devtools` | 开发工具与语言 | 编译器、编辑器、桌面外壳、语言 |
| `security` | 软件安全 | 内核、认证、供应链漏洞 |
| `industry` | 产业与政策 | 访问权、开源政策、商业模式 |

**当前内置的 9 天内容**（全部有外链来源）：

| 日期 | 主线 |
|---|---|
| 12-16 | Google Gemini Decision 2：把「决策」单独做成模型 |
| 12-17 | Linux DirtyWrap（CVE-2026-145930）：4.20 以来内核本地提权 |
| 12-18 | Mistral 5 架构拆解：422B 只激活 24B，混合注意力 |
| 12-19 | Gemini Helium：面向高吞吐、低延迟、并行子代理的效率模型 |
| 12-20 | TypeScript 7.1 Content Mapper：tsc 开始检查 SQL / Vue / CSS |
| 12-21 | OpenAI Voyager：最强模型先给少数公司和研究者 |
| 12-22 | Claude Opus 5.6 / Sonnet 5.6：长任务与 API 兼容性变化 |
| 12-23 | Claude Opus 5.6 数据新规：自服务默认保留 30 天，ZDR 要申请 |
| 12-24 | DeepMind 为 AI 代理引入实时安全监督（自动生成） |

每期还带 1–3 条小信号（如 Keycloak CVE、Mistral Discovery、Kimi K3.2 Flash、OpenRouter Verified ZDR、Cloudflare Responsible AI 页面措辞变化、Google Gemini 后训练复盘）。

> 资料来自官方博客、论文/模型页、安全通告与 Hacker News 讨论等公开来源（每条都给出 `sourceUrl`、`sourceName`、`sourceDate`）。摘要是编辑性整理，具体事实与数字以原文为准；社区讨论类的小信号在正文中标明「社区讨论」。种子内容写于 2026-12-23，**不是实时行情**；12-24 起由每日管线生成，自动更新见下。

## 每日自动抓取 / 筛选 / 摘要管线

设计目标是：每天清晨产出一期新的 `data/digests/YYYY-MM-DD.json`，其余时间不乱跑。

```
config/sources.json       RSS 源 + HN + HF Daily Papers + 主题关键词
        │
        ▼
scripts/fetch-candidates.mjs   拉 RSS / HN Algolia / HF Papers → 归一化 → 去重 → 打分
        │  data/candidates/YYYY-MM-DD.json（工作文件，不入库）
        ▼
scripts/curate.mjs            DeepSeek（OpenAI 兼容）从候选里选 1 主线 + 1–3 信号，
        │                     写中文摘要/前情/概念/回想；来源字段由程序填回，模型不决定 URL
        ▼
scripts/daily.mjs             fetch → curate → build-index → validate-data（不通过就回滚）
```

**为什么不直接让模型“自由发挥”**：`curate.mjs` 只把候选的标题/摘要/链接/分数给模型；输出必须选 `candidateIndex`，`sourceName / sourceUrl / sourceDate` 由程序从候选回填。生成后会跑结构校验：日期连续、必须有 1–3 条信号、3 条以上 bullet、thread id 合法、connection 只能指向更早的 id 等；不通过就删掉新文件并回滚索引。

### 本地运行

```powershell
# 1) 抓取指定日期的候选（可先不花 API 费用看看选了啥）
node scripts/fetch-candidates.mjs --date 2026-12-24

# 2) 让模型筛选 + 写摘要，并通过校验
$env:DEEPSEEK_API_KEY = '你的 DeepSeek API Key'
node scripts/curate.mjs --date 2026-12-24

# 3) 或一键：抓取 + 策展 + 更新索引 + 校验
node scripts/daily.mjs --date 2026-12-24

# 已有同一天内容时，确需覆盖：
node scripts/curate.mjs --date 2026-12-24 --force
```

可选环境变量：

- `DEEPSEEK_API_KEY`（或 `ZHIGENG_LLM_API_KEY`）——**必须**，脚本不写死不存放 Key
- `ZHIGENG_LLM_BASE_URL`——默认 `https://api.deepseek.com/v1`（任何 OpenAI 兼容 `/chat/completions` 即可）
- `ZHIGENG_LLM_MODEL`——默认 `deepseek-flash`

> 没有 API Key 时，`fetch-candidates.mjs` 仍会写出候选文件，`daily.mjs` 退出码为 2 并提示稍后运行 `curate`。不会用规则去“硬写”摘要，也不会编造。

### 每天自动跑

已启用 GitHub 部署（2026-12-23）：

- 公开站点：<https://lx411.github.io/zhigeng/>
- 公开仓库：<https://github.com/LX411/zhigeng>
- Actions Secret `DEEPSEEK_API_KEY` 已填入（来自之前授权的 Key，值不会回显，也不在仓库里）
- Actions Secret `NTFY_TOPIC` 已填入（随机主题，用来给手机发免费通知；值不在仓库里）
- Pages Source：GitHub Actions，HTTPS
- `.github/workflows/daily.yml` 主任务每天 **UTC 23:30（北京时间 07:30）**；另有 **UTC 01:17（北京时间 09:17）备用 cron**。如果当天内容已存在，就跳过生成和通知（不会重复调用 DeepSeek、不会重复推送），但仍会确认部署

**2026-12-24 的第一次运行**：07:30 的主 cron 当天没有触发执行（GitHub Actions 列表里没有该次运行记录），10:38 手动触发 `Daily issue` 后成功抓取 31 条候选、调用 DeepSeek 生成 12-24 一期并提交；但当时的 Pages 部署又遇到“刚上传的 artifact 还查不到”的竞态失败。随后：

1. 给每日 workflow 增加 09:17 备用 cron 和“当天已有 digest 就跳过生成”的幂等 guard；
2. 在 Pages 上传与 `deploy-pages` 之间加 20 秒等待，失败后等待 25 秒再重试一次；
3. 重跑 Pages 部署（#9），12-24 已上线；
4. 用 `deploy_only=true` 手动触发每日 workflow（run #2）验证新的部署步骤与通知步骤全部成功；再默认触发一次（run #3）验证已有当天内容时正确跳过生成和通知。

每日任务流程：抓取 → DeepSeek 策展 → 校验 → commit `data/digests` 与 `data/index.json` → 上传并部署 Pages。**每日 workflow 自己部署 Pages**，因为用 `GITHUB_TOKEN` 做的 push 不会触发另一个 push workflow。

- `.github/workflows/pages.yml`：仍是普通 push 到 main（例如改前端、改文案）时的 Pages 发布工作流
- `.github/workflows/pipeline-smoke.yml`：手动触发；在临时副本里真实 fetch + DeepSeek + 校验，**不提交、不部署**。可通过 `node scripts/smoke.mjs` 在本地做同样的事
- `.github/workflows/push-test.yml`：手动触发只发一条测试通知，用来检查 `NTFY_TOPIC`（本机与 GitHub Actions 已实测通过）

如果要重建或换账号：在仓库 **Settings → Secrets and variables → Actions** 加 `DEEPSEEK_API_KEY` 与 `NTFY_TOPIC`，**Settings → Pages → Source** 选 GitHub Actions 即可。

> **安全提示**：`DEEPSEEK_API_KEY` 只放在 GitHub Actions Secret（或本地环境变量）里；仓库和前端都不包含它。后续如需换 Key，在 GitHub Settings → Secrets 更新同名 secret 即可。

### 手机推送（ntfy · 免费）

- **通道**：开源、免费、不用注册账号的 ntfy。部署成功后 `scripts/notify.mjs` 发送一条通知（标题「知更 · 今日新一期」，正文是当天主题 + 主线标题，`Click` 指向站点）。通知失败不会阻塞站点更新。
- **服务器**：当前默认用社区服务器 `https://ntfy.mzte.de`。没有用官方 `ntfy.sh`：GitHub Actions 的共享出口 IP 被 `ntfy.sh` 限流（实测 HTTP 429），而 `ntfy.mzte.de` 在 GitHub Actions 与手机上都能收发。
- **手机端**：realme GT7 Pro 已安装 F-Droid 版 **ntfy 1.25.2**（包名 `io.heckel.ntfy`），订阅 GitHub secret `NTFY_TOPIC` 对应的随机主题（28 位，不在仓库明文里）；已允许通知、加入电池优化白名单，并启用了 WebSocket 选项。
- **触发频率**：每天一次，在 07:30 主任务（或 09:17 备用任务）的每日部署成功之后；只对当天新生成的内容发送，失败或已有当天内容时不会重复发假消息。
- **验证**：本地与 GitHub Actions 的 `Push notification smoke` 都发送成功；ntfy 在**前台、后台**时 realme 通知栏都实际收到了标题和正文（本地测试 3 条）。
- **安全**：`NTFY_TOPIC` 等同于收件箱密码——任何知道它的人都能发通知；泄露后应换一个新的随机主题，更新这个 Secret 并在手机 ntfy 里重新订阅。通知只包含公开的标题和链接，不含 Key。
- **限制**：这是 ntfy App 的通知，不是 PWA Web Push 或系统原生推送；如果 realme 把 ntfy 进程彻底杀掉、电池策略限制、社区服务器故障或被限流，通知可能收不到；此时站点仍会照常更新。可改 `NTFY_SERVER` 换其他 ntfy 服务器。
- **realme 桌面**：自带浏览器不支持 PWA 安装，所以桌面上那个「知更 · 每日A…」是浏览器书签微件（已添加并实测能打开站点）；通知由单独的 ntfy App 接收。

## 为什么不是又一个 RSS 阅读器？

- **有限**：一天 1 条主线 + 1–3 条小信号，没有无限滚动
- **有前情**：不知道之前发生什么，也能靠「前情 30 秒」入场；旧内容通过 `connections` 和主题线接上
- **有记忆**：不是看完就结束，复习卡按间隔回来；忘了会缩短间隔
- **不内疚**：没读的进「补课」，不显示红色未读炸弹
- **有样子**：纸页杂志感的主线大字、早晨橙 / 夜读深绿两套主题、飞鸟徽标和带点玩心的动效

## 已知边界 / 下一步

- 在线站点已有 **9 天**内容（截至 12-24）；每日自动更新已启用，但 **GitHub Actions 的 cron 不保证准点甚至可能漏跑**——12-24 07:30 首次主 cron 就没有触发，已手动补出 12-24 一期。后又用临时的一次性 cron 和每 5 分钟 cron 测试到 11:10，仍未出现任何 `event=schedule` 的运行记录（诊断 cron 已移除，工作流做过一次禁用/启用刷新）；这说明 GitHub 对这个新仓库的定时调度尚未生效，并非内容生成或代码错误。现在保留 07:30 主 cron 与 09:17 备用 cron；若某天仍未更新，可在仓库 **Actions → Daily issue → Run workflow** 手动补跑；如果内容已生成但网页还是旧的，勾选 `deploy_only=true` 即可只重新部署并发通知
- 没有账号系统 / 跨设备同步：阅读状态在各浏览器本地；换设备需要重新标记
- 自动管线靠 RSS / HN / HF 的公开接口，某些源可能变更或限流；失败是非致命的，但可能让当天候选偏少
- 手机推送依赖免费社区服务器 `ntfy.mzte.de` 和第三方开源 ntfy App；社区服务可能变化、限流或暂时不可用（站点更新不受影响）
- 线程之间的关系：内置内容有手工写的具体 `connections`；自动生成时模型只能在给定的历史 id 里选择关系，可能较保守，不会硬连
- 内容筛选是 AI 编辑 + 固定规则，不是事实核查机构；每条都保留原文链接，重要决策请回原文
- 未实现：PWA Web Push / 系统原生 App 推送（当前是 ntfy App 通知）、多语言、语音朗读之外的音频、全文搜索、周报生成

## 目录结构

```text
zhigeng/
├─ index.html / app.js / core.js / styles.css   # 无框架 PWA 前端（ES modules + CSS）
├─ manifest.webmanifest / sw.js                 # 可安装 + 离线壳
├─ assets/icon-192.png / icon-512.png           # 飞鸟圆标
├─ data/
│  ├─ index.json / threads.json / primer.json
│  ├─ digests/2026-12-16.json … 12-24.json      # 9 期内容（8 期种子 + 12-24 自动）
│  └─ candidates/                               # 抓取工作文件（.gitignore）
├─ config/sources.json                          # 源、主题词、可信域
├─ scripts/
│  ├─ serve.mjs                                 # 零依赖本地 HTTP 服务
│  ├─ build-index.mjs / validate-data.mjs
│  ├─ fetch-candidates.mjs / curate.mjs / daily.mjs
│  ├─ notify.mjs                                # 部署成功后发一条 ntfy 通知
│  ├─ smoke.mjs                                  # 临时副本里跑真实 fetch + LLM 冒烟
│  ├─ lib/feeds.mjs                             # RSS/Atom、HN、HF 解析（零依赖）
│  ├─ test.mjs                                  # 9 个离线测试
│  └─ make_icons.py
├─ docs/screenshots/
└─ .github/workflows/daily.yml / pages.yml / pipeline-smoke.yml / push-test.yml
```

## 测试与已验证

```powershell
node scripts/test.mjs        # 9 tests：日期、状态机、间隔复习、RSS/Atom 解析、策展输出校验
node scripts/validate-data.mjs
```

实测（2026-12-23 至 12-24）：

- 9 / 9 离线测试通过
- 数据校验：9 天、29 条内容、5 条主题线、10 张前情地图全部通过
- 真实 headless Edge 交互检查通过：展开主线、标记「懂了」→ 生成 3 天后复习、到期卡片 → 看答案 → 「想起来了」→ 推到 7 天后、打开主线弹层、收藏信号、补课列表、前情地图翻开 1/10、主题切换
- 390px 手机视口与 1440px 桌面视口均无横向溢出；日期条和艺术区里的「超出」元素被限制在自身容器/横向滚动条内
- Service Worker 离线检查通过（当时 8 期）：在浏览器 `Network offline` 下整页重载，仍显示当天主线、3 条信号和 8 个日期，并能切到「脉络」时间线
- `today.png` / `threads.png` / `recall.png` / `later.png` / `today-mobile.png` 均由实际页面渲染生成
- **真实管线冒烟通过（2026-12-23）**：`scripts/smoke.mjs` 在临时副本中实际抓取到 89 条候选（RSS 26 / HF Papers 40 / HN 24；1 个 RSS 源失败，非致命），调用 DeepSeek `deepseek-flash` 共 5346 tokens，生成内容并通过全部校验；临时副本已丢弃，未改动线上数据
- **GitHub Actions 真实冒烟通过**：`Pipeline smoke (no publish)` 手动运行 #1 成功（fetch → curate → validate），证明仓库里的 Secret、Node 24 运行环境和策展代码可用
- **通知通道实测**：`ntfy.sh` 在 GitHub Actions 上被 429 限流后，改用 `ntfy.mzte.de`；`Push notification smoke` #2 成功，GitHub Actions 发送的通知在手机后台被 realme 通知栏正常接收（也通过了本地发送测试）
- **GitHub Pages 在线验证（2026-12-24）**：<https://lx411.github.io/zhigeng/>、`data/index.json` 与 `data/digests/2026-12-24.json` 均返回 HTTP 200；线上索引 latest=**2026-12-24**、9 天，自动生成的主线为「DeepMind 为 AI 代理引入实时安全监督」，3 条小信号
- **每日 workflow 实跑（2026-12-24）**：手动触发 #1 抓取到 31 条候选（RSS 16 / HF Papers 3 / HN 12），DeepSeek 生成并提交 12-24 一期；Pages 首次部署失败后由新加的等待/重试修复并上线；deploy-only #2 成功部署并发送通知；默认 #3 正确跳过已有内容的重复生成与重复推送

> GitHub Actions 的 cron 是尽力触发，不保证准点也不保证一定执行；12-24 的 07:30 就没有触发。现在已有 09:17 备用 cron，仍建议若某天上午没有更新，就在 Actions 页面手动 `Run workflow` 补跑（幂等，不会重复生成）。若 runner 上的外部源临时不可用，当日会失败而不提交半成品。

## 创作说明

知更最初的出发点是：**不要因为一天没看就丢掉，也不要为了“学习”再造一个让人焦虑的 feed。** 它把每天的输入压到一张卡，把连接写进主题线，把记住交给间隔重复，把没看的部分留在补课里。

如果把每天一页当作报纸，知更想做的不是头版头条，而是那张你愿意贴在冰箱上的便利贴。
