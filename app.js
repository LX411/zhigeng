import {
  addDays,
  dueRecallEntries,
  localDateKey,
  markLead,
  markPrimerRead,
  normalizeUserState,
  relativeDayLabel,
  reviewRecall,
  SRS_INTERVALS,
  toggleBookmark,
  weekdayLabel,
} from './core.js';

const $ = (selector, root = document) => root.querySelector(selector);
const STORAGE_KEY = 'zhigeng.v1';

const app = {
  index: null,
  datesAsc: [],
  datesDesc: [],
  latest: null,
  digests: new Map(),
  threads: [],
  threadsById: new Map(),
  primer: [],
  itemIndex: new Map(),
};

let user = loadUser();
const ui = {
  route: { view: 'today', date: null },
  openLeads: new Set(),
  recallRevealedFor: null,
  warmupRevealedFor: null,
  lastRouteKey: null,
  dialogItemId: null,
  toastTimer: 0,
};

function loadUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalizeUserState(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeUserState(null);
  }
}

function saveUser() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Private mode or storage full: keep the in-memory state for this session.
  }
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function pad(value, width = 2) {
  return String(value).padStart(width, '0');
}

function monthDay(dateKey) {
  return dateKey.slice(5).replace('-', '.');
}

function dateHeading(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return `${year} 年 ${month} 月 ${day} 日 · ${weekdayLabel(dateKey)}`;
}

function shortWeekday(dateKey) {
  return weekdayLabel(dateKey).replace('星期', '周');
}

function todayKey() {
  return localDateKey();
}

function threadOf(id) {
  return app.threadsById.get(id) || app.threads[0] || { id, name: '', glyph: '✦', accent: '#e8623a', blurb: '' };
}

function digestFor(dateKey) {
  return app.digests.get(dateKey) || null;
}

function issueNumber(dateKey) {
  return app.datesAsc.indexOf(dateKey) + 1;
}

function itemMeta(id) {
  return app.itemIndex.get(id) || null;
}

function itemThreads(item) {
  return (item.threads || []).map(threadOf);
}

function showToast(message) {
  const node = $('#toast');
  if (!node) return;
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => node.classList.remove('show'), 3000);
}

function announce(message) {
  const node = $('#live');
  if (node) node.textContent = message;
}

function applyTheme() {
  let theme = user.theme;
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = theme;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#171b1a' : '#e8623a');
  const button = $('#theme-toggle');
  if (button) {
    button.title = theme === 'dark' ? '切到日读模式' : '切到夜读模式';
    button.setAttribute('aria-label', button.title);
  }
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  user.theme = current === 'dark' ? 'light' : 'dark';
  saveUser();
  applyTheme();
  showToast(user.theme === 'dark' ? '夜读模式。灯亮了，慢一点。' : '日读模式。纸页摊开了。');
}

function markLabel(status) {
  return { got: '懂了', fuzzy: '有点模糊', saved: '先收藏' }[status] || '';
}

function markButtons(itemId, digestDate, currentStatus) {
  return `<div class="mark-group" role="group" aria-label="这张卡读完了吗？">
    <span class="mark-label">读完了？</span>
    ${[['got', '懂了'], ['fuzzy', '有点模糊'], ['saved', '先收藏']]
      .map(([value, label]) => `<button type="button" class="mark-button${currentStatus === value ? ' is-on' : ''}" data-mark-lead="${esc(itemId)}" data-digest-date="${esc(digestDate)}" data-status="${value}" aria-pressed="${currentStatus === value}">${label}</button>`)
      .join('')}
  </div>`;
}

function bookmarkButton(itemId) {
  const saved = !!user.bookmarks[itemId];
  return `<button class="bookmark-button${saved ? ' is-on' : ''}" type="button" data-bookmark="${esc(itemId)}" aria-pressed="${saved}" aria-label="${saved ? '取消收藏' : '收藏到补课'}">
    <span class="bookmark-glyph" aria-hidden="true">${saved ? '✦' : '✧'}</span><span class="bookmark-text">${saved ? '已收藏' : '收藏'}</span>
  </button>`;
}

function relativeDatePill(dateKey) {
  const relative = relativeDayLabel(dateKey, app.latest);
  if (relative) return relative;
  return shortWeekday(dateKey);
}

function dateStripHtml(activeDate) {
  return `<nav class="date-strip" aria-label="往期期刊">
    ${app.datesDesc.map((dateKey) => `<a class="date-pill${dateKey === activeDate ? ' is-active' : ''}" href="#today/${dateKey}" ${dateKey === activeDate ? 'aria-current="page"' : ''}>
      <b>${esc(relativeDatePill(dateKey))}</b><span>${monthDay(dateKey)}</span>
    </a>`).join('')}
  </nav>`;
}

