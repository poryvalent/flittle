// Reading public professional Instagram accounts through Meta's official lookup (Business
// Discovery). One request returns an account's profile numbers and its recent posts. Nothing here
// logs in as anyone or reads the website, so an account that is personal, private or
// age-restricted cannot be read, and that is reported as it is.

export const NEEDED = ['instagram_basic', 'instagram_manage_insights', 'pages_read_engagement', 'pages_show_list'];

const ACCOUNT = ['username', 'name', 'biography', 'followers_count', 'follows_count', 'media_count'];
const MEDIA = ['id', 'caption', 'media_type', 'media_product_type', 'like_count', 'comments_count', 'view_count', 'timestamp', 'permalink'];

// "@Name", "instagram.com/name/" and "https://www.instagram.com/name?hl=en" all mean "name".
// Anything else is refused, because the handle is placed inside the request.
export function cleanHandle(input) {
  const s = String(input ?? '').trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s.toLowerCase() : null;
}

// `drop` lists fields Meta refused, so one withdrawn field costs that number and not the read.
export function lookupFields(handle, { limit = 25, after = null, drop = [] } = {}) {
  const keep = (list) => list.filter((f) => !drop.includes(f));
  const page = after && /^[\w=-]+$/.test(after) ? `.after(${after})` : '';
  const media = `media.limit(${Math.min(Math.max(limit | 0, 1), 50)})${page}{${keep(MEDIA).join(',')}}`;
  return `business_discovery.username(${handle}){${[...keep(ACCOUNT), media].join(',')}}`;
}

const num = (v) => (Number.isFinite(v) ? v : null);
const when = (t) => {
  const d = new Date(String(t ?? '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const kindOf = (m) => (m.media_product_type === 'REELS' ? 'reel'
  : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel'
  : m.media_type === 'VIDEO' ? 'video'
  : m.media_type === 'IMAGE' ? 'photo' : 'post');

// A count Meta leaves out (likes the owner hides, views on a photo) stays null. It is never zero.
export function parseLookup(json) {
  const d = json?.business_discovery;
  if (!d) return null;
  return {
    id: d.id ?? null,
    handle: d.username ? String(d.username).toLowerCase() : null,
    name: d.name ?? null,
    bio: d.biography ?? null,
    followers: num(d.followers_count),
    following: num(d.follows_count),
    posts: num(d.media_count),
    media: (d.media?.data ?? []).map((m) => ({
      id: m.id ?? null,
      kind: kindOf(m),
      at: when(m.timestamp),
      likes: num(m.like_count),
      comments: num(m.comments_count),
      views: num(m.view_count),
      caption: m.caption ?? '',
      url: m.permalink ?? null,
    })),
    after: d.media?.paging?.cursors?.after ?? null,
  };
}

// Likes plus comments as a share of followers, per post; the median, so one viral post does not
// set the figure. Posts with hidden likes are left out and the count says how many were used.
export function engagementRate(media, followers) {
  if (!followers) return null;
  const rates = media.filter((m) => m.likes != null && m.comments != null)
    .map((m) => (m.likes + m.comments) / followers).sort((a, b) => a - b);
  if (!rates.length) return null;
  const mid = rates.length >> 1;
  return { rate: rates.length % 2 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2, posts: rates.length };
}

// What kind of refusal Meta sent. Meta's own message is always shown beside this reading.
export function problemOf(error) {
  const code = error?.code, sub = error?.error_subcode, msg = String(error?.message ?? '');
  if (code === 'network') return 'network';
  if (code === 190) return 'token';
  if ([4, 17, 32, 613, 80002].includes(code)) return 'limit';
  if (code === 110 || sub === 2207013 || /cannot be found|invalid user id/i.test(msg)) return 'missing';
  if (code === 10 || code === 3 || (code >= 200 && code <= 299)) return 'permission';
  if (code === 100) return 'request';
  return 'unknown';
}

export const refusedField = (error) => (error?.code === 100
  ? /nonexisting field \((\w+)\)/i.exec(String(error.message ?? ''))?.[1] ?? null
  : null);
