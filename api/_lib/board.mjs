// Market-board logic for a client board (dashboard/<client>/). Pure functions: no network and no
// clock except the time passed in, so every rule here runs against saved catalogues in tests.
//
// It turns classified catalogue items (collect.mjs + classify.mjs) into three things:
//   1. lines    one row per product and size the client sells ("Ceramic Frying Pan, 24 cm, with lid")
//   2. comps    for each line, each rival's closest product: same kind of pan, nearest size, and
//               every difference (material, size, lid) stated instead of hidden
//   3. events   what changed between two reads: prices, crossed-out prices, stock, new and removed
//               products, homepage offers
//
// The vocabulary below is cookware. Another trade needs its own CATEGORIES and MATERIALS.

const clean = (t) => String(t || '').split('|')[0].replace(/\s+/g, ' ').trim();
const round = (x, d = 0) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

/* ------------------------------------------------------------------ what a product is */

// in the order they are tested; the first category whose words appear in the title wins
// "Sets" is not in this list: what is a set is decided by classify.mjs, never by a word in a title
// (a "Set Dosa Tawa" is a tawa)
export const CATEGORIES = [
  ['Pressure cookers', /pressure (?:cooker|pan)/i],
  ['Fry pans', /fry ?pan|frying pan|skillet|frypan|superpan|egg pan|omelette pan/i],
  ['Kadai & woks', /kad(h)?ai|\bwok\b/i],
  ['Tawa', /tawa|\bdosa\b|\broti\b|griddle|uttapam|crepe|pancake|flat pan/i],
  ['Dutch ovens & pots', /dutch oven|casserole|biryani|stock ?pot|\bhandi\b|\bpot\b|bread oven|\buruli\b|braiser/i],
  ['Sauce & tadka pans', /sauce ?pan|milk pan|tadka|saucepan|saute pan/i],
  ['Appe & paniyaram', /appe\b|appam|paniyaram/i],
  ['Grill pans', /grill/i],
  // a plain "Pan" ("No. 9 Enamel Cast Iron Pan LITE") is a fry pan at the brands that name it so
  ['Fry pans', /^(?!.*(?:holder|knob|sleeve|brush|apron|tray|storage|separator|helper|jalebi|paella)).*\bpan\b/i],
  ['Knives & tools', /knife|knives|peeler|spatula|ladle|spoon|tong|scraper|turner|board|mortar|trivet|mitten|mitts?\b|organi[sz]er/i],
  ['Lids & accessories', /\blid\b|knob|handle|holder|stand|cover|sleeve|accessor/i],
];
// the categories that are pans: the only ones compared like for like
export const COOK = ['Fry pans', 'Kadai & woks', 'Tawa', 'Dutch ovens & pots', 'Sauce & tadka pans', 'Appe & paniyaram', 'Grill pans', 'Pressure cookers'];
export const ALL_CATEGORIES = ['Sets', ...new Set(CATEGORIES.map((c) => c[0])), 'Other'];
const NOT_COOKWARE = /bottle|tumbler|sipper|container|gift wrap|engraving|\bmug\b|\bbowl\b|parchment|gift card|food jar|paneer maker|coffee warmer/i;
// a lid sold on its own ("Glass Lid Dome Superpan - 24 cm") is a lid, not the pan it fits;
// "Kadai 24cm with glass lid" and "Kadai + Steel Lid" are pans
const LID_ITSELF = (t) => /^\W*(?:(?:glass|steel|silicone|universal)\s+)?lids?\b/i.test(t)
  || (/\blids?\b/i.test(t) && !/cooker/i.test(t) && !/\b(?:with|without|\+)\s*(?:a\s+)?(?:(?:glass|steel|metal\w*)\s+)?lid/i.test(t) && !/(pan|kadai|kadhai|tawa|oven|pot|wok|casserole)\b.*\blid/i.test(t));

export function categoryOf(i) {
  if (i.kind === 'bundle') return 'Sets';
  const title = clean(i.title);
  if (NOT_COOKWARE.test(title)) return 'Other';
  if (LID_ITSELF(title)) return 'Lids & accessories';
  for (const [c, rx] of CATEGORIES) if (rx.test(title)) return c;
  for (const [c, rx] of CATEGORIES) if (rx.test(i.type || '')) return c;
  return 'Other';
}