function connectionChips(connections) {
  if (!Array.isArray(connections) || connections.length === 0) return '';
  const chips = connections.map((connection) => {
    const meta = itemMeta(connection.id);
    if (!meta) return '';
    return `<button type="button" class="connection-chip" data-open-item="${esc(connection.id)}">
      <span class="connection-date">${monthDay(meta.digest.date)}</span>
      <span class="connection-note">${esc(connection.note)}</span>
    </button>`;
  }).filter(Boolean).join('');
  if (!chips) return '';
  return `<section class="thread-bridge" aria-label="这条和过去的关系">
    <span class="bridge-mark">↳ 接上</span>
    ${chips}
  </section>`;
}

function heroArtHtml(thread, dateKey) {
  return `<div class="hero-art" aria-hidden="true">
    <span class="art-orbit orbit-one"></span>
    <span class="art-orbit orbit-two"></span>
    <span class="art-glint">✦</span>
    <span class="art-glyph">${thread.glyph}</span>
    <span class="art-day">${dateKey.slice(8)}</span>
    <span class="art-caption">NO. ${pad(issueNumber(dateKey), 3)}</span>
  </div>`;
}

function leadExtraHtml(lead, digest) {
  const bullets = (lead.bullets || []).map((bullet, index) => `<li>
    <span class="snapshot-number">${pad(index + 1)}</span>
    <p>${esc(bullet)}</p>
  </li>`).join('');
  return `<div class="lead-extra">
    <div class="extra-heading"><span class="eyebrow">THE 3-MINUTE VERSION</span><span class="extra-rule"></span></div>
    <div class="extra-grid">
      <section class="snapshot">
        <h3 class="mini-title">三句话抓住它</h3>
        <ol class="snapshot-list">${bullets}</ol>
      </section>
      <div class="extra-side">
        <section class="context-box">
          <p class="mini-label">前情 30 秒</p>
          <p>${esc(lead.background)}</p>
        </section>
        <section class="why-box">
          <p class="mini-label">为什么值得知道</p>
          <p>${esc(lead.whyMatters)}</p>
        </section>
      </div>
    </div>
    ${lead.evidence ? `<p class="evidence"><span class="evidence-mark" aria-hidden="true">⌑</span>${esc(lead.evidence)}</p>` : ''}
    <div class="extra-footer">
      <a class="primary-link" href="${esc(lead.sourceUrl)}" target="_blank" rel="noopener noreferrer">读原文 · 验证来源 <span aria-hidden="true">↗</span></a>
      <span>摘要对事实负责，但以原文为准。</span>
    </div>
  </div>`;
}

function studyCardsHtml(lead) {
  const concept = lead.concept || {};
  const recall = lead.recall || {};
  return `<section class="study-grid" aria-label="概念与回想">
    <article class="concept-card">
      <p class="eyebrow">ONE WORD · 今日小概念</p>
      <h2>${esc(concept.term)}</h2>
      <p class="concept-definition">${esc(concept.definition)}</p>
      <p class="concept-example"><span>比如</span>${esc(concept.example)}</p>
    </article>
    <article class="recall-teaser">
      <p class="eyebrow">QUICK RECALL · 回想一下</p>
      <h2>${esc(recall.question)}</h2>
      <details class="answer-reveal">
        <summary>先自己想，再翻开答案 <span aria-hidden="true">↘</span></summary>
        <div class="answer-body">
          <p>${esc(recall.answer)}</p>
          <small>${esc(recall.hint || '')}</small>
        </div>
      </details>
      <p class="recall-note">标记读完后，它会在 1 / 3 / 7 天后的“回忆”里再来找你。</p>
    </article>
  </section>`;
}

function signalCardHtml(signal, digest, index) {
  const thread = threadOf((signal.threads || [])[0]);
  return `<article class="signal-card" style="--signal-color:${thread.accent}">
    <div class="signal-top">
      <span class="signal-num">${pad(index + 1)}</span>
      <div class="signal-tools">
        <span class="signal-thread">${thread.glyph} ${esc(thread.name)}</span>
        ${bookmarkButton(signal.id)}
      </div>
    </div>
    <h3 class="signal-title">${esc(signal.title)}</h3>
    <p class="signal-oneliner">${esc(signal.oneLiner)}</p>
    <details class="signal-more">
      <summary>为什么记这一条 <span aria-hidden="true">＋</span></summary>
      <p>${esc(signal.detail)}</p>
    </details>
    <div class="signal-meta">
      <a class="source-inline" href="${esc(signal.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(signal.sourceName)} <span aria-hidden="true">↗</span></a>
      <button class="text-button" type="button" data-open-item="${esc(signal.id)}">单独看</button>
    </div>
  </article>`;
}

