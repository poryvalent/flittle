// robots.txt, read the way major crawlers read it: find the group for our user agent (or "*"),
// then the longest matching Allow/Disallow rule wins, with Allow winning a tie. "*" matches any
// run of characters and "$" anchors the end. A missing or unreadable file allows everything.

import { safeGet, USER_AGENT } from './safe-fetch.mjs';

export function parseRobots(text, agent = USER_AGENT) {
  const token = agent.split('/')[0].toLowerCase();
  const groups = [];
  let current = null, lastWasAgent = false;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (key === 'allow' || key === 'disallow') current.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const mine = groups.filter(g => g.agents.some(a => a !== '*' && token.includes(a)));
  const chosen = mine.length ? mine : groups.filter(g => g.agents.includes('*'));
  return chosen.flatMap(g => g.rules).filter(r => r.path !== '' || !r.allow);
}

function ruleMatches(pattern, path) {
  if (pattern === '') return false;              // "Disallow:" with nothing means allow all
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp('^' + body + (anchored ? '$' : '')).test(path);
}

export function isAllowed(rules, path) {
  let best = null;
  for (const r of rules) {
    if (!ruleMatches(r.path, path)) continue;
    const len = r.path.replace(/[*$]/g, '').length;
    if (!best || len > best.len || (len === best.len && r.allow)) best = { len, allow: r.allow };
  }
  return best ? best.allow : true;
}

/** What a refusing answer said: its status, the path refused and how long it asked us to wait. */
export function refusal(res, path) {
  const raw = res.headers && res.headers['retry-after'];
  let wait = null;
  if (raw != null) {
    const n = Number(raw);
    wait = Number.isFinite(n) ? Math.max(0, Math.round(n)) : Math.max(0, Math.round((Date.parse(raw) - Date.now()) / 1000)) || null;
  }
  return { status: res.status, path, retryAfter: wait };
}

export async function loadRobots(origin) {
  try {
    const res = await safeGet(origin + '/robots.txt', { maxBytes: 512 * 1024, timeoutMs: 5000, accept: 'text/plain' });
    // Too many requests (429, or Shopify's 430) means "back off", as Google's crawler reads it:
    // nothing else is fetched, and the lookup reports the refusal.
    if (res.status === 429 || res.status === 430) return Object.assign([{ allow: false, path: '/' }], { refused: refusal(res, '/robots.txt') });
    if (res.status >= 500) return [{ allow: false, path: '/' }];   // server error: assume no access
    if (res.status >= 400) return [];                                // no robots.txt: everything allowed
    return parseRobots(res.body);
  } catch (e) {
    // A site that doesn't exist, or points at a private network, is reported as that.
    if (e && (e.code === 'unreachable' || e.code === 'blocked')) throw e;
    // Otherwise an unreadable robots.txt is treated like a server error, as major crawlers do.
    return [{ allow: false, path: '/' }];
  }
}