// The cooking surface decides the material: a tri-ply pan with a ceramic coating is ceramic, an
// enamel-coated cast iron pan is enamel cast iron.
const MATERIALS = [
  ['Ceramic', /ceramic/i],
  ['Enamel cast iron', /enamel/i],
  ['Cast iron', /cast[\s-]?iron|castrong|pre-?seasoned/i],
  ['Stainless steel', /stainless|tri-?ply|\b[35][\s-]?ply\b|triply|tri-steel|titanium ?steel/i],
  ['Iron & carbon steel', /carbon steel|sheet iron|\biron\b/i],
];
// How far apart two cooking surfaces are, as steps along this list: a shopper weighing a ceramic
// pan looks at enamel first, then clad steel, then bare cast iron, and at sheet iron last.
const AFFINITY = ['Ceramic', 'Enamel cast iron', 'Stainless steel', 'Cast iron', 'Iron & carbon steel'];
export const materialGap = (a, b) => { const x = AFFINITY.indexOf(a), y = AFFINITY.indexOf(b); return x < 0 || y < 0 ? AFFINITY.length : Math.abs(x - y); };
const materialIn = (text) => { for (const [m, rx] of MATERIALS) if (rx.test(text || '')) return m; return null; };
// Stores name the material in different places: one only in its product tags, another in the
// description. Where it was found is kept, so the board can say when it was inferred.
function materialOf(i) {
  const sources = [['title', clean(i.title)], ['tags', (i.tags || []).join(' | ')], ['type', i.type || ''], ['description', (i.bodyText || '').slice(0, 600)]];
  for (const [from, text] of sources) { const m = materialIn(text); if (m) return [m, from]; }
  return [null, null];
}

const lidIn = (text) => (/without\s+(?:a\s+)?lid|\bno lid\b/i.test(text || '') ? 'without'
  : /with\s+(?:a\s+)?(?:\w+\s+)?lid\b|\+\s*(?:\w+\s+)?lid\b|\b(?:glass|steel|metallic|cast iron) lid\b|with-glass-lid/i.test(text || '') ? 'with' : null);
