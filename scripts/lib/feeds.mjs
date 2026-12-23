// Feed/HN/HF parsing helpers. No external dependencies.

const ENTITY_MAP = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', mdash: '—', ndash: '–',
};

export function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITY_MAP[name.toLowerCase()] ?? match);
}

export function stripHtml(text) {
  return decodeXmlEntities(String(text || ''))
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTag(block, names) {
  for (const name of names) {
    const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
    if (match) return match[1];
  }
  return '';
}

function getLink(block) {
  const href = block.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i);
  if (href) return decodeXmlEntities(href[1]).trim();
  const text = getTag(block, ['link']);
  if (text) return decodeXmlEntities(text).trim();
  const guid = getTag(block, ['guid', 'id']);
  if (/^https?:\/\//i.test(guid.trim())) return decodeXmlEntities(guid).trim();
  return '';
}

function parseDate(value, fallback = null) {
  if (!value) return fallback;
  const date = new Date(String(value).trim());
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toISOString();
}

export function parseFeed(xml, sourceName = '', sourceWeight = 2) {
  const text = String(xml || '');
  const blocks = [
    ...text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
  ].map((match) => match[1]);
  if (blocks.length === 0) {
    for (const match of text.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) blocks.push(match[1]);
  }
  return blocks.map((block) => {
    const title = stripHtml(getTag(block, ['title']));
    const url = getLink(block);
    const summaryRaw = getTag(block, ['description', 'summary', 'content:encoded', 'content']);
    const summary = stripHtml(summaryRaw).slice(0, 900);
    const published = parseDate(getTag(block, ['pubDate', 'published', 'updated', 'dc:date']));
    return { title, url, publishedAt: published, summary, sourceName, sourceType: 'rss', sourceWeight };
  }).filter((item) => item.title && /^https?:\/\//i.test(item.url));
}

export function parseHnHits(hits, minPoints = 0) {
  return (Array.isArray(hits) ? hits : [])
    .filter((hit) => hit && hit.title && Number(hit.points) >= minPoints)
    .map((hit) => {
      let url = hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`;
      let sourceName = 'Hacker News';
      try {
        sourceName = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        url = `https://news.ycombinator.com/item?id=${hit.objectID}`;
      }
      return {
        title: String(hit.title).trim(),
        url,
        publishedAt: hit.created_at_i ? new Date(hit.created_at_i * 1000).toISOString() : null,
        summary: '',
        sourceName,
        sourceType: 'hn',
        sourceWeight: 2,
        points: Number(hit.points) || 0,
        comments: Number(hit.num_comments) || 0,
        hnUrl: `https://news.ycombinator.com/item?id=${hit.objectID}`,
      };
    });
}

export function parseHfDailyPapers(payload, dateKey) {
  const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.daily_papers) ? payload.daily_papers : []);
  return list.map((entry) => {
    const paper = entry.paper || entry;
    const id = paper.id || entry.id || '';
    const title = paper.title || entry.title || '';
    return {
      title: String(title).trim(),
      url: id ? `https://huggingface.co/papers/${id}` : (entry.url || ''),
      publishedAt: paper.publishedAt || entry.publishedAt || (dateKey ? `${dateKey}T00:00:00+08:00` : null),
      summary: stripHtml(paper.summary || entry.summary || '').slice(0, 900),
      sourceName: 'Hugging Face Papers',
      sourceType: 'hf-paper',
      sourceWeight: 3,
    };
  }).filter((item) => item.title && /^https?:\/\//i.test(item.url));
}

export function canonicalUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl));
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|ref_|fbclid$|gclid$|mc_|campaign$)/i.test(key)) url.searchParams.delete(key);
    }
    let text = url.toString();
    text = text.replace(/\/$/, '');
    return text;
  } catch {
    return String(rawUrl || '').trim();
  }
}

export function dedupeCandidates(candidates) {
  const byUrl = new Map();
  const byTitle = new Map();
  for (const candidate of candidates) {
    if (!candidate || !candidate.title || !candidate.url) continue;
    const urlKey = canonicalUrl(candidate.url);
    const titleKey = candidate.title.toLowerCase().replace(/\s+/g, ' ').trim();
    const existing = byUrl.get(urlKey) || byTitle.get(titleKey);
    if (existing) {
      existing.points = Math.max(existing.points || 0, candidate.points || 0);
      existing.comments = Math.max(existing.comments || 0, candidate.comments || 0);
      existing.sourceWeight = Math.max(existing.sourceWeight || 0, candidate.sourceWeight || 0);
      if (!existing.summary && candidate.summary) existing.summary = candidate.summary;
      if (!existing.publishedAt && candidate.publishedAt) existing.publishedAt = candidate.publishedAt;
      continue;
    }
    const normalized = { ...candidate, url: urlKey };
    byUrl.set(urlKey, normalized);
    byTitle.set(titleKey, normalized);
  }
  return [...byUrl.values()];
}

export function scoreCandidate(candidate, config = {}) {
  const keywords = config.priorityKeywords || [];
  const trusted = isTrustedSource(candidate.url, config);
  const title = candidate.title.toLowerCase();
  const keywordHits = keywords.filter((keyword) => keywordMatches(candidate.title, keyword)).length;
  return (candidate.sourceWeight || 2)
    + (candidate.points ? Math.log10(candidate.points + 1) * 2 : 0)
    + (trusted ? 2 : 0)
    + Math.min(4, keywordHits * 0.6);
}

export function keywordMatches(title, keyword) {
  const needle = String(keyword || '').toLowerCase().trim();
  if (!needle) return false;
  const text = String(title || '').toLowerCase();
  if (/^[a-z0-9+#.-]{1,3}$/i.test(needle)) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text);
  }
  return text.includes(needle);
}

export function isTrustedSource(rawUrl, config = {}) {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, '');
    return (config.trustedDomains || []).some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function isOnTopic(candidate, config = {}) {
  if (!candidate || candidate.sourceType !== 'hn') return true;
  if (isTrustedSource(candidate.url, config)) return true;
  return (config.priorityKeywords || []).some((keyword) => keywordMatches(candidate.title, keyword));
}