function renderToday(dateKey) {
  const digest = digestFor(dateKey) || digestFor(app.latest);
  if (!digest) return errorState('还没有内容');
  const lead = digest.lead;
  const thread = threadOf((lead.threads || [])[0]);
  const current = user.marks[lead.id];
  const expanded = ui.openLeads.has(lead.id);
  const isPast = dateKey !== app.latest;
  const number = issueNumber(dateKey);

  return `<div class="view today-view" style="--topic:${thread.accent}">
    ${dateStripHtml(dateKey)}
    ${isPast ? `<div class="past-banner"><span>你正在看往期 · 第 ${pad(number, 3)} 页</span><a href="#today/${app.latest}">回到今天 <span aria-hidden="true">→</span></a></div>` : ''}
    ${Object.keys(user.primerRead).length === 0 && !isPast ? `<button class="primer-banner" type="button" data-open-primer><span class="primer-banner-glyph" aria-hidden="true">✺</span><span><b>第一次来？</b> 先补 10 个词的前情地图，再看新闻会顺很多。</span><span class="primer-banner-arrow" aria-hidden="true">→</span></button>` : ''}
    <header class="today-head">
      <div class="today-head-copy">
        <p class="eyebrow">${esc(dateHeading(dateKey))} <span class="eyebrow-dot">·</span> 第 ${pad(number, 3)} 页</p>
        <h1 class="masthead">${esc(digest.masthead)}</h1>
        <p class="deck">${esc(digest.deck)}</p>
      </div>
      <div class="issue-stamp" aria-hidden="true"><span>NO.</span><strong>${pad(number, 3)}</strong><small>${monthDay(dateKey)}</small></div>
    </header>

    <article class="lead-card${expanded ? ' is-expanded' : ''}" id="item-${esc(lead.id)}">
      <div class="lead-main">
        <div class="lead-copy">
          <div class="lead-topline">
            <span class="topic-tag"><span class="topic-glyph" aria-hidden="true">${thread.glyph}</span>${esc(lead.kicker)}</span>
            ${current ? `<span class="mark-badge status-${current.status}">${markLabel(current.status)}</span>` : '<span class="mark-badge status-unread">今日主线 · 未读</span>'}
          </div>
          <h2 class="lead-title" id="lead-title">${esc(lead.title)}</h2>
          <blockquote class="lead-hook">${esc(lead.hook)}</blockquote>
          <div class="lead-meta">
            <a class="source-chip" href="${esc(lead.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(lead.sourceName)} <span aria-hidden="true">↗</span></a>
            <span>${monthDay(lead.sourceDate)}</span>
            <span>约 ${lead.readMinutes} 分钟</span>
          </div>
        </div>
        ${heroArtHtml(thread, dateKey)}
      </div>
      <div class="lead-actions">
        <button type="button" class="read-toggle" data-toggle-lead="${esc(lead.id)}" aria-expanded="${expanded}">${expanded ? '收起全文' : `展开读 ${lead.readMinutes} 分钟`} <span class="toggle-arrow" aria-hidden="true">${expanded ? '↑' : '↓'}</span></button>
        <button type="button" class="listen-button" data-listen-lead="${esc(lead.id)}"><span aria-hidden="true">◉</span> 听 30 秒</button>
        ${markButtons(lead.id, digest.date, current && current.status)}
      </div>
      ${expanded ? leadExtraHtml(lead, digest) : ''}
    </article>

    ${connectionChips(lead.connections)}

    <section class="signals-section">
      <div class="section-heading">
        <h2>小而重要的信号</h2>
        <span class="section-count">${digest.signals.length} 条 · 不必都点开</span>
      </div>
      <div class="signal-grid">
        ${digest.signals.map((signal, index) => signalCardHtml(signal, digest, index)).join('')}
      </div>
    </section>

    ${studyCardsHtml(lead)}

    <div class="today-end">
      <span class="end-bird" aria-hidden="true">✦</span>
      <div>
        <h2>今天的这一页，就到这里。</h2>
        <p>没看完的不会消失；过几天，它们会在「回忆」里再来找你。</p>
      </div>
      <a class="text-link" href="#later">去补课 <span aria-hidden="true">→</span></a>
    </div>
    <footer class="page-footer">
      <span>知更 · 每天一页 AI 与软件前沿</span>
      <span>内容以原文为准 · 静默日不硬凑</span>
    </footer>
  </div>`;
}

function threadItems(threadId) {
  const items = [];
  for (const meta of app.itemIndex.values()) {
    if ((meta.item.threads || []).includes(threadId)) items.push(meta);
  }
  return items.sort((a, b) => {
    const dateDiff = b.digest.date.localeCompare(a.digest.date);
    if (dateDiff !== 0) return dateDiff;
    if (a.kind !== b.kind) return a.kind === 'lead' ? -1 : 1;
    return 0;
  });
}

function threadConnectionsInline(meta) {
  const connections = meta.item.connections || [];
  const relevant = connections.filter((connection) => {
    const other = itemMeta(connection.id);
    return other && (other.item.threads || []).some((id) => (meta.item.threads || []).includes(id));
  });
  if (relevant.length === 0) return '';
  return `<span class="timeline-relation">↳ ${esc(relevant[0].note)}</span>`;
}