// the title without sizes, brackets and the words "without lid": two products that differ only in
// that are the same pan sold with and without its lid
const siblingKey = (t) => clean(t).toLowerCase().replace(/with(?:out)?\s+(?:a\s+)?(?:glass\s+|steel\s+)?lid|no lid|\+\s*(?:glass\s+|steel\s+)?lid/g, ' ').replace(/\d+(?:\.\d+)?\s*(?:cm|litres?|liters?|ltr|l)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Adds `board: { category, material, materialFrom, lid, lidFrom }` to every item of one store.
 * Two things are inferred across the catalogue, and marked as inferred:
 *  - a product with no material stated takes the brand's material when 80% or more of its other
 *    pans share one (a brand that sells only cast iron)
 *  - a pan whose twin is sold "without lid" comes with a lid, and a pan whose twin is sold
 *    "with glass lid" comes without one
 */
export function describe(items) {
  for (const i of items) {
    const [material, materialFrom] = materialOf(i);
    const inTitle = lidIn(clean(i.title));
    const lid = inTitle || lidIn((i.tags || []).map((t) => t.replace(/_/g, ' ')).join(' | '));
    i.board = { category: categoryOf(i), material, materialFrom, lid, lidFrom: inTitle ? 'title' : lid ? 'tags' : null };
  }
  const pans = items.filter((i) => i.kind === 'single' && COOK.includes(i.board.category));
  const known = pans.filter((i) => i.board.material);
  const tally = {};
  for (const i of known) tally[i.board.material] = (tally[i.board.material] || 0) + 1;
  const [top, n] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  // a brand that sells one material: its pans are the nearest thing it has to any line, whatever
  // the material, so they are never ruled out as too different
  items.brandMaterial = top && known.length >= 3 && n / known.length >= 0.8 ? top : null;
  if (items.brandMaterial) {
    for (const i of items) if (!i.board.material && (i.kind === 'bundle' || COOK.includes(i.board.category))) { i.board.material = top; i.board.materialFrom = 'brand'; }
  }
  // only a twin whose own title says it: "Frypan 24cm with glass lid" makes "Frypan 24cm" the one without
  const twins = { with: new Set(), without: new Set() };
  for (const i of pans) if (i.board.lidFrom === 'title') twins[i.board.lid].add(siblingKey(i.title));
  for (const i of pans) {
    if (i.board.lid) continue;
    const key = siblingKey(i.title);
    if (twins.without.has(key)) { i.board.lid = 'with'; i.board.lidFrom = 'sibling'; }
    else if (twins.with.has(key)) { i.board.lid = 'without'; i.board.lidFrom = 'sibling'; }
  }
  return items;
}

/* ------------------------------------------------------------------ sizes */

const NUM = '(\\d+(?:\\.\\d+)?)';
const CM = new RegExp(`${NUM}\\s*cm\\b`, 'gi'), LITRES = new RegExp(`${NUM}\\s*(?:l|ltr|litres?|liters?)\\b`, 'gi');
const CM_LIST = /\d\s*\/\s*\d+(?:\.\d+)?\s*cm\b/i, LITRE_LIST = /\d\s*\/\s*\d+(?:\.\d+)?\s*(?:l|ltr|litres?|liters?)\b/i;
/** The one diameter and one capacity a text names. A list ("1.5/1.7/1.9L", "20cm/22cm") names none. */
export function sizeIn(text) {
  const t = String(text || '');
  const one = (rx, list, lo, hi) => {
    const all = [...new Set([...t.matchAll(rx)].map((m) => Number(m[1])).filter((n) => n >= lo && n <= hi))];
    return all.length === 1 && !list.test(t) ? all[0] : null;
  };
  return { cm: one(CM, CM_LIST, 8, 60), litres: one(LITRES, LITRE_LIST, 0.2, 20) };
}
export const sizeLabel = (g) => [g.cm != null ? `${g.cm} cm` : null, g.litres != null ? `${g.litres} L` : null].filter(Boolean).join(' · ') || null;

/**
 * One product's variants grouped by what a shopper chooses between: size, and lid where the
 * variants differ in that. Colours fold into the group. Each group is priced at its first
 * available variant in the store's own order, the price its page opens on.
 */
export function sizeGroups(i) {
  const base = sizeIn(clean(i.title));
  const vs = i.variantList && i.variantList.length ? i.variantList
    : [{ title: '', price: i.price, compareAt: i.compareAt, available: i.available }];
  const own = vs.map((v) => sizeIn(/^default title$/i.test(v.title || '') ? '' : v.title));
  // when the variants are different sizes, the title describes the range, not any one of them
  const distinct = new Set(own.filter((s) => s.cm != null || s.litres != null).map((s) => `${s.cm}|${s.litres}`));
  const useBase = distinct.size <= 1;
  const lidVariants = vs.some((v) => lidIn(v.title) === 'with');
  const groups = new Map();
  vs.forEach((v, k) => {
    const cm = own[k].cm ?? (useBase ? base.cm : null), litres = own[k].litres ?? (useBase ? base.litres : null);
    const lid = lidIn(v.title) || (lidVariants ? 'without' : i.board ? i.board.lid : null);
    const key = `${cm ?? ''}|${litres ?? ''}|${lid ?? ''}`;
    if (!groups.has(key)) groups.set(key, { cm, litres, lid, vs: [] });
    groups.get(key).vs.push(v);
  });
  return [...groups.values()].map((g) => {
    const main = g.vs.find((v) => v.available) || g.vs[0];
    const prices = g.vs.map((v) => v.price);
    const compareAt = main.compareAt && main.compareAt > main.price ? main.compareAt : null;
    return {
      cm: g.cm, litres: g.litres, lid: g.lid, label: sizeLabel(g),
      price: main.price, compareAt, off: compareAt ? round(((compareAt - main.price) / compareAt) * 100, 1) : 0,
      available: g.vs.some((v) => v.available), variants: g.vs.length, out: g.vs.filter((v) => !v.available).length,
      priceMin: Math.min(...prices), priceMax: Math.max(...prices), variant: /^default title$/i.test(main.title || '') ? null : main.title || null,
    };
  });
}

// Where one side states a diameter and the other a capacity, the capacity a pan of that diameter
// usually holds. Read off the pans in this market that state both. A comp matched this way is
// marked approximate.
const TYPICAL_LITRES = {
  'Kadai & woks': [[20, 1.7], [22, 2.2], [24, 2.8], [26, 3.6], [28, 4.3], [30, 5]],
  'Dutch ovens & pots': [[16, 1.5], [18, 2.1], [20, 2.6], [22, 3.5], [24, 4.2], [26, 5.5], [28, 6.5]],
  'Sauce & tadka pans': [[12, 0.6], [14, 1], [16, 1.5], [18, 2], [20, 2.8]],
};
function typicalLitres(category, cm) {
  const t = TYPICAL_LITRES[category];
  if (!t || cm < t[0][0] - 2 || cm > t[t.length - 1][0] + 2) return null;
  for (let k = 0; k < t.length - 1; k++) {
    const [c0, l0] = t[k], [c1, l1] = t[k + 1];
    if (cm <= c1) return l0 + ((Math.max(cm, c0) - c0) / (c1 - c0)) * (l1 - l0);
  }
  return t[t.length - 1][1];
}
/** How far apart two sizes are, in size steps: one step is 2 cm of diameter or 30% of capacity. */
export function sizeSteps(a, b, category) {
  if (a.cm != null && b.cm != null) return { d: Math.abs(a.cm - b.cm) / 2, approx: false };
  const vol = (x, y) => Math.abs(Math.log(x / y)) / Math.log(1.3);
  if (a.litres != null && b.litres != null) return { d: vol(a.litres, b.litres), approx: false };
  const la = a.litres ?? (a.cm != null ? typicalLitres(category, a.cm) : null);
  const lb = b.litres ?? (b.cm != null ? typicalLitres(category, b.cm) : null);
  return la != null && lb != null ? { d: vol(la, lb), approx: true } : null;
}
const SAME_SIZE = 0.5, NEAR_SIZE = 1.25;   // within 1 cm is the same size; within 2.5 cm is one size off

/* ------------------------------------------------------------------ the client's lines */

const CAT_ORDER = ['Fry pans', 'Kadai & woks', 'Tawa', 'Dutch ovens & pots', 'Sauce & tadka pans', 'Appe & paniyaram', 'Grill pans', 'Pressure cookers'];
const lineName = (title) => clean(title).replace(/\([^)]*\)/g, ' ').replace(/\d+(?:\.\d+)?\s*(?:cm|litres?|liters?|ltr|l)\b/gi, ' ').replace(/\s+/g, ' ').trim();
const liveMs = (i) => { const c = Date.parse(i.createdAt), p = Date.parse(i.publishedAt); return Number.isFinite(p) && (!Number.isFinite(c) || p - c <= 60 * 864e5) ? p : c; };
const thumb = (src) => (src ? `${src}${src.includes('?') ? '&' : '?'}width=160` : null);

