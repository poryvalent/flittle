// What each product is, decided from the catalogue's own structure before any figure is counted.
//
//   single    one product, sold on its own (it may come in sizes or multi-packs)
//   bundle    two or more of the store's own products sold together
//   freebie   a ₹0 gift or sample handed out with orders
//   addon     sold at checkout but not part of the range: gift cards, shipping or returns cover
//
// Bundles are found the way a person would find them: the title, or the description, names two or
// more of the store's own products. Keywords ("duo", "kit") are the fallback. For every bundle whose
// items we can identify, the real saving is the bundle's price against the items' current prices,
// not the crossed-out figure the store typed in. Multi-packs ("Pack of 2") are measured per unit.

const COMMON = new Set(('a an and the for with of in on to by men man women woman unisex new mini travel size pack kit set duo trio ' +
  'skin face body eye eyes neck hand hands hair scalp lip lips foot feet nail nails night day daily anti advanced pro plus ' +
  'cream creme crème serum gel oil wash balm mask scrub toner cleanser lotion moisturiser moisturizer sunscreen sun spray mist ' +
  'care repair reset soft clean restore nourish exfoliate glow bright brightening gentle barrier protection treatment ' +
  'vitamin c e b3 spf pa retinol niacinamide hyaluronic acid peptide peptides ceramide ceramides tinted matte natural organic pure ' +
  'tightening firming hydrating hydration lifting wrinkle wrinkles ageing aging tone even dark spot spots acne oily dry sensitive ' +
  'combination normal all type types routine regimen essentials essential bundle combo value gift box hamper collection').split(/\s+/));

const KEYWORD_BUNDLE = /\b(combos?|kits?|set of|gift (?:set|box|pack|hamper)|hampers?|bundles?|duo|trio|value pack|regimen?|routines?|(?:the )?\w+ set)\b|\s\+\s/i;
const KEYWORD_BUNDLE_TYPE = /\b(bundles?|kits?|combos?|sets?|gift ?sets?)\b/i;
const FREEBIE_TITLE = /\b(free gift|freebie|free sample|gift with purchase)\b|\(free\b|^\s*🎁/i;
const FREEBIE_TAG = /^(free ?gift|freebie|gwp|gift with purchase|free sample|sample)$|freebie/i;
// Things sold at checkout that aren't part of the range: gift cards, shipping or returns cover, tips.
const ADDON = /\b(gift ?cards?|e-?gift cards?|shipping protection|package protection|order protection|returns? coverage|route protection|shipping insurance|extended warranty|tip)\b/i;
const PACK = /\b(?:pack of|set of)\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:-?\s*pack|x|pcs|pieces|units?)\b/i;

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9%]+/g, ' ').replace(/\s+/g, ' ').trim();
const shortName = (title) => String(title || '').split(/\s[|–—-]\s|\s\|\s?|\|/)[0];
const hasWord = (hay, needle) => (' ' + hay + ' ').includes(' ' + needle + ' ');

/**
 * A product's "head": the shortest distinctive start of its name that a person would use to refer
 * to it in another title ("PlumpX", "Neck Repair", "Revive"). A first word that is an ordinary word
 * ("Soft", "Clean", "Neck") is not distinctive on its own, so the head takes the next word too.
 * Numbers alone are never heads.
 */
export function headOf(title) {
  const w = norm(shortName(title)).split(' ').filter(Boolean);
  if (!w.length) return null;
  const distinctive = (x) => x.length >= 4 && !COMMON.has(x) && !/^\d+%?$/.test(x);
  if (distinctive(w[0])) return w[0];
  if (w.length >= 2 && !/^\d+%?$/.test(w[1])) {
    const two = `${w[0]} ${w[1]}`;
    // two ordinary words ("vitamin c", "daily glow") are too generic to name one product by
    if (distinctive(w[0]) || distinctive(w[1]) || (w[0].length >= 4 && w[1].length >= 4)) return two;
  }
  return null;
}

/** How a variant title reads as a multi-pack: "Pack of 2" -> 2, otherwise null. */
export function packSize(variantTitle) {
  const m = String(variantTitle || '').match(PACK);
  const n = m ? Number(m[1] || m[2]) : null;
  return n && n >= 1 && n <= 24 ? n : null;
}