function renderThread(threadId) {
  const thread = app.threadsById.get(threadId) || app.threads[0];
  if (!thread) return errorState('还没有主题线');
  const items = threadItems(thread.id);
  const newest = items[0]?.digest.date || app.latest;
  const oldest = items[items.length - 1]?.digest.date || app.latest;
  const picker = app.threads.map((item) => `<a class="thread-chip${item.id === thread.id ? ' is-active' : ''}" href="#thread/${item.id}" style="--chip-color:${item.accent}" ${item.id === thread.id ? 'aria-current="page"' : ''}>
      <span class="thread-chip-glyph" aria-hidden="true">${item.glyph}</span><span>${esc(item.name)}</span><span class="thread-chip-count">${threadItems(item.id).length}</span>
    </a>`).join('');

  return `<div class="view thread-view" style="--topic:${thread.accent}">
    <header class="page-heading">
      <p class="eyebrow">THREADS · 脉络</p>
      <h1>别追热点，顺着线看。</h1>
      <p class="lede">每条线是一串相隔几天、其实在讲同一件事的卡；新东西会自动接上前面。</p>
    </header>
    <div class="thread-picker" role="tablist" aria-label="主题线">${picker}</div>
    <header class="thread-head">
      <div class="thread-sigil" aria-hidden="true">${thread.glyph}</div>
      <div>
        <p class="eyebrow">正在发生的线 · ${items.length} 条记录</p>
        <h2>${esc(thread.name)}</h2>
        <p class="thread-blurb">${esc(thread.blurb)}</p>
        <p class="thread-meta">${monthDay(oldest)} → ${monthDay(newest)} · 最新在上，往前翻这条线</p>
      </div>
    </header>
    <ol class="thread-timeline">
      ${items.map((meta) => `<li class="timeline-item ${meta.kind}">
        <div class="timeline-date"><b>${monthDay(meta.digest.date)}</b><span>${shortWeekday(meta.digest.date)}</span></div>
        <div class="timeline-spine" aria-hidden="true"><span class="timeline-dot"></span></div>
        <button class="timeline-card" type="button" data-open-item="${esc(meta.item.id)}">
          <span class="timeline-kind">${meta.kind === 'lead' ? '主线' : '小信号'} · ${esc(meta.item.sourceName)}</span>
          <h3>${esc(meta.item.title)}</h3>
          <p>${esc(meta.kind === 'lead' ? meta.item.hook : meta.item.oneLiner)}</p>
          ${threadConnectionsInline(meta)}
        </button>
      </li>`).join('')}
    </ol>
    <footer class="page-footer">
      <span>同一件事，隔几天再看：它变了什么？</span>
      <a class="text-link" href="#today/${app.latest}">回到今天 <span aria-hidden="true">→</span></a>
    </footer>
  </div>`;
}

function scheduleRowHtml(dateKey, entry) {
  const digest = digestFor(dateKey);
  if (!digest) return '';
  const due = entry.due <= todayKey();
  const label = due ? '今天到期' : (entry.due === addDays(todayKey(), 1) ? '明天' : monthDay(entry.due));
  return `<${due ? 'button' : 'div'} class="schedule-row${due ? ' is-due' : ''}"${due ? ` type="button" data-reveal-recall="${dateKey}"` : ''}>
    <span class="schedule-date">${label}</span>
    <span class="schedule-copy"><b>${esc(digest.lead.recall.question)}</b><small>${monthDay(dateKey)} 的主线 · 第 ${entry.box + 1} 格</small></span>
    <span class="schedule-arrow" aria-hidden="true">${due ? '→' : '·'}</span>
  </${due ? 'button' : 'div'}>`;
}

function warmupCardHtml(digest) {
  if (!digest) return '';
  const thread = threadOf((digest.lead.threads || [])[0]);
  const revealed = ui.warmupRevealedFor === digest.date;
  const recall = digest.lead.recall;
  return `<article class="recall-card warmup-card" style="--topic:${thread.accent}">
    <div class="recall-topline"><span class="eyebrow">WARM-UP · 热身题</span><span class="recall-from">${monthDay(digest.date)} · 不计入复习计划</span></div>
    <p class="recall-origin">${esc(digest.lead.title)}</p>
    <h2>${esc(recall.question)}</h2>
    ${revealed ? `<div class="recall-answer">
      <p>${esc(recall.answer)}</p><small>${esc(recall.hint || '')}</small>
    </div>` : `<button class="read-more" type="button" data-reveal-warmup="${digest.date}">想好了，看答案 <span aria-hidden="true">↓</span></button>`}
    <p class="warmup-note">读完今天的卡并点「懂了 / 有点模糊 / 先收藏」，就会自动排进复习。</p>
  </article>`;
}