/** One line per pan and size the client sells. Items must have been through describe(). */
export function anchorLines(items) {
  const lines = [];
  items.filter((i) => i.kind === 'single' && COOK.includes(i.board.category)).forEach((i, order) => {
    for (const g of sizeGroups(i)) {
      lines.push({
        id: `${i.handle}${g.label ? `:${g.cm ?? `${g.litres}l`}` : ''}`, handle: i.handle, name: lineName(i.title), title: clean(i.title), url: i.url, image: thumb(i.image),
        category: i.board.category, material: i.board.material, lid: g.lid, lidFrom: i.board.lidFrom, cm: g.cm, litres: g.litres, size: g.label,
        price: g.price, compareAt: g.compareAt, off: g.off, available: g.available, colours: g.variants, coloursOut: g.out,
        priceMax: g.priceMax > g.price ? g.priceMax : null, bestseller: (i.tags || []).some((t) => /best ?seller/i.test(t)), order,
      });
    }
  });
  const lidRank = (l) => (l.lid === 'without' ? 1 : 0);
  return lines.sort((a, b) => CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category) || (a.cm ?? a.litres ?? 0) - (b.cm ?? b.litres ?? 0) || lidRank(a) - lidRank(b) || a.order - b.order);
}

/* ------------------------------------------------------------------ comps */

