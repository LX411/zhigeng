// Pure helpers shared by the PWA and the Node test suite.
// No DOM and no network in this file.

export const SRS_INTERVALS = [1, 3, 7, 14, 30, 60];

export function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(dateKey, days) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1);
  date.setDate(date.getDate() + Number(days || 0));
  return localDateKey(date);
}

export function daysBetween(fromKey, toKey) {
  const [fy, fm, fd] = String(fromKey).split('-').map(Number);
  const [ty, tm, td] = String(toKey).split('-').map(Number);
  const from = new Date(fy, (fm || 1) - 1, fd || 1).getTime();
  const to = new Date(ty, (tm || 1) - 1, td || 1).getTime();
  return Math.round((to - from) / 86400000);
}

export function weekdayLabel(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const names = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return names[new Date(year, (month || 1) - 1, day || 1).getDay()];
}

export function relativeDayLabel(dateKey, today = localDateKey()) {
  const diff = daysBetween(dateKey, today);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff === 2) return '前天';
  return null;
}

export function makeDefaultUserState() {
  return {
    version: 1,
    theme: 'auto',
    marks: {},
    recall: {},
    bookmarks: {},
    primerRead: {},
    streak: { date: null, count: 0 },
    lastVisit: null,
  };
}

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function normalizeUserState(raw) {
  const base = makeDefaultUserState();
  const input = asObject(raw);
  const theme = ['auto', 'light', 'dark'].includes(input.theme) ? input.theme : 'auto';

  const marks = {};
  for (const [id, value] of Object.entries(asObject(input.marks))) {
    if (value && ['got', 'fuzzy', 'saved'].includes(value.status)) {
      marks[id] = { status: value.status, at: typeof value.at === 'string' ? value.at : null };
    }
  }

  const recall = {};
  for (const [dateKey, value] of Object.entries(asObject(input.recall))) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    const box = Math.max(0, Math.min(SRS_INTERVALS.length - 1, Math.floor(Number(value && value.box) || 0)));
    const due = typeof value.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.due) ? value.due : addDays(dateKey, 1);
    recall[dateKey] = {
      box,
      due,
      last: typeof value.last === 'string' ? value.last : null,
      reviews: Math.max(0, Math.floor(Number(value.reviews) || 0)),
    };
  }

  const bookmarks = {};
  for (const [id, value] of Object.entries(asObject(input.bookmarks))) {
    if (value === true || (value && typeof value === 'object')) bookmarks[id] = true;
  }

  const primerRead = {};
  for (const [id, value] of Object.entries(asObject(input.primerRead))) {
    if (value) primerRead[id] = true;
  }

  const streakInput = asObject(input.streak);
  const count = Math.max(0, Math.floor(Number(streakInput.count) || 0));
  return {
    ...base,
    theme,
    marks,
    recall,
    bookmarks,
    primerRead,
    streak: {
      date: typeof streakInput.date === 'string' ? streakInput.date : null,
      count: typeof streakInput.date === 'string' ? count : 0,
    },
    lastVisit: typeof input.lastVisit === 'string' ? input.lastVisit : null,
  };
}

function bumpStreak(user, today) {
  const previous = user.streak || { date: null, count: 0 };
  if (previous.date === today) return user.streak;
  const count = previous.date === addDays(today, -1) ? Math.max(1, previous.count) + 1 : 1;
  user.streak = { date: today, count };
  return user.streak;
}

// status: "got" | "fuzzy" | "saved".
export function markLead(user, digestDate, itemId, status, today = localDateKey()) {
  const next = normalizeUserState(user);
  if (!['got', 'fuzzy', 'saved'].includes(status)) return next;
  next.marks[itemId] = { status, at: new Date().toISOString() };
  if (status === 'saved') next.bookmarks[itemId] = true;
  const previous = next.recall[digestDate];
  let box = 0;
  if (status === 'got') {
    box = previous ? Math.min(previous.box + 1, SRS_INTERVALS.length - 1) : 1;
  }
  next.recall[digestDate] = {
    box,
    due: addDays(today, SRS_INTERVALS[box]),
    last: today,
    reviews: previous ? previous.reviews : 0,
  };
  bumpStreak(next, today);
  next.lastVisit = today;
  return next;
}

export function reviewRecall(user, digestDate, remembered, today = localDateKey()) {
  const next = normalizeUserState(user);
  const previous = next.recall[digestDate] || { box: 0, reviews: 0, last: null };
  const box = remembered
    ? Math.min(previous.box + 1, SRS_INTERVALS.length - 1)
    : 0;
  next.recall[digestDate] = {
    box,
    due: addDays(today, SRS_INTERVALS[box]),
    last: today,
    reviews: (Number(previous.reviews) || 0) + 1,
  };
  next.lastVisit = today;
  return next;
}

export function dueRecallEntries(user, today = localDateKey()) {
  const next = normalizeUserState(user);
  return Object.entries(next.recall)
    .filter(([, entry]) => entry.due <= today)
    .sort(([a], [b]) => a.localeCompare(b));
}

export function toggleBookmark(user, itemId) {
  const next = normalizeUserState(user);
  if (next.bookmarks[itemId]) delete next.bookmarks[itemId];
  else next.bookmarks[itemId] = true;
  return next;
}

export function markPrimerRead(user, id) {
  const next = normalizeUserState(user);
  next.primerRead[id] = true;
  return next;
}

export function markVisit(user, today = localDateKey()) {
  const next = normalizeUserState(user);
  next.lastVisit = today;
  return next;
}