function renderRecall() {
  const today = todayKey();
  const due = dueRecallEntries(user, today);
  const all = Object.entries(user.recall)
    .map(([dateKey, entry]) => ({ dateKey, entry, digest: digestFor(dateKey) }))
    .filter((row) => row.digest)
    .sort((a, b) => a.entry.due.localeCompare(b.entry.due) || a.dateKey.localeCompare(b.dateKey));

  let main;
  if (due.length > 0) {
    const [dateKey] = due[0];
    const digest = digestFor(dateKey);
    const lead = digest.lead;
    const thread = threadOf((lead.threads || [])[0]);
    const entry = user.recall[dateKey];
    const revealed = ui.recallRevealedFor === dateKey;
    main = `<article class="recall-card is-live" style="--topic:${thread.accent}">
      <div class="recall-topline"><span class="eyebrow">RECALL · 旧卡回来找你</span><span class="recall-from">${monthDay(dateKey)} · 第 ${entry.box + 1} 格</span></div>
      <p class="recall-origin">${esc(lead.title)}</p>
      <h2>${esc(lead.recall.question)}</h2>
      ${revealed ? `<div class="recall-answer">
        <p>${esc(lead.recall.answer)}</p><small>${esc(lead.recall.hint || '')}</small>
      </div>
      <div class="review-actions">
        <button class="review-button remember" type="button" data-review="${dateKey}" data-result="remembered">想起来了 <span aria-hidden="true">→</span></button>
        <button class="review-button forget" type="button" data-review="${dateKey}" data-result="forgot">有点忘了</button>
      </div>` : `<button class="read-more" type="button" data-reveal-recall="${dateKey}">想好了，看答案 <span aria-hidden="true">↓</span></button>`}
    </article>`;
  } else {
    const warmup = app.datesDesc.map(digestFor).find((digest) => digest && !user.recall[digest.date]) || digestFor(app.latest);
    main = `<div class="recall-calm">
      <p class="eyebrow">TODAY · 没有到期卡片</p>
      <h2>今天不用复习。先热身一下？</h2>
      <p>回忆不是打卡。你标记了「懂了 / 有点模糊 / 先收藏」的卡，会按间隔自己回来。</p>
    </div>
    ${warmupCardHtml(warmup)}`;
  }

  const schedule = all.length > 0
    ? all.map((row) => scheduleRowHtml(row.dateKey, row.entry)).join('')
    : `<div class="empty-note"><span aria-hidden="true">☾</span><p>还没有计划中的复习。读今天的卡片，选一个状态，它就会出现。</p></div>`;

  return `<div class="view recall-view">
    <header class="page-heading">
      <p class="eyebrow">SPACED RECALL · 回忆</p>
      <h1>看过，不等于记住。</h1>
      <p class="lede">每天只出一道旧卡。想不起来没关系——它会提前回来，直到真的变成你的。</p>
    </header>
    <div class="recall-layout">
      <div class="recall-main">${main}</div>
      <aside class="recall-side">
        <div class="stat-stripe">
          <div><span class="stat-number">${due.length}</span><span class="stat-label">今日到期</span></div>
          <div><span class="stat-number">${all.length}</span><span class="stat-label">计划中</span></div>
          <div><span class="stat-number">${user.streak.count}</span><span class="stat-label">连续天数</span></div>
        </div>
        <h3 class="side-title">记忆队列</h3>
        <div class="schedule-list">${schedule}</div>
        <p class="side-note">会了，就把它推远（1 → 3 → 7 → 14 → 30 → 60 天）；忘了，明天再来一次。</p>
      </aside>
    </div>
    <footer class="page-footer"><span>回忆只保存在这个浏览器里</span><a class="text-link" href="#today/${app.latest}">去读一张新卡 <span aria-hidden="true">→</span></a></footer>
  </div>`;
}

function laterBookmarkHtml(meta) {
  const { item, digest, kind } = meta;
  return `<article class="later-item">
    <button class="later-main" type="button" data-open-item="${esc(item.id)}">
      <span class="later-kind">${kind === 'lead' ? '主线' : '小信号'} · ${monthDay(digest.date)}</span>
      <b>${esc(item.title)}</b>
      <span class="later-summary">${esc(kind === 'lead' ? item.hook : item.oneLiner)}</span>
    </button>
    ${bookmarkButton(item.id)}
  </article>`;
}

function renderLater() {
  const bookmarked = Object.keys(user.bookmarks)
    .map(itemMeta)
    .filter(Boolean)
    .sort((a, b) => b.digest.date.localeCompare(a.digest.date) || (a.kind === 'lead' ? -1 : 1));
  const unreadLeads = app.datesDesc
    .map(digestFor)
    .filter((digest) => digest && !user.marks[digest.lead.id]);

  const savedHtml = bookmarked.length > 0
    ? bookmarked.map(laterBookmarkHtml).join('')
    : `<div class="empty-note"><span aria-hidden="true">✧</span><p>点卡片右上角的「收藏」，它会留在这里。不是提醒你欠了什么，只是留一扇门。</p></div>`;
  const unreadHtml = unreadLeads.length > 0
    ? unreadLeads.map((digest) => `<a class="unread-item" href="#today/${digest.date}">
        <span class="unread-date">${monthDay(digest.date)}</span>
        <span class="unread-copy"><b>${esc(digest.lead.title)}</b><small>${esc(digest.masthead)}</small></span>
        <span class="unread-arrow" aria-hidden="true">→</span>
      </a>`).join('')
    : `<div class="empty-note"><span aria-hidden="true">✓</span><p>所有往期主线都读过了。去「今天」看看有没有新的。</p></div>`;

  return `<div class="view later-view">
    <header class="page-heading">
      <p class="eyebrow">THE OTHER PILE · 补课</p>
      <h1>没看的，不会消失。</h1>
      <p class="lede">收藏的卡和没读的往期都在这里。一次只看一条，也算补课。</p>
    </header>
    <section class="later-section">
      <div class="section-heading"><h2>你留下的小纸条</h2><span class="section-count">${bookmarked.length} 条</span></div>
      <div class="later-list">${savedHtml}</div>
    </section>
    <section class="later-section">
      <div class="section-heading"><h2>还没读的往期</h2><span class="section-count">${unreadLeads.length} 篇</span></div>
      <div class="unread-list">${unreadHtml}</div>
    </section>
    <footer class="page-footer"><span>补课不是欠账。只是你愿意回头的时候，它在。</span><a class="text-link" href="#today/${app.latest}">回到今天 <span aria-hidden="true">→</span></a></footer>
  </div>`;
}