/**
 * One rival's closest product for a line. Only pans of the same category within one size step
 * qualify. Among those: the nearest material first, then the same size, then the same lid, then
 * in stock, then the lowest price (the least a shopper pays at that rival for the same thing).
 * Returns null when the rival sells nothing close.
 */
export function matchLine(line, rivalItems) {
  const pool = [];
  // a coated pan is weighed against the same coating or the next one along (ceramic against
  // enamel), not against a bare iron pan at a third of the price, unless that is all the rival sells
  const cap = rivalItems.brandMaterial ? Infinity : 1;
  for (const i of rivalItems) {
    if (i.kind !== 'single' || i.board.category !== line.category || materialGap(line.material, i.board.material) > cap) continue;
    for (const g of sizeGroups(i)) {
      const s = sizeSteps(line, g, line.category);
      if (!s || s.d > NEAR_SIZE) continue;
      const sameMaterial = !!i.board.material && i.board.material === line.material;
      const lid = line.lid && g.lid ? (line.lid === g.lid ? 'same' : 'differs') : 'unknown';
      pool.push({ i, g, s, sameMaterial, lid, rank: [materialGap(line.material, i.board.material), s.d <= SAME_SIZE ? 0 : 1, lid === 'same' ? 0 : lid === 'unknown' ? 1 : 2, g.available ? 0 : 1, g.price, s.d] });
    }
  }
  if (!pool.length) return null;
  pool.sort((a, b) => { for (let k = 0; k < a.rank.length; k++) if (a.rank[k] !== b.rank[k]) return a.rank[k] - b.rank[k]; return 0; });
  const shape = (c) => ({
    title: clean(c.i.title).slice(0, 96), handle: c.i.handle, url: c.i.url, image: thumb(c.i.image),
    material: c.i.board.material, materialFrom: c.i.board.materialFrom, cm: c.g.cm, litres: c.g.litres, size: c.g.label, lid: c.g.lid, variant: c.g.variant,
    price: c.g.price, compareAt: c.g.compareAt, off: c.g.off, available: c.g.available, variants: c.g.variants, out: c.g.out,
    same: { material: c.sameMaterial, size: c.s.d <= SAME_SIZE ? 'same' : 'near', approx: c.s.approx, lid: c.lid },
    grade: !c.sameMaterial ? 'substitute' : c.s.d <= SAME_SIZE && c.lid !== 'differs' ? 'like' : 'close',
    gap: round(((c.g.price - line.price) / line.price) * 100, 1), gapAbs: round(c.g.price - line.price),
    live: Number.isFinite(liveMs(c.i)) ? new Date(liveMs(c.i)).toISOString() : null,
  });
  const best = pool[0];
  // the rival's other products of the same material and lid at this size, so one price is never
  // mistaken for the only one
  const others = pool.slice(1).filter((c) => c.sameMaterial === best.sameMaterial && c.i.board.material === best.i.board.material && c.lid === best.lid && (c.i !== best.i || c.g !== best.g))
    .slice(0, 4).map((c) => ({ title: clean(c.i.title).slice(0, 96), url: c.i.url, size: c.g.label, price: c.g.price, available: c.g.available }));
  return { ...shape(best), others, candidates: pool.length };
}

/** Where a line's price sits among its comps: 1 is the cheapest. `strict` counts ceramic-for-ceramic only. */
export function position(line, comps) {
  const of = (list) => {
    const prices = list.map((c) => c.price).sort((a, b) => a - b);
    if (!prices.length) return null;
    const mid = prices.length % 2 ? prices[(prices.length - 1) / 2] : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2;
    return { rank: 1 + prices.filter((p) => p < line.price).length, of: prices.length + 1, cheapest: prices[0], vsCheapest: round(((line.price - prices[0]) / prices[0]) * 100, 1), vsMedian: round(((line.price - mid) / mid) * 100, 1) };
  };
  const all = comps.filter(Boolean);
  return { all: of(all), strict: of(all.filter((c) => c.grade !== 'substitute')) };
}