/**
 * Classify every item in place and return a summary of what was found. Each item gets:
 *   kind        'single' | 'bundle' | 'freebie'
 *   kindWhy     the evidence ('price ₹0', 'names 2 store products', 'store type', 'keyword', ...)
 *   confidence  'high' | 'medium'
 *   components  for bundles whose items were identified: [{ title, price }]
 *   realSaving  for those bundles: 1 - price / items' total (null when the items are unknown)
 *   claimCheck  'matches' | 'inflated' | 'understated' | null
 *   packs       for multi-packs: [{ n, price, perUnitSaving }]
 */
export function classifyCatalogue(items) {
  // 1. free gifts: priced at zero, or labelled as gifts
  for (const i of items) {
    i.kind = 'single'; i.kindWhy = null; i.confidence = 'high'; i.components = null; i.realSaving = null; i.claimCheck = null;
    if (i.price === 0) { i.kind = 'freebie'; i.kindWhy = 'price 0'; continue; }
    if (ADDON.test(shortName(i.title))) { i.kind = 'addon'; i.kindWhy = 'checkout add-on'; continue; }
    if (FREEBIE_TITLE.test(i.title) || (i.tags || []).some((t) => FREEBIE_TAG.test(String(t).trim()))) { i.kind = 'freebie'; i.kindWhy = 'labelled as a gift'; }
  }
  const sellable = items.filter((i) => i.kind !== 'freebie' && i.kind !== 'addon');
  // The brand's own name appears in many titles ("Ember Stir + Flip") and identifies nothing.
  const brandWords = new Set(sellable.flatMap((i) => norm(i.vendor || '').split(' ')).filter((w) => w.length >= 3));

  // 2. first pass on keywords and the store's own product type, so bundles are not used as components
  for (const i of sellable) {
    if (KEYWORD_BUNDLE_TYPE.test(i.type || '')) { i.kind = 'bundle'; i.kindWhy = 'store type'; }
    else if ((i.tags || []).some((t) => /^(sets?|bundles?|combos?|kits?|gift sets?|value packs?)$/i.test(String(t).trim()))) { i.kind = 'bundle'; i.kindWhy = 'store tag'; }
    else if (KEYWORD_BUNDLE.test(shortName(i.title))) { i.kind = 'bundle'; i.kindWhy = 'keyword'; i.confidence = 'medium'; }
  }

  // 2b. sets named like products ("The Complete Quartet", "8 piece set"): a stated piece count, or a
  // price far above the brand's usual products with a description that lists what's inside
  const singlesNow = sellable.filter((i) => i.kind === 'single').map((i) => i.price).sort((a, b) => a - b);
  const p75 = singlesNow.length >= 4 ? singlesNow[Math.floor(singlesNow.length * 0.75)] : Infinity;
  for (const i of sellable) {
    if (i.kind !== 'single') continue;
    if (/\b(\d+\s*-?\s*(?:pc|pcs|piece)s?(?:\s*set)?|quartet|quintet)\b/i.test(shortName(i.title))
      || (i.price > p75 * 2.5 && /\b(set|includes|pieces?|everything you need|together)\b/i.test(i.bodyText || ''))) {
      i.kind = 'bundle'; i.kindWhy = 'set named like a product'; i.confidence = 'medium';
    }
  }

  // 3–4. the heads of everything that could be a component, and titles that name two or more of
  // them joined like a list. Repeated until stable: once a title is found to be a bundle, it stops
  // being a candidate component of other bundles.
  let byHead = new Map(), heads = [];
  const index = () => {
    byHead = new Map();
    for (const i of sellable) {
      if (i.kind !== 'single') continue;
      // a product's own name, without the brand's name in front of it ("Ember Flip Spatula" -> "flip")
      const h = headOf(brandWords.size ? shortName(i.title).split(/\s+/).filter((w) => !brandWords.has(norm(w))).join(' ') : i.title);
      if (!h) continue;
      if (!byHead.has(h)) byHead.set(h, []);
      byHead.get(h).push(i);
    }
    heads = [...byHead.keys()].sort((a, b) => b.length - a.length);
  };
  const findHeads = (text) => {
    const t = norm(text);
    const found = [];
    for (const h of heads) if (hasWord(t, h) && !found.some((f) => f.includes(h))) found.push(h);
    return found;
  };
  // when several products share a head (a men's and a women's version), take the one whose title
  // overlaps most with the bundle's, then the cheaper one
  const pickFor = (h, bundle) => {
    const bundleTitle = bundle.title;
    const cands = (byHead.get(h) || []).filter((c) => c !== bundle);
    if (cands.length <= 1) return cands[0] || null;
    const bt = new Set(norm(bundleTitle).split(' '));
    return [...cands].sort((a, b) => {
      const oa = norm(a.title).split(' ').filter((w) => bt.has(w)).length, ob = norm(b.title).split(' ').filter((w) => bt.has(w)).length;
      return ob - oa || a.price - b.price;
    })[0];
  };
  const NOISE = new Set(['and', 'with', 'the', 'of', 'for', 'set', 'free', 'combo', 'duo', 'trio', 'pack', 'kit', 'bundle', 'new', 'pc', 'pcs', 'piece', 'pieces', 'ember']);
  const contentWords = (text) => norm(String(text).replace(/\d+(?:\.\d+)?\s*(?:cm|mm|ml|ltr|l|inch|in|g|gm|kg|%)\b/gi, ' '))
    .split(' ').filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !NOISE.has(w) && !brandWords.has(w));
  /**
   * Strict: the items behind a saving claim. Every head must point to one product, or to several
   * at the same price (a men's and a women's version); and when the bundle's title is split into
   * parts, every word of each part must appear in the title of the item matched to it. A cast-iron
   * "kadai" is then never matched to an iron "wok", or a "tawa" to a "biryani pot".
   */
  const resolveStrict = (i, hs, parts, fromText) => {
    const r = resolve(i, hs, fromText);
    if (!r) return null;
    for (const h of hs) {
      const cands = (byHead.get(h) || []).filter((c) => c !== i && c.kind === 'single');
      if (cands.length > 1 && Math.max(...cands.map((c) => c.price)) - Math.min(...cands.map((c) => c.price)) > 1) return null;
    }
    if (parts) {
      for (const part of parts) {
        const need = contentWords(part);
        if (!need.length) return null;
        if (!r.comps.some((c) => { const have = new Set(contentWords(c.title)); return need.every((w) => have.has(w)); })) return null;
      }
    }
    return r;
  };
  const partsOf = (title) => shortName(title).split(/\s(?:and|&|\+)\s|,\s*(?![\d(])/i).map((x) => x.trim()).filter(Boolean);
  const resolve = (i, hs, fromText = false) => {
    const comps = hs.map((h) => pickFor(h, i)).filter((c) => c && c !== i && c.kind === 'single');
    const uniq = [...new Set(comps)];
    if (uniq.length < 2 || uniq.length > 6) return null;
    const total = uniq.reduce((a, c) => a + c.price, 0);
    // a bundle costs at most a little more than its items, and not wildly less. Items found only in
    // the description must also agree with the title's own count ("duo", "trio") and stay close to
    // the bundle's price, because descriptions often mention other products in passing.
    if (!(total >= i.price * 0.97 && total <= i.price * 2.2)) return null;
    if (fromText) {
      const stated = i.title.match(/\b(?:x|set of|pack of|combo of)\s*(\d)\b/i);
      const want = /\bduo\b/i.test(i.title) ? 2 : /\btrio\b/i.test(i.title) ? 3 : stated ? Number(stated[1]) : null;
      if (want ? uniq.length !== want : uniq.length > 3) return null;
      if (total > i.price * 1.5 || (i.compareAt && total > i.compareAt * 1.25)) return null;
    }
    return { comps: uniq, total };
  };
  for (let round = 0; round < 5; round++) {
    index();
    let changed = false;
    for (const i of sellable) {
      if (i.kind === 'bundle') continue;
      // "PlumpX and Neck Repair", "FirmX, Neck Repair and PlumpX": split on list joiners (a comma
      // before a number is a size, "Spray, 200ml", not a list), and every part must name a product
      const parts = shortName(i.title).split(/\s(?:and|&|\+)\s|,\s*(?![\d(])/i).map((x) => x.trim()).filter(Boolean);
      if (parts.length < 2) continue;
      const partHeads = parts.map((x) => findHeads(x));
      if (partHeads.some((h) => !h.length)) continue;
      const hs = [...new Set(partHeads.flat())];
      if (hs.length >= 2 && resolve(i, hs)) { i.kind = 'bundle'; i.kindWhy = 'names store products'; i.confidence = 'high'; changed = true; }
    }
    if (!changed) break;
  }
  index();
  for (const i of sellable) {
    if (i.kind !== 'bundle') continue;
    const parts = partsOf(i.title);
    const r = parts.length >= 2 ? resolveStrict(i, findHeads(shortName(i.title)), parts, false) : null;
    if (r) i._r = r;
  }

  // 5. bundles whose title doesn't name their items: look for them in the description
  for (const i of sellable) {
    if (i.kind !== 'bundle' || i._r) continue;
    const r = resolveStrict(i, findHeads(i.bodyText || ''), null, true);
    if (r) { i._r = r; if (i.kindWhy === 'keyword') i.confidence = 'high'; i.kindWhy += ', items named in the description'; }
  }

  // 6. real saving against the items, and whether the crossed-out price tells the truth. Items come
  // in sizes (a 24 cm and a 28 cm pan), so each item is priced at the size the bundle names when it
  // names one, and otherwise across all its single-unit sizes: the saving is then a range, and a claim
  // is only called inflated when it beats even the dearest combination.
  const SIZE = /(\d+(?:\.\d+)?)\s*(cm|mm|ml|ltr|litres?|l|inch|in|g|gm|kg)\b/gi;
  const sizeKey = (m) => `${Number(m[1])}${m[2].toLowerCase().replace(/^(ltr|litres?)$/, 'l').replace(/^gm$/, 'g').replace(/^inch$/, 'in')}`;
  const sizesIn = (t) => new Set([...String(t || '').matchAll(SIZE)].map(sizeKey));
  const unitRange = (c, wanted) => {
    const units = (c.variantList && c.variantList.length ? c.variantList : [{ title: c.size || '', price: c.price }])
      .filter((v) => { const n = packSize(v.title); return !n || n === 1; });
    const named = wanted.size ? units.filter((v) => [...sizesIn(v.title)].some((k) => wanted.has(k))) : [];
    const pool = (named.length ? named : units).map((v) => v.price).filter((x) => x > 0);
    return pool.length ? [Math.min(...pool), Math.max(...pool)] : [c.price, c.price];
  };
  for (const i of sellable) {
    if (i.kind !== 'bundle' || !i._r) { delete i._r; continue; }
    const { comps } = i._r;
    delete i._r;
    const wanted = sizesIn(i.title);
    const ranges = comps.map((c) => unitRange(c, wanted));
    const lo = ranges.reduce((a, r) => a + r[0], 0), hi = ranges.reduce((a, r) => a + r[1], 0);
    i.components = comps.map((c, k) => ({ title: c.title, price: ranges[k][0], priceMax: ranges[k][1] }));
    i.itemsMin = lo; i.itemsMax = hi; i.sizesUncertain = hi - lo > 0.5;
    i.itemsTotal = i.sizesUncertain ? null : lo;
    // signed: below zero means the bundle costs more than its items bought separately
    i.realSavingMin = 1 - i.price / lo; i.realSavingMax = 1 - i.price / hi;
    i.realSaving = i.sizesUncertain ? null : i.realSavingMin;
    const tol = Math.max(10, hi * 0.01);
    if (i.price > hi + tol) i.claimCheck = 'costs-more';
    else if (i.compareAt) i.claimCheck = i.compareAt > hi + tol ? 'inflated' : i.compareAt < lo - tol ? 'understated' : 'matches';
  }

  // 7. multi-packs, measured per unit against the single pack
  for (const i of sellable) {
    if (!Array.isArray(i.variantList) || i.variantList.length < 2) continue;
    const packs = i.variantList.map((v) => ({ n: packSize(v.title), price: v.price, available: v.available })).filter((v) => v.n);
    const one = packs.find((v) => v.n === 1);
    if (!one || packs.length < 2) continue;
    i.packs = packs.filter((v) => v.n > 1).map((v) => ({ n: v.n, price: v.price, available: v.available, perUnitSaving: Math.max(0, 1 - v.price / (v.n * one.price)) }));
  }

  return {
    singles: items.filter((i) => i.kind === 'single').length,
    bundles: items.filter((i) => i.kind === 'bundle').length,
    freebies: items.filter((i) => i.kind === 'freebie').length,
  };
}