function leadDetailHtml(meta) {
  const { item: lead, digest } = meta;
  const current = user.marks[lead.id];
  const thread = threadOf((lead.threads || [])[0]);
  return `<div class="dialog-scroll" style="--topic:${thread.accent}">
    <div class="dialog-head">
      <p class="eyebrow">${esc(dateHeading(digest.date))} · 第 ${pad(issueNumber(digest.date), 3)} 页</p>
      <button class="dialog-close" type="button" data-close-dialog aria-label="关闭">×</button>
    </div>
    <div class="dialog-accent" style="--topic:${thread.accent}">
      <span class="topic-tag"><span class="topic-glyph" aria-hidden="true">${thread.glyph}</span>${esc(lead.kicker)}</span>
    </div>
    <h2 class="dialog-title" id="item-dialog-title">${esc(lead.title)}</h2>
    <blockquote class="dialog-hook">${esc(lead.hook)}</blockquote>
    <div class="dialog-meta">
      <a class="source-chip" href="${esc(lead.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(lead.sourceName)} <span aria-hidden="true">↗</span></a>
      <span>${monthDay(lead.sourceDate)} · 约 ${lead.readMinutes} 分钟</span>
    </div>
    ${markButtons(lead.id, digest.date, current && current.status)}
    ${leadExtraHtml(lead, digest)}
    ${connectionChips(lead.connections)}
    ${studyCardsHtml(lead)}
  </div>`;
}

function signalDetailHtml(meta) {
  const { item: signal, digest } = meta;
  const thread = threadOf((signal.threads || [])[0]);
  return `<div class="dialog-scroll" style="--topic:${thread.accent}">
    <div class="dialog-head">
      <p class="eyebrow">SMALL SIGNAL · ${esc(dateHeading(digest.date))}</p>
      <button class="dialog-close" type="button" data-close-dialog aria-label="关闭">×</button>
    </div>
    <div class="dialog-accent"><span class="topic-tag"><span class="topic-glyph" aria-hidden="true">${thread.glyph}</span>${esc(thread.name)}</span></div>
    <h2 class="dialog-title signal-dialog-title" id="item-dialog-title">${esc(signal.title)}</h2>
    <p class="dialog-hook">${esc(signal.oneLiner)}</p>
    <p class="dialog-detail">${esc(signal.detail)}</p>
    <div class="dialog-meta">
      <a class="source-chip" href="${esc(signal.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(signal.sourceName)} <span aria-hidden="true">↗</span></a>
      <span>${monthDay(signal.sourceDate)}</span>
    </div>
    <div class="dialog-actions">
      <a class="primary-link" href="${esc(signal.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开原文 <span aria-hidden="true">↗</span></a>
      ${bookmarkButton(signal.id)}
    </div>
    <div class="dialog-tags">${(signal.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div>
  </div>`;
}

function primerCount() {
  return app.primer.filter((item) => user.primerRead[item.id]).length;
}

function primerProgressMarkup() {
  return `${primerCount()} / ${app.primer.length}`;
}

function primerCardHtml(item, index) {
  const read = !!user.primerRead[item.id];
  const thread = threadOf(item.relatedThread);
  return `<details class="primer-card" data-primer-id="${esc(item.id)}">
    <summary>
      <span class="primer-num">${pad(index + 1)}</span>
      <span class="primer-copy"><b>${esc(item.term)}</b><small>${esc(item.tagline)}</small></span>
      <span class="primer-state" style="--topic:${thread.accent}">${read ? '已翻开' : '翻开'}</span>
    </summary>
    <div class="primer-body">
      <p>${esc(item.body)}</p>
      <a class="text-link" href="#thread/${thread.id}" data-close-dialog>去这条脉络看看 <span aria-hidden="true">→</span></a>
    </div>
  </details>`;
}