/* ------------------------------------------------------------------ sets */

const PARTS = [
  ['Mini fry pan', /mini ?fry ?pan|egg ?pan/gi],
  ['Fry pan', /fry ?pan|frying pan|fryp pan|skillet|\bpan lite\b/gi],
  ['Kadai', /wok kadai|kad(?:h)?ai(?:\s*\(wok model\))?|\bwok(?: pan)?\b/gi],
  ['Tawa', /tawa|flat pan|dosa pan/gi],
  ['Dutch oven', /dutch oven|casserole|biryani pot/gi],
  ['Sauce pan', /sauce ?pan/gi],
  ['Grill pan', /grill pan/gi],
];
const partIn = (text) => { for (const [name, rx] of PARTS) if (new RegExp(rx.source, 'i').test(text)) return name; return null; };
const tally = (names) => { const t = {}; for (const n of names) t[n] = (t[n] || 0) + 1; return t; };
/**
 * Which pans a set holds, read from where the store lists them: the title ("Frypan + Kadai Duo"),
 * else a list in the description ("1 x Kadai 1 x Dosa Tawa", "Frying Pan (24 cm) + Kadai (2.5 L)"),
 * else the pans the description mentions. `key` is the composition, the thing two sets must share
 * to be compared: "Fry pan + Kadai + Tawa".
 */
export function setParts(i) {
  const title = clean(i.title).replace(/set of \d+\s+(?:tools|knives)/gi, ' ');
  const body = (i.bodyText || '').slice(0, 900);
  // each mention is taken out once counted, so "Mini Frypan" is not also a fry pan
  const count = (text) => { const t = {}; let rest = text; for (const [name, rx] of PARTS) { const n = (rest.match(rx) || []).length; if (n) t[name] = n; rest = rest.replace(rx, ' '); } return t; };
  const total = (t) => Object.values(t).reduce((a, b) => a + b, 0);
  let parts = count(title), from = 'title';
  if (total(parts) < 2) {
    from = 'description';
    const listed = /\d\s*x\s+\S/i.test(body) ? body.split(/\d+\s*x\s+/i).slice(1)
      : (body.split(/(?<=[.!?])\s+/).sort((a, b) => b.split(' + ').length - a.split(' + ').length)[0] || '').split('+');
    const named = listed.map(partIn).filter(Boolean);
    parts = named.length >= 2 ? tally(named) : Object.fromEntries(Object.keys(count(body)).map((n) => [n, 1]));
  }
  // "Wok Kadai", or a tawa named twice in a paragraph, is one pan
  for (const n of Object.keys(parts)) parts[n] = 1;
  const stated = title.match(/set of (\d+)/i) || title.match(/(\d+)[\s-]?(?:piece|pc)\b/i) || (i.type || '').match(/set of (\d+)/i);
  const word = /\bduo\b/i.test(title) ? 2 : /\btrio\b/i.test(title) ? 3 : /\bquartet\b/i.test(title) ? 4 : null;
  const pieces = stated ? Number(stated[1]) : word || total(parts);
  const key = PARTS.map((x) => x[0]).filter((n) => parts[n]).join(' + ');
  return { parts, pieces, pans: total(parts), key, from };
}
// "Ceramic Egg Pan + Ti-Enamel Tawa": the pans of one set named with different materials
const mixedMaterial = (i) => new Set(clean(i.title).split(/\+|,|&/).map(materialIn).filter(Boolean)).size > 1;

/** The client's sets, smallest first. Only sets whose pans can be read are listed with a composition. */
export function anchorSets(items) {
  return items.filter((i) => i.kind === 'bundle').map((i) => {
    const p = setParts(i);
    const compareAt = i.compareAt && i.compareAt > i.price ? i.compareAt : null;
    return { id: i.handle, handle: i.handle, name: clean(i.title), url: i.url, image: thumb(i.image), material: i.board.material, pieces: p.pieces, pans: p.pans, key: p.key, partsFrom: p.from,
      price: i.price, compareAt, off: compareAt ? round(((compareAt - i.price) / compareAt) * 100, 1) : 0, available: i.available };
  }).sort((a, b) => a.pieces - b.pieces || a.price - b.price);
}
/**
 * One rival's set with the same pans: the same composition and the same number of pieces.
 * A set of mixed materials never counts as the same material. Null when the rival has no such set.
 */
