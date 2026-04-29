// Tracks the user's recent app actions so the voice assistant can resolve
// references like "the product I just added" or "my latest customer".
// Persisted in localStorage so it survives page reloads.

const KEY = 'voiceRecentActivity';
const MAX_ENTRIES = 20;

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('voiceActivityChanged'));
  } catch {
    // ignore quota issues
  }
}

/**
 * Record a user activity.
 *   recordActivity({ kind: 'created', entity: 'product', name: 'Pen', id: '...', extra: { price: 50 } });
 */
export function recordActivity(activity) {
  if (!activity || !activity.kind || !activity.entity) return;
  const list = read();
  list.unshift({
    ...activity,
    timestamp: Date.now()
  });
  if (list.length > MAX_ENTRIES) list.length = MAX_ENTRIES;
  write(list);
}

export function getActivities() {
  return read();
}

/** Most recent matching activity (or undefined). */
export function getMostRecent({ kind, entity }) {
  return read().find((a) => (!kind || a.kind === kind) && (!entity || a.entity === entity));
}

export function clearActivities() {
  write([]);
}

/** Format activities for the Gemini prompt — newest first, with relative time. */
export function formatActivitiesForPrompt(limit = 10) {
  const list = read().slice(0, limit);
  if (list.length === 0) return '(no recent activity)';
  const now = Date.now();
  return list
    .map((a) => {
      const ageMs = now - (a.timestamp || now);
      const mins = Math.round(ageMs / 60000);
      const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins}m ago` : `${Math.round(mins / 60)}h ago`;
      const detail = a.name ? `"${a.name}"` : '';
      const extras = a.extra
        ? Object.entries(a.extra)
            .map(([k, v]) => `${k}=${v}`)
            .join(', ')
        : '';
      return `- ${ago}: ${a.kind} ${a.entity} ${detail}${extras ? ` (${extras})` : ''}`;
    })
    .join('\n');
}