function primerHtml() {
  return `<div class="primer-head">
    <div>
      <p class="eyebrow">PRIMER · 前情地图</p>
      <h2 id="primer-title">不知道之前发生了什么？<br>先补这 10 个词。</h2>
    </div>
    <button class="dialog-close" type="button" data-close-dialog aria-label="关闭前情地图">×</button>
  </div>
  <div class="primer-progress-row"><span>已翻开 <b id="primer-progress">${primerProgressMarkup()}</b></span><span class="primer-progress-label">每张 30 秒 · 不用一次看完</span></div>
  <div class="primer-grid">${app.primer.map(primerCardHtml).join('')}</div>`;
}

function errorState(message) {
  return `<div class="view error-view">
    <div class="boot-bird" aria-hidden="true">◐</div>
    <h1>这一页被风吹走了。</h1>
    <p>${esc(message)}</p>
    <button class="primary-btn" type="button" onclick="location.reload()">再试一次</button>
  </div>`;
}

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [view, arg] = raw.split('/').filter(Boolean);
  if (view === 'thread' && app.threadsById.has(arg)) return { view: 'thread', thread: arg };
  if (view === 'recall') return { view: 'recall' };
  if (view === 'later') return { view: 'later' };
  if (view === 'today' && app.digests.has(arg)) return { view: 'today', date: arg };
  return { view: 'today', date: app.latest };
}