export function matchSet(set, rivalItems) {
  if (!set.key || set.pans < 2 || set.pans !== set.pieces) return null;
  const pool = [];
  // a set is bought for its material: only the same or the next material counts, unless the rival
  // sells one material only
  const cap = rivalItems.brandMaterial ? Infinity : 1;
  for (const i of rivalItems) {
    if (i.kind !== 'bundle') continue;
    const p = setParts(i);
    if (p.key !== set.key || p.pieces !== set.pieces) continue;
    const mixed = mixedMaterial(i), material = mixed ? 'Mixed materials' : i.board.material;
    const gap = mixed ? 1.5 : materialGap(set.material, material);
    if (gap > cap) continue;
    pool.push({ i, p, material, rank: [gap, i.available ? 0 : 1, i.price] });
  }
  if (!pool.length) return null;
  pool.sort((a, b) => { for (let k = 0; k < a.rank.length; k++) if (a.rank[k] !== b.rank[k]) return a.rank[k] - b.rank[k]; return 0; });
  const c = pool[0], compareAt = c.i.compareAt && c.i.compareAt > c.i.price ? c.i.compareAt : null;
  return {
    title: clean(c.i.title).slice(0, 96), handle: c.i.handle, url: c.i.url, image: thumb(c.i.image), material: c.material, materialFrom: c.i.board.materialFrom, size: `${c.p.pieces} pans`, lid: null,
    price: c.i.price, compareAt, off: compareAt ? round(((compareAt - c.i.price) / compareAt) * 100, 1) : 0, available: c.i.available, variants: c.i.variants || 1, out: (c.i.variants || 1) - (c.i.variantsAvailable ?? 1),
    same: { material: c.material === set.material, size: 'same', approx: false, lid: 'unknown' }, grade: c.material === set.material ? 'like' : 'substitute', partsFrom: c.p.from,
    gap: round(((c.i.price - set.price) / set.price) * 100, 1), gapAbs: round(c.i.price - set.price),
    others: pool.slice(1).filter((o) => o.material === c.material).slice(0, 4).map((o) => ({ title: clean(o.i.title).slice(0, 96), url: o.i.url, size: `${o.p.pieces} pans`, price: o.i.price, available: o.i.available })),
    candidates: pool.length, live: Number.isFinite(liveMs(c.i)) ? new Date(liveMs(c.i)).toISOString() : null,
  };
}

/* ------------------------------------------------------------------ launches */

/**
 * When each product went live, as a Map of handle to milliseconds. The publish date is used when
 * it reads as a launch. Two patterns are republishing and fall back to the date the product was
 * created: a publish date more than 60 days after creation, and a batch (4 or more products
 * published within five minutes) whose members were created more than 30 days apart, which is a
 * store re-saving old products in bulk, not a line going on sale.
 */
export function liveDates(items) {
  const rows = items.map((i) => ({ h: i.handle, c: Date.parse(i.createdAt), p: Date.parse(i.publishedAt) })).filter((r) => Number.isFinite(r.p) || Number.isFinite(r.c));
  const byPublish = rows.filter((r) => Number.isFinite(r.p)).sort((a, b) => a.p - b.p);
  const bulk = new Set();
  for (let k = 0; k < byPublish.length;) {
    let e = k; while (e + 1 < byPublish.length && byPublish[e + 1].p - byPublish[e].p <= 5 * 60e3) e++;
    const batch = byPublish.slice(k, e + 1), made = batch.map((r) => r.c).filter(Number.isFinite);
    if (batch.length >= 4 && made.length && Math.max(...made) - Math.min(...made) > 30 * 864e5) for (const r of batch) bulk.add(r.h);
    k = e + 1;
  }
  const out = new Map();
  for (const r of rows) {
    const late = Number.isFinite(r.c) && r.p - r.c > (bulk.has(r.h) ? 7 : 60) * 864e5;
    out.set(r.h, Number.isFinite(r.p) && !late ? r.p : r.c);
  }
  return out;
}