function updateNav(route) {
  const active = route.view === 'thread' ? 'thread' : route.view;
  document.querySelectorAll('[data-nav]').forEach((link) => {
    const on = link.dataset.nav === active;
    link.classList.toggle('is-active', on);
    if (on) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const streak = $('#streak-count');
  if (streak) streak.textContent = String(user.streak.count || 0);
  const chip = $('#streak-chip');
  if (chip) chip.title = `连续 ${user.streak.count || 0} 天 · 在知更标记读完一张卡就会延续`;
}

function render() {
  if (!app.digests.size) return;
  const route = parseRoute();
  ui.route = route;
  let html;
  if (route.view === 'thread') html = renderThread(route.thread);
  else if (route.view === 'recall') html = renderRecall();
  else if (route.view === 'later') html = renderLater();
  else html = renderToday(route.date);

  $('#app').innerHTML = html;
  updateNav(route);

  const key = JSON.stringify(route);
  if (ui.lastRouteKey !== key) {
    window.scrollTo(0, 0);
    ui.lastRouteKey = key;
  }
}

function refreshOpenDialog() {
  const dialog = $('#item-dialog');
  if (!dialog || !dialog.open || !ui.dialogItemId) return;
  const meta = itemMeta(ui.dialogItemId);
  if (!meta) return;
  $('#item-dialog-body').innerHTML = meta.kind === 'lead' ? leadDetailHtml(meta) : signalDetailHtml(meta);
}

function openItem(id) {
  const meta = itemMeta(id);
  if (!meta) return;
  ui.dialogItemId = id;
  const dialog = $('#item-dialog');
  $('#item-dialog-body').innerHTML = meta.kind === 'lead' ? leadDetailHtml(meta) : signalDetailHtml(meta);
  if (!dialog.open) dialog.showModal();
  document.body.classList.add('dialog-open');
}

function openPrimer() {
  const dialog = $('#primer-dialog');
  $('#primer-dialog-body').innerHTML = primerHtml();
  if (!dialog.open) dialog.showModal();
  document.body.classList.add('dialog-open');
}

function closeDialogs() {
  for (const dialog of document.querySelectorAll('dialog[open]')) {
    try { dialog.close(); } catch { /* ignore */ }
  }
  document.body.classList.remove('dialog-open');
}

function speakLead(id) {
  const meta = itemMeta(id);
  if (!meta || meta.kind !== 'lead') return;
  if (!('speechSynthesis' in window)) {
    showToast('这个浏览器没有自己的语音朗读，先看文字版吧。');
    return;
  }
  try {
    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      showToast('好，先安静一下。');
      return;
    }
    const lead = meta.item;
    const utterance = new SpeechSynthesisUtterance(`${lead.title}。${lead.hook}。${lead.background}`);
    utterance.lang = 'zh-CN';
    utterance.rate = 1.05;
    utterance.pitch = 0.95;
    window.speechSynthesis.speak(utterance);
    showToast('正在用系统语音读今天的 30 秒版…');
  } catch {
    showToast('语音朗读没有启动。');
  }
}

function handleMark(id, digestDate, status) {
  user = markLead(user, digestDate, id, status, todayKey());
  saveUser();
  const text = status === 'got'
    ? '记住了。让它过几天再回来考你。'
    : status === 'saved'
      ? '先放在补课里。它不会消失。'
      : '没关系，明天让这道题再回来。';
  showToast(text);
  announce(text);
  render();
  refreshOpenDialog();
}

function handleBookmark(id) {
  const was = !!user.bookmarks[id];
  user = toggleBookmark(user, id);
  saveUser();
  showToast(was ? '已取消收藏' : '收藏到补课了');
  render();
  refreshOpenDialog();
}

function handleReview(digestDate, remembered) {
  user = reviewRecall(user, digestDate, remembered, todayKey());
  saveUser();
  ui.recallRevealedFor = null;
  showToast(remembered ? '想起来了，它会走得更远一点。' : '忘了很正常，明天再见一次。');
  render();
}

function onClick(event) {
  const close = event.target.closest('[data-close-dialog]');
  if (close && close.tagName !== 'A') {
    event.preventDefault();
    closeDialogs();
    return;
  }
  if (close && close.tagName === 'A') {
    closeDialogs();
  }

  const openItemButton = event.target.closest('[data-open-item]');
  if (openItemButton) {
    event.preventDefault();
    openItem(openItemButton.dataset.openItem);
    return;
  }

  if (event.target.closest('[data-open-primer]') || event.target.closest('#primer-top')) {
    event.preventDefault();
    openPrimer();
    return;
  }

  const leadToggle = event.target.closest('[data-toggle-lead]');
  if (leadToggle) {
    const id = leadToggle.dataset.toggleLead;
    if (ui.openLeads.has(id)) ui.openLeads.delete(id);
    else ui.openLeads.add(id);
    render();
    const title = document.getElementById(`item-${id}`);
    if (title) title.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }

  const listen = event.target.closest('[data-listen-lead]');
  if (listen) {
    speakLead(listen.dataset.listenLead);
    return;
  }

  const mark = event.target.closest('[data-mark-lead]');
  if (mark) {
    handleMark(mark.dataset.markLead, mark.dataset.digestDate, mark.dataset.status);
    return;
  }

  const bookmark = event.target.closest('[data-bookmark]');
  if (bookmark) {
    handleBookmark(bookmark.dataset.bookmark);
    return;
  }

  const reveal = event.target.closest('[data-reveal-recall]');
  if (reveal) {
    ui.recallRevealedFor = reveal.dataset.revealRecall;
    render();
    return;
  }

  const revealWarm = event.target.closest('[data-reveal-warmup]');
  if (revealWarm) {
    ui.warmupRevealedFor = revealWarm.dataset.revealWarmup;
    render();
    return;
  }

  const review = event.target.closest('[data-review]');
  if (review) {
    handleReview(review.dataset.review, review.dataset.result === 'remembered');
  }
}

function onToggle(event) {
  const details = event.target;
  if (!details || !details.matches || !details.matches('details[data-primer-id]') || !details.open) return;
  const id = details.dataset.primerId;
  if (!user.primerRead[id]) {
    user = markPrimerRead(user, id);
    saveUser();
    const progress = $('#primer-progress');
    if (progress) progress.textContent = primerProgressMarkup();
    const state = details.querySelector('.primer-state');
    if (state) state.textContent = '已翻开';
    const count = primerCount();
    showToast(count === app.primer.length ? '前情地图翻完了。现在去看今天的卡吧。' : `前情地图 ${count} / ${app.primer.length}`);
  }
}

function bindGlobalEvents() {
  document.addEventListener('click', onClick);
  document.addEventListener('toggle', onToggle, true);
  window.addEventListener('hashchange', render);
  $('#theme-toggle').addEventListener('click', toggleTheme);
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialogs();
    });
    dialog.addEventListener('close', () => {
      if (!document.querySelector('dialog[open]')) document.body.classList.remove('dialog-open');
      if (dialog.id === 'item-dialog') ui.dialogItemId = null;
    });
  }
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.querySelector('dialog[open]')) closeDialogs();
  });
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${url} → HTTP ${response.status}`);
  return response.json();
}

async function boot() {
  try {
    const [index, threads, primer] = await Promise.all([
      fetchJson('data/index.json'),
      fetchJson('data/threads.json'),
      fetchJson('data/primer.json'),
    ]);
    app.index = index;
    app.latest = index.latest;
    app.datesAsc = [...index.dates].sort();
    app.datesDesc = [...app.datesAsc].reverse();
    app.threads = threads;
    app.threadsById = new Map(threads.map((thread) => [thread.id, thread]));
    app.primer = primer;
    const digests = await Promise.all(app.datesAsc.map((date) => fetchJson(`data/digests/${date}.json`)));
    for (const digest of digests) {
      app.digests.set(digest.date, digest);
      for (const [index, item] of [digest.lead, ...digest.signals].entries()) {
        app.itemIndex.set(item.id, { item, digest, kind: index === 0 ? 'lead' : 'signal' });
      }
    }
    applyTheme();
    bindGlobalEvents();
    render();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
      warmOfflineCache();
    }
  } catch (error) {
    $('#app').innerHTML = errorState(`加载本地期刊失败：${error.message}`);
  }
}

async function warmOfflineCache() {
  try {
    const registration = await navigator.serviceWorker.ready;
    const urls = [
      'data/index.json',
      'data/threads.json',
      'data/primer.json',
      ...app.datesAsc.map((date) => `data/digests/${date}.json`),
    ];
    if (registration.active) registration.active.postMessage({ type: 'CACHE_URLS', urls });
  } catch {
    // Offline warm-up is a nice-to-have; reading must still work without it.
  }
}

boot();