/* ------------------------------------------------------------------ change log */

/** The part of one store's read that is compared between reads. */
export function stateOf(items, promos) {
  const products = {};
  for (const i of items) {
    if (i.kind === 'freebie' || i.kind === 'addon' || !i.handle) continue;
    const v = {};
    for (const x of i.variantList && i.variantList.length ? i.variantList : [{ title: '', price: i.price, compareAt: i.compareAt, available: i.available }]) {
      v[/^default title$/i.test(x.title || '') ? '' : x.title || ''] = [x.price, x.compareAt && x.compareAt > x.price ? x.compareAt : null, x.available ? 1 : 0];
    }
    products[i.handle] = { t: clean(i.title).slice(0, 96), u: i.url, k: i.kind, c: i.board ? i.board.category : null, v };
  }
  const texts = (list) => [...new Set((list || []).map((x) => String(x.code ? `${x.code}: ${x.text}` : x.text).replace(/\s+/g, ' ').trim()).filter(Boolean))];
  return { products, offers: promos && promos.homepageRead ? texts([...(promos.codes || []), ...(promos.offers || [])]) : null };
}

/**
 * What changed in one store between two reads. `prev` and `next` are stateOf() results.
 * Every event carries the product, so the board can tell whether it touches the client's range.
 */
export function diffStates(prev, next, { host, t }) {
  const events = [];
  const push = (type, handle, p, more) => events.push({ t, host, type, handle, title: p.t, url: p.u, kind: p.k, category: p.c, ...more });
  for (const [h, p] of Object.entries(next.products)) {
    const was = prev.products[h];
    if (!was) { const first = Object.values(p.v)[0] || []; push('launch', h, p, { price: first[0], compareAt: first[1] }); continue; }
    const repriced = [], restruck = [], out = [], back = [], added = [];
    for (const [name, [price, compareAt, avail]] of Object.entries(p.v)) {
      const w = was.v[name];
      if (!w) { added.push({ name, price }); continue; }
      if (w[0] !== price) repriced.push({ name, from: w[0], to: price });
      else if ((w[1] || null) !== (compareAt || null)) restruck.push({ name, from: w[1], to: compareAt, price });
      if (w[2] && !avail) out.push(name);
      if (!w[2] && avail) back.push(name);
    }
    const sizes = Object.keys(p.v).length;
    if (repriced.length) {
      const same = repriced.every((r) => r.from === repriced[0].from && r.to === repriced[0].to);
      push('price', h, p, { from: repriced[0].from, to: repriced[0].to, pct: round(((repriced[0].to - repriced[0].from) / repriced[0].from) * 100, 1), sizes: repriced.length, of: sizes, uniform: same, variant: repriced[0].name || null });
    }
    if (restruck.length) push('strike', h, p, { from: restruck[0].from, to: restruck[0].to, price: restruck[0].price, sizes: restruck.length, of: sizes });
    const nowOut = Object.values(p.v).every((x) => !x[2]), wasOut = Object.values(was.v).every((x) => !x[2]);
    if (nowOut && !wasOut) push('soldout', h, p, { sizes });
    else if (!nowOut && wasOut) push('restock', h, p, { names: back.slice(0, 6), sizes: back.length });
    else {
      if (out.length) push('sizeout', h, p, { names: out.slice(0, 6), sizes: out.length, of: sizes });
      if (back.length) push('sizeback', h, p, { names: back.slice(0, 6), sizes: back.length, of: sizes });
    }
    if (added.length) push('newsize', h, p, { names: added.slice(0, 6).map((a) => a.name), price: added[0].price, sizes: added.length });
  }
  for (const [h, p] of Object.entries(prev.products)) if (!next.products[h]) push('removed', h, p, {});
  // a homepage that could not be read this time says nothing about its offers
  if (prev.offers && next.offers) {
    for (const text of next.offers) if (!prev.offers.includes(text)) events.push({ t, host, type: 'offer', text });
    for (const text of prev.offers) if (!next.offers.includes(text)) events.push({ t, host, type: 'offer-ended', text });
  }
  return events;
}

export const _test = { clean, materialOf, lidIn, siblingKey, typicalLitres, liveMs, materialGap };
