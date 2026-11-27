// Flittle Panels ad page. Every number here is made-up example data, generated deterministically
// in the browser. No network calls.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const sum = a => a.reduce((x, y) => x + y, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// small seeded PRNG (mulberry32) + string hash, so every visit shows the same personas
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = str => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/* ------------------------------------------------------------------ panel segments */
const SEGMENTS = [
  { id: 'home',    name: 'Tier-2 homemakers 30–45', lang: 'Hindi',           short: 'homemakers',      n: 120, spread: .35, conf: 'high', ages: [30, 45], cities: ['Indore', 'Lucknow', 'Nagpur', 'Bhopal', 'Jaipur'] },
  { id: 'stud',    name: 'Pune college students',   lang: 'Marathi/English', short: 'students',        n: 90,  spread: .55, conf: 'high', ages: [18, 23], cities: ['Pune'] },
  { id: 'tech',    name: 'Bengaluru tech workers',  lang: 'English',         short: 'tech workers',    n: 80,  spread: .40, conf: 'high', ages: [24, 38], cities: ['Bengaluru'] },
  { id: 'kirana',  name: 'Kirana owners in MP',     lang: 'Hindi',           short: 'kirana owners',   n: 60,  spread: .45, conf: 'mid',  ages: [32, 58], cities: ['Gwalior', 'Jabalpur', 'Sagar', 'Rewa'] },
  { id: 'chennai', name: 'Chennai families',        lang: 'Tamil',           short: 'Chennai families', n: 100, spread: .38, conf: 'high', ages: [28, 52], cities: ['Chennai'] },
  { id: 'rural',   name: 'Rural UP, 50+',           lang: 'Hindi',           short: 'rural 50+',       n: 70,  spread: .70, conf: 'low',  ages: [50, 68], cities: ['Barabanki', 'Sitapur', 'Bahraich'] },
];
const SEG = Object.fromEntries(SEGMENTS.map(s => [s.id, s]));
const ANCHOR_N = 100;

/* ------------------------------------------------------------------ studies
   syn = what the synthetic panel says, real = what the real anchor sample says (both made up).
   The gaps are deliberate: the panel overstates willingness to pay at higher prices, leans
   "premium" with tech workers, and is far off for rural 50+. */
const STUDIES = {
  ad: {
    title: 'Which line makes you most likely to buy?', sub: 'share choosing it first · 80% range',
    max: 60, ticks: [0, 20, 40, 60], hw: 7, noun: 'line',
    opts: [
      { k: 'A', t: '“Maa ke haath ka swaad, har packet mein.”', g: 'Mother’s cooking, in every packet' },
      { k: 'B', t: '“Real spices. Nothing added.”' },
      { k: 'C', t: '“Ghar ka khana, bina jhanjhat.”', g: 'Home food, without the fuss' },
      { k: 'D', t: '“Stone-ground in small batches.”' },
    ],
    data: {
      home:    { syn: [42, 20, 25, 13], real: [38, 22, 27, 13] },
      stud:    { syn: [18, 21, 38, 23], real: [14, 24, 40, 22] },
      tech:    { syn: [10, 30, 22, 38], real: [12, 36, 20, 32] },
      kirana:  { syn: [30, 26, 30, 14], real: [34, 30, 24, 12] },
      chennai: { syn: [27, 31, 17, 25], real: [22, 34, 18, 26] },
      rural:   { syn: [30, 28, 24, 18], real: [46, 18, 26, 10] },
    },
  },
  concept: {
    title: 'Which pack would you pick up?', sub: 'share preferring it · 80% range',
    max: 100, ticks: [0, 25, 50, 75, 100], hw: 9, noun: 'pack',
    opts: [
      { k: 'A', t: 'Kraft pouch with a window showing the spice, handwritten-style label' },
      { k: 'B', t: 'Glossy red box, big brand mark, a recipe on the back' },
    ],
    data: {
      home:    { syn: [52, 48], real: [44, 56] },
      stud:    { syn: [66, 34], real: [62, 38] },
      tech:    { syn: [74, 26], real: [71, 29] },
      kirana:  { syn: [42, 58], real: [35, 65] },
      chennai: { syn: [55, 45], real: [52, 48] },
      rural:   { syn: [45, 55], real: [28, 72] },
    },
  },
  price: {
    title: 'Would you buy a 100 g pack at this price?', sub: 'share who would buy · 80% range',
    max: 100, ticks: [0, 25, 50, 75, 100], hw: 8, noun: 'price',
    prices: [49, 59, 69, 79],
    opts: [{ k: '₹49', t: '₹49' }, { k: '₹59', t: '₹59' }, { k: '₹69', t: '₹69' }, { k: '₹79', t: '₹79' }],
    data: {
      home:    { syn: [72, 64, 47, 30], real: [70, 62, 41, 24] },
      stud:    { syn: [61, 45, 29, 17], real: [64, 41, 22, 11] },
      tech:    { syn: [84, 80, 74, 62], real: [82, 77, 70, 52] },
      kirana:  { syn: [72, 62, 42, 24], real: [74, 60, 36, 18] },
      chennai: { syn: [77, 68, 52, 36], real: [76, 66, 45, 28] },
      rural:   { syn: [63, 49, 34, 21], real: [58, 32, 15, 7] },
    },
  },
};

/* persona quotes: l = language, p = option picked (null = an objection), g = English gloss */
const QUOTES = {
  ad: {
    home:    [{ l: 'Hindi', p: 'A', t: 'माँ के हाथ वाली लाइन सबसे अपनी लगती है।', g: 'The “mother’s hand” line feels the most like us.' },
              { l: 'Hindi', p: 'C', t: 'बिना झंझट वाली बात सही है, रोज़ का खाना जल्दी बनना चाहिए।', g: 'The “no fuss” point is right. Daily food has to be quick.' }],
    stud:    [{ l: 'English', p: 'C', t: '“Ghar ka khana bina jhanjhat” is literally hostel life. I’d buy that.' },
              { l: 'Marathi', p: 'D', t: 'स्टोन-ग्राउंड ऐकून जरा प्रीमियम वाटतं, पण किंमत जास्त असेल.', g: 'Stone-ground sounds a bit premium, but it’ll cost more.' }],
    tech:    [{ l: 'English', p: 'B', t: '“Nothing added” is what I actually check on the back of the pack.' },
              { l: 'English', p: 'D', t: 'Small batches sounds nice. I’d want to know where it’s made, though.' }],
    kirana:  [{ l: 'Hindi', p: 'A', t: 'ग्राहक माँ वाली बात पर भरोसा करते हैं, ये लाइन बिकेगी।', g: 'Customers trust the mother angle. This line will sell.' },
              { l: 'Hindi', p: 'B', t: 'मिलावट का डर सबको है, “कुछ नहीं मिलाया” सीधा काम करता है।', g: 'Everyone worries about adulteration. “Nothing added” works straight away.' }],
    chennai: [{ l: 'Tamil', p: 'B', t: 'எதுவும் சேர்க்கவில்லை என்றால் குழந்தைகளுக்கும் தைரியமாகக் கொடுக்கலாம்.', g: 'If nothing is added, I can give it to the kids without worry.' },
              { l: 'Tamil', p: 'D', t: 'கல்லில் அரைத்தது என்றால் பாட்டி வீட்டு மசாலா நினைவு வருகிறது.', g: 'Stone-ground reminds me of the masala at my grandmother’s house.' }],
    rural:   [{ l: 'Hindi', p: 'A', t: 'माँ के हाथ का स्वाद, यही तो चाहिए।', g: 'Mother’s cooking taste, that’s exactly what we want.' },
              { l: 'Hindi', p: null, t: 'पैकेट वाला मसाला कम लेते हैं, घर पर ही कूटते हैं।', g: 'We rarely buy packet masala. We pound it at home.' }],
  },
  concept: {
    home:    [{ l: 'Hindi', p: 'B', t: 'लाल डिब्बा दूर से दिखता है, और पीछे की रेसिपी काम की है।', g: 'The red box stands out from far away, and the recipe on the back is useful.' },
              { l: 'Hindi', p: 'A', t: 'खिड़की से मसाला दिख जाए तो भरोसा होता है।', g: 'If I can see the masala through the window, I trust it.' }],
    stud:    [{ l: 'English', p: 'A', t: 'The kraft pouch looks like a café brand. I’d post it, honestly.' },
              { l: 'Marathi', p: 'A', t: 'पाऊच हलकं आहे, हॉस्टेलमध्ये ठेवायला सोपं.', g: 'The pouch is light and easy to keep in the hostel.' }],
    tech:    [{ l: 'English', p: 'A', t: 'Window pouch. I want to see the colour of the chilli before I buy.' },
              { l: 'English', p: 'B', t: 'The box stacks better in the cupboard. Pouches always tip over.' }],
    kirana:  [{ l: 'Hindi', p: 'B', t: 'डिब्बा शेल्फ पर खड़ा रहता है, पाउच गिर जाते हैं।', g: 'The box stands up on the shelf. Pouches fall over.' },
              { l: 'Hindi', p: null, t: 'खिड़की वाले पाउच में नमी लगने का डर है।', g: 'With a window pouch I worry about moisture getting in.' }],
    chennai: [{ l: 'Tamil', p: 'A', t: 'சாளரம் வழியாக மசாலா தெரிந்தால் நம்பிக்கை வருகிறது.', g: 'Seeing the masala through the window gives me confidence.' },
              { l: 'English', p: 'B', t: 'A red box with a recipe on the back is how my mother bought masala.' }],
    rural:   [{ l: 'Hindi', p: 'B', t: 'लाल डिब्बा पहचान में आता है, वही लेंगे।', g: 'The red box is easy to recognise. We’ll take that one.' },
              { l: 'Hindi', p: null, t: 'कागज़ वाला पैकेट बरसात में खराब हो जाएगा।', g: 'The paper packet will spoil in the rains.' }],
  },
  price: {
    home:    [{ l: 'Hindi', p: '₹59', t: 'दाम ठीक है, पर पहले छोटा पैकेट ट्राय करूँगी।', g: 'The price is fine, but I’ll try a small pack first.' },
              { l: 'Hindi', p: null, t: '₹79 में तो लोकल ब्रांड के दो पैकेट आ जाते हैं।', g: 'For ₹79 I can get two packs of a local brand.' }],
    stud:    [{ l: 'Marathi', p: '₹49', t: 'कॉलेजमध्ये ₹79 कोण देणार? ₹49 असेल तर घेईन.', g: 'Who pays ₹79 in college? I’ll buy it at ₹49.' },
              { l: 'English', p: '₹49', t: 'If it’s ₹49 on a delivery app with an offer, sure.' }],
    tech:    [{ l: 'English', p: '₹69', t: '₹69 is fine if it actually tastes better. I don’t compare masala prices.' },
              { l: 'English', p: '₹79', t: 'Honestly, I wouldn’t notice the difference between 69 and 79.' }],
    kirana:  [{ l: 'Hindi', p: '₹59', t: 'मेरी दुकान पर ₹60 से ऊपर का मसाला धीरे बिकता है।', g: 'In my shop, masala above ₹60 sells slowly.' },
              { l: 'Hindi', p: null, t: 'मार्जिन कितना मिलेगा, वो पहले बताओ।', g: 'First tell me what margin I get.' }],
    chennai: [{ l: 'Tamil', p: '₹59', t: 'விலை கொஞ்சம் அதிகம், ஆனால் தரம் நன்றாக இருந்தால் வாங்குவேன்.', g: 'The price is a little high, but I’ll buy if the quality is good.' },
              { l: 'English', p: '₹69', t: '₹69 is okay for 100 grams if it lasts the month.' }],
    rural:   [{ l: 'Hindi', p: '₹49', t: 'पचास रुपये तक ठीक है, उससे ज़्यादा नहीं।', g: 'Up to fifty rupees is fine, not more.' },
              { l: 'Hindi', p: null, t: 'हाट में खुला मसाला सस्ता मिलता है।', g: 'Loose masala is cheaper at the weekly market.' }],
  },
};
const LANG = { Hindi: 'hi', Marathi: 'mr', Tamil: 'ta', English: 'en' };

/* ------------------------------------------------------------------ maths */
function concord(a, b) {          // pairwise rank agreement; a tie on one side counts half
  let c = 0, t = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    t++; const x = Math.sign(a[i] - a[j]), y = Math.sign(b[i] - b[j]);
    c += x === y ? 1 : (x === 0 || y === 0) ? .5 : 0;
  }
  return [c, t];
}
const argmax = a => a.reduce((m, v, i) => v > a[m] ? i : m, 0);
const decision = (S, v) => S.prices ? v.map((x, i) => x * S.prices[i]) : v;   // price ladders are judged on revenue

function compute(state) {
  const S = STUDIES[state.type];
  const segs = SEGMENTS.filter(s => state.segs.has(s.id));
  const N = sum(segs.map(s => s.n));
  const agg = key => S.opts.map((_, j) => sum(segs.map(s => s.n * S.data[s.id][key][j])) / N);
  const syn = agg('syn'), real = agg('real');
  const corr = syn.map((v, j) => v + .75 * (real[j] - v));
  const est = state.anchor ? corr : syn;

  const spread = sum(segs.map(s => s.n * s.spread)) / N;
  let between = 0;
  S.opts.forEach((_, j) => { between += sum(segs.map(s => s.n * (S.data[s.id].syn[j] - syn[j]) ** 2)) / N; });
  between = Math.sqrt(between / S.opts.length);
  const dis = clamp(.6 * spread + .4 * Math.min(1, between / 12), 0, 1);
  const sizeF = clamp(Math.sqrt(400 / N), .8, 1.6);
  const hw = S.hw * (.7 + dis) * sizeF * (state.anchor ? .5 : 1);

  const segRows = segs.map(s => {
    const d = S.data[s.id];
    const v = state.anchor ? d.syn.map((x, j) => x + .75 * (d.real[j] - x)) : d.syn;
    return { s, v, win: argmax(decision(S, v)) };
  });

  // accuracy of the raw panel against the real anchor sample, per segment, pooled
  let c = 0, t = 0, gap = 0;
  segs.forEach(s => {
    const d = S.data[s.id]; const [cc, tt] = concord(decision(S, d.syn), decision(S, d.real));
    c += cc; t += tt; gap += s.n * sum(d.syn.map((x, j) => Math.abs(x - d.real[j]))) / d.syn.length;
  });

  const realN = {}; let left = ANCHOR_N;
  segs.forEach((s, i) => { const n = i === segs.length - 1 ? left : Math.round(ANCHOR_N * s.n / N); realN[s.id] = n; left -= n; });

  return { S, segs, N, syn, real, corr, est, dis, hw, segRows, agree: t ? c / t : 1, gap: gap / N, realN };
}

/* ------------------------------------------------------------------ the study app */
function app() {
  const root = $('[data-app]'); if (!root) return;
  const state = { type: 'ad', segs: new Set(['home', 'stud', 'tech', 'chennai']), anchor: false, ran: false, running: false };
  const el = {
    segs: $('[data-segs]', root), segcount: $('[data-segcount]', root), anchor: $('[data-anchor]', root), run: $('[data-run]', root),
    runlabel: $('[data-runlabel]', root), status: $('[data-statustext]', root), dot: $('.live-dot', root), announce: $('[data-announce]', root),
    qtitle: $('[data-qtitle]', root), qsub: $('[data-qsub]', root), ranks: $('[data-ranks]', root), key: $('[data-key]', root), verdict: $('[data-verdict]', root),
    disbar: $$('[data-disbar] i', root), disval: $('[data-disval]', root), disnote: $('[data-disnote]', root),
    acc: $('[data-acc]', root), accval: $('[data-accval]', root), accnote: $('[data-accnote]', root),
    segtbl: $('[data-segtbl]', root), segsub: $('[data-segsub]', root), flag: $('[data-flag]', root),
    quotes: $('[data-quotes]', root), qcount: $('[data-qcount]', root),
  };
  let runTimer = 0;

  // segment chips
  el.segs.innerHTML = SEGMENTS.map(s => `<button class="seg" type="button" data-seg="${s.id}" aria-pressed="${state.segs.has(s.id)}">${esc(s.name)} <small>${esc(s.lang)}</small></button>`).join('');

  // chart key
  el.key.innerHTML = `<li><i class="k-est"></i>Estimate</li><li><i class="k-band"></i>80% range</li><li data-anchorkey hidden><i class="k-ghost"></i>Before correction</li><li data-anchorkey hidden><i class="k-real"></i>Real anchor sample</li>`;

  function buildRows() {
    const S = STUDIES[state.type];
    el.qtitle.textContent = S.title; el.qsub.textContent = S.sub;
    el.ranks.style.setProperty('--rows', S.opts.length);
    const n = S.ticks.length - 1;
    const axis = S.ticks.map((t, i) => `<span style="left:${i / n * 100}%">${t}%</span>`).join('');
    el.ranks.innerHTML = S.opts.map((o, j) => `
      <div class="rk" data-opt="${j}" style="--i:${j};--ticks:${n};--lo:0%;--hi:0%;--pt:0%;--ghost:0%;--rx:0%">
        <span class="rk__label">${S.prices ? '' : `<span class="opt" aria-hidden="true">${o.k}</span>`}<span class="txt">${S.prices ? `<b>${o.t}</b>` : `<span class="sr-only">${S.noun} ${o.k}: </span>${esc(o.t)}${o.g ? ` <span class="gloss">${esc(o.g)}</span>` : ''}`}</span></span>
        <div class="rk__track" aria-hidden="true"><i class="rk__bar"></i><i class="rk__band"></i><i class="rk__ghost"></i><i class="rk__real"></i><i class="rk__pt"></i></div>
        <span class="rk__val"><span data-v>–</span><small><span class="sr-only">range </span><span data-r></span></small></span>
      </div>`).join('') + `<div class="ranks__axis" aria-hidden="true"><div></div><div>${axis}</div><div></div></div>`;
    el.ranks.classList.add('is-pending');
    el.segtbl.innerHTML = '';
  }

  // jitter for the "answers still coming in" frames; seeded so it is the same every time
  const jit = rng(hash('jitter'));

  function draw(p = 1) {
    const r = compute(state), S = r.S;
    const wide = 1 + 1.8 * (1 - p);
    const order = S.prices ? S.opts.map((_, j) => j) : r.est.map((_, j) => j).sort((a, b) => r.est[b] - r.est[a]);
    const best = argmax(decision(S, r.est));
    const pct = v => `${clamp(v / S.max * 100, 0, 100)}%`;
    const ranges = r.est.map(v => {
      const shown = p < 1 ? v + (jit() - .5) * 14 * (1 - p) : v;
      return { v: shown, lo: Math.max(0, shown - r.hw * wide), hi: Math.min(S.max, shown + r.hw * wide) };
    });
    $$('.rk', el.ranks).forEach(row => {
      const j = +row.dataset.opt, g = ranges[j];
      row.style.setProperty('--i', order.indexOf(j));
      row.style.setProperty('--pt', pct(g.v)); row.style.setProperty('--lo', pct(g.lo)); row.style.setProperty('--hi', pct(g.hi));
      row.style.setProperty('--ghost', pct(r.syn[j])); row.style.setProperty('--rx', pct(r.real[j]));
      row.classList.toggle('is-top', p === 1 && j === best);
      $('[data-v]', row).textContent = `${Math.round(g.v)}%`;
      $('[data-r]', row).textContent = `${Math.round(g.lo)}–${Math.round(g.hi)}`;
    });
    el.ranks.classList.remove('is-pending');
    el.ranks.classList.toggle('is-anchor', state.anchor && p === 1);
    $$('[data-anchorkey]', el.key).forEach(k => { k.hidden = !state.anchor; });

    // verdict
    if (p < 1) el.verdict.textContent = '';
    else if (S.prices) {
      const drops = r.est.slice(1).map((v, i) => r.est[i] - v); const d = argmax(drops);
      el.verdict.textContent = `Best expected revenue at ${S.opts[best].k}. Most buyers drop off between ${S.opts[d].k} and ${S.opts[d + 1].k}.`;
    } else {
      const [a, b] = order; const ga = ranges[a], gb = ranges[b];
      el.verdict.textContent = ga.lo <= gb.hi
        ? `${cap(S.noun)} ${S.opts[a].k} leads, but its range overlaps ${S.noun} ${S.opts[b].k}. Test both with real people.`
        : `${cap(S.noun)} ${S.opts[a].k} leads clearly.`;
    }

    // disagreement
    const lvl = Math.max(1, Math.round(r.dis * 5));
    el.disbar.forEach((b, i) => b.classList.toggle('is-on', i < lvl));
    el.disval.textContent = r.dis < .4 ? 'Low' : r.dis < .55 ? 'Moderate' : 'High';
    const wins = {}; r.segRows.forEach(x => { (wins[x.win] ||= []).push(x.s.short); });
    const keys = Object.keys(wins);
    el.disnote.textContent = keys.length > 1
      ? (S.prices ? 'Best price differs: ' : 'Segments split: ') + keys.map(k => `${wins[k].join(', ')} → ${S.opts[k].k}`).join('; ') + '.'
      : `Every segment puts ${S.prices ? '' : S.noun + ' '}${S.opts[keys[0]].k} first, but personas within each segment still split.`;

    // accuracy
    el.acc.classList.toggle('is-on', state.anchor);
    el.accval.classList.toggle('is-score', state.anchor);
    if (state.anchor) {
      el.accval.innerHTML = `${Math.round(r.agree * 100)}% rank agreement`;
      el.accnote.innerHTML = `<span class="ex">Example</span>Synthetic vs real, before correction. Average gap ${r.gap.toFixed(1)} points.`;
    } else {
      el.accval.textContent = 'Needs the anchor sample';
      el.accnote.textContent = 'Turn on “Add real anchor sample” to compare the panel with real answers.';
    }

    // by segment
    el.segsub.textContent = state.anchor ? 'corrected with real answers' : 'synthetic answers';
    el.segtbl.innerHTML = `<thead><tr><th scope="col">Segment</th>${S.opts.map(o => `<th scope="col" class="n">${o.k}</th>`).join('')}<th scope="col">Confidence</th></tr></thead><tbody>${
      r.segRows.map(x => `<tr><th scope="row" class="seg-name">${esc(x.s.name)}<small>${x.s.n} personas${state.anchor ? ` · ${r.realN[x.s.id]} real` : ''}</small></th>${
        x.v.map((v, j) => `<td class="n${j === x.win ? ' is-max' : ''}" style="--a:${(v / S.max * .3).toFixed(3)}">${Math.round(v)}%</td>`).join('')
      }<td>${confChip(x.s.conf)}</td></tr>`).join('')}</tbody>`;
    const low = r.segs.filter(s => s.conf === 'low');
    el.flag.hidden = !low.length;
    if (low.length) el.flag.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-flag"/></svg><span><b>Low confidence: ${low.map(s => esc(s.short)).join(', ')}.</b> Synthetic answers for this group are known to be unreliable. We recommend real fieldwork here${state.anchor ? ', even with the anchor sample' : ''}.</span>`;
  }
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const confChip = c => c === 'low' ? '<span class="conf conf--low"><i></i>Low</span>' : c === 'mid' ? '<span class="conf conf--mid"><i></i>Medium</span>' : '<span class="conf"><i></i>High</span>';

  function quoteHTML(segId, q, idx) {
    const s = SEG[segId], R = rng(hash(state.type + segId + idx));
    const age = s.ages[0] + Math.floor(R() * (s.ages[1] - s.ages[0] + 1));
    const city = s.cities[Math.floor(R() * s.cities.length)];
    const S = STUDIES[state.type];
    const pick = q.p === null ? 'objection' : `picked ${S.prices ? q.p : q.p}`;
    return `<li class="is-new" data-seg="${segId}"><div class="q__who"><span class="q__syn">Synthetic</span><span>${age} · ${esc(city)}</span><span>${q.l}</span><span class="q__pick">${pick}</span></div>`
      + `<p class="q__text" lang="${LANG[q.l]}">${esc(q.t)}</p>${q.g ? `<p class="q__gloss">“${esc(q.g)}”</p>` : ''}</li>`;
  }
  function queue(ids) { const out = []; for (let i = 0; i < 2; i++) ids.forEach(id => out.push([id, QUOTES[state.type][id][i], i])); return out; }
  function countQuotes(N) { el.qcount.textContent = `${$$('li[data-seg]', el.quotes).length} of ${N} shown`; }

  function segCount() {
    const N = sum([...state.segs].map(id => SEG[id].n));
    el.segcount.classList.remove('is-warn');
    el.segcount.innerHTML = `<b>${N}</b> personas across ${state.segs.size} segment${state.segs.size > 1 ? 's' : ''}${state.anchor ? ` + <b>${ANCHOR_N}</b> real people` : ''}`;
    return N;
  }
  function setStatus(kind, html) {
    el.status.innerHTML = html;
    el.dot.classList.toggle('is-idle', kind === 'idle');
    el.dot.classList.toggle('is-real', kind === 'done' && state.anchor);
    el.dot.style.animation = kind === 'run' ? '' : 'none';
  }
  function doneStatus(N) { setStatus('done', `Done · <b>${N}</b> personas${state.anchor ? ` + <b>${ANCHOR_N}</b> real` : ''}`); }

  function reset() {
    clearInterval(runTimer); state.ran = false; state.running = false;
    buildRows();
    el.verdict.textContent = 'Not run yet. Press “Run study”.';
    el.disbar.forEach(b => b.classList.remove('is-on'));
    el.disval.textContent = '–'; el.disnote.textContent = 'Run the study to see this.';
    el.acc.classList.remove('is-on'); el.accval.classList.remove('is-score');
    el.accval.textContent = state.anchor ? 'Ready to compare' : 'Needs the anchor sample';
    el.accnote.textContent = state.anchor ? 'Run the study to score the panel against real answers.' : 'Turn on “Add real anchor sample” to compare the panel with real answers.';
    el.segsub.textContent = 'run the study to fill this'; el.flag.hidden = true;
    el.quotes.innerHTML = '<li class="empty">Run the study to hear from the panel.</li>'; el.qcount.textContent = '0 shown';
    el.run.disabled = false; el.runlabel.textContent = 'Run study';
    setStatus('idle', 'Panel ready · not run yet');
  }

  function run() {
    if (state.running) return;
    state.running = true; el.run.disabled = true; el.runlabel.textContent = 'Running…';
    const N = segCount();
    const items = queue([...state.segs]);
    el.quotes.innerHTML = '';
    el.announce.textContent = 'Running the study.';
    const finish = () => {
      clearInterval(runTimer); state.running = false; state.ran = true;
      draw(1); countQuotes(N); doneStatus(N);
      el.run.disabled = false; el.runlabel.textContent = 'Run again';
      el.announce.textContent = `Study done. ${el.verdict.textContent}`;
    };
    if (reduce.matches) {
      el.quotes.innerHTML = items.map(([id, q, i]) => quoteHTML(id, q, i)).reverse().join('');
      finish(); return;
    }
    let k = 0;
    const step = () => {
      const p = (k + 1) / items.length;
      const [id, q, i] = items[k];
      el.quotes.insertAdjacentHTML('afterbegin', quoteHTML(id, q, i));
      setStatus('run', `Running · <b>${Math.round(N * p)}</b> of ${N} answered`);
      if (p < 1) draw(p); countQuotes(N);
      if (++k >= items.length) finish();
    };
    step(); runTimer = setInterval(step, 300);
  }

  // events
  root.addEventListener('change', e => {
    if (e.target.name === 'study') { state.type = e.target.value; reset(); }
  });
  el.segs.addEventListener('click', e => {
    const b = e.target.closest('[data-seg]'); if (!b || state.running) return;
    const id = b.dataset.seg, on = state.segs.has(id);
    if (on && state.segs.size === 1) { el.segcount.classList.add('is-warn'); el.segcount.textContent = 'Keep at least one segment.'; return; }
    on ? state.segs.delete(id) : state.segs.add(id);
    b.setAttribute('aria-pressed', String(!on));
    const N = segCount();
    if (state.ran) {
      draw(1);
      $$('li.is-new', el.quotes).forEach(li => li.classList.remove('is-new'));
      if (on) $$(`li[data-seg="${id}"]`, el.quotes).forEach(li => li.remove());
      else queue([id]).reverse().forEach(([sid, q, i]) => el.quotes.insertAdjacentHTML('afterbegin', quoteHTML(sid, q, i)));
      countQuotes(N); doneStatus(N);
    }
  });
  el.anchor.addEventListener('click', () => {
    if (state.running) return;
    state.anchor = !state.anchor;
    el.anchor.setAttribute('aria-checked', String(state.anchor));
    const N = segCount();
    if (state.ran) { draw(1); doneStatus(N); el.announce.textContent = state.anchor ? `Anchor added. ${el.accval.textContent}, example data.` : 'Anchor removed. Showing synthetic answers only.'; }
    else reset();
  });
  el.run.addEventListener('click', run);

  // first state, then run once when the app first comes into view
  segCount(); reset();
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); if (!state.ran && !state.running) setTimeout(run, reduce.matches ? 0 : 500); } }, { threshold: .35 });
  io.observe(root);
}

/* ------------------------------------------------------------------ anchor section: before / after */
function correction() {
  const fig = $('[data-corr]'); if (!fig) return;
  const S = STUDIES.price, d = S.data.home;
  const corr = d.syn.map((v, j) => v + .75 * (d.real[j] - v));
  const pct = v => `${clamp(v, 0, 100)}%`;
  const axis = `<div class="mini__axis" aria-hidden="true">${[0, 25, 50, 75, 100].map(t => `<span style="left:${t}%">${t}</span>`).join('')}</div>`;
  const row = (j, after) => {
    const v = after ? corr[j] : d.syn[j], hw = after ? 4.5 : 9;
    return `<div class="mini__row" style="--d:${j};--pt:${pct(v)};--lo:${pct(v - hw)};--hi:${pct(v + hw)};--ghost:${pct(d.syn[j])};--rx:${pct(d.real[j])}">
      <span class="mini__p">${S.opts[j].k}</span>
      <div class="mini__track" aria-hidden="true"><i class="rk__band" style="width:calc(var(--hi) - var(--lo))"></i>${after ? '<i class="rk__ghost"></i><i class="rk__real"></i>' : ''}<i class="rk__pt"></i></div>
      <span class="mini__v">${Math.round(v)}%<span class="sr-only">, range ${Math.round(v - hw)} to ${Math.round(v + hw)}${after ? `, real sample ${d.real[j]}%` : ''}</span></span>
    </div>`;
  };
  $('[data-mini="before"]', fig).innerHTML = S.opts.map((_, j) => row(j, false)).join('') + axis;
  $('[data-mini="after"]', fig).innerHTML = S.opts.map((_, j) => row(j, true)).join('') + axis;
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { fig.classList.add('is-in'); io.disconnect(); } }, { threshold: .3 });
  io.observe(fig);
}

/* ------------------------------------------------------------------ accuracy record (example) */
const LEDGER = [
  { id: 'EX-01', cat: 'Masala',              q: 'Ad lines',      o: ['Line A', 'Line B', 'Line C', 'Line D'], pred: [34, 27, 22, 17], real: [31, 29, 24, 16] },
  { id: 'EX-02', cat: 'Hair oil',            q: 'Pack concepts', o: ['Pack 1', 'Pack 2', 'Pack 3'],          pred: [41, 33, 26],     real: [38, 35, 27] },
  { id: 'EX-03', cat: 'Instant noodles',     q: 'Price ladder',  o: ['₹15', '₹20', '₹25', '₹30'], prices: [15, 20, 25, 30], pred: [82, 71, 52, 30], real: [80, 64, 44, 26] },
  { id: 'EX-04', cat: 'Ready-to-cook curry', q: 'Product names', o: ['Name A', 'Name B', 'Name C', 'Name D'], pred: [30, 28, 24, 18], real: [26, 31, 25, 18] },
  { id: 'EX-05', cat: 'Detergent',           q: 'Ad lines',      o: ['Line A', 'Line B', 'Line C', 'Line D'], pred: [36, 26, 21, 17], real: [35, 24, 23, 18] },
  { id: 'EX-06', cat: 'Baby skincare',       q: 'Concepts',      o: ['Concept 1', 'Concept 2', 'Concept 3'], pred: [45, 32, 23],     real: [29, 40, 31] },
  { id: 'EX-07', cat: 'Snack bar',           q: 'Price ladder',  o: ['₹30', '₹40', '₹50', '₹60'], prices: [30, 40, 50, 60], pred: [74, 61, 43, 25], real: [72, 55, 34, 20] },
  { id: 'EX-08', cat: 'Tea',                 q: 'Pack concepts', o: ['Pack 1', 'Pack 2', 'Pack 3'],          pred: [39, 35, 26],     real: [37, 36, 27] },
  { id: 'EX-09', cat: 'Ghee',                q: 'Ad lines',      o: ['Line A', 'Line B', 'Line C', 'Line D'], pred: [29, 27, 25, 19], real: [27, 24, 30, 19] },
  { id: 'EX-10', cat: 'Face wash',           q: 'Product names', o: ['Name A', 'Name B', 'Name C'],          pred: [44, 31, 25],     real: [42, 30, 28] },
].map(s => {
  const m = v => s.prices ? v.map((x, i) => x * s.prices[i]) : v;
  const pw = argmax(m(s.pred)), rw = argmax(m(s.real)); const [c, t] = concord(m(s.pred), m(s.real));
  return { ...s, pw, rw, hit: pw === rw, agree: c / t };
});

function ledger() {
  const tbl = $('[data-ledger]'); if (!tbl) return;
  const hits = LEDGER.filter(s => s.hit).length;
  $('[data-ledgersum]').textContent = `${LEDGER.length} example studies · ${hits} hits · ${LEDGER.length - hits} misses`;
  tbl.insertAdjacentHTML('beforeend', `<thead><tr><th scope="col">Study</th><th scope="col">Category</th><th scope="col">Test</th><th scope="col">Panel picked</th><th scope="col">Real people picked</th><th scope="col">Rank agreement</th><th scope="col">Result</th></tr></thead><tbody>${
    LEDGER.map(s => `<tr data-study="${s.id}"><td class="id">${s.id}</td><td class="cat">${s.cat}</td><td class="q">${s.q}${s.prices ? '<span class="sr-only"> (judged on expected revenue)</span>' : ''}</td><td class="win pw">${s.o[s.pw]}</td><td class="win real rw">${s.o[s.rw]}</td>`
      + `<td class="ag"><span class="agree n"><span class="bar" aria-hidden="true"><i style="width:${Math.round(s.agree * 100)}%"></i></span>${Math.round(s.agree * 100)}%</span></td>`
      + `<td class="res">${s.hit ? '<span class="res-chip res-chip--hit"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>Hit</span>' : '<span class="res-chip res-chip--miss"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>Miss</span>'}</td></tr>`).join('')}</tbody>`);
}

function calibration() {
  const box = $('[data-calib]'); if (!box) return;
  const pts = LEDGER.flatMap(s => s.pred.map((p, j) => ({ id: s.id, hit: s.hit, label: `${s.id} ${s.cat}, ${s.o[j]}`, x: p, y: s.real[j] })));
  const gap = sum(pts.map(p => Math.abs(p.x - p.y))) / pts.length;
  $('[data-calibsum]').innerHTML = `<i style="background:rgba(143,216,255,.75)"></i>hit study <i style="background:rgba(255,61,90,.85)"></i>miss study · average gap ${gap.toFixed(1)} points across ${pts.length} options (example).`;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Example calibration chart: predicted versus real share for ${pts.length} options. Points sit close to the diagonal, average gap ${gap.toFixed(1)} points; the three missed studies sit furthest from it.`);
  Object.assign(svg.style, { position: 'absolute', inset: '8px 12px 0 4px', width: 'calc(100% - 16px)', height: 'calc(100% - 8px)' });
  box.append(svg);
  const draw = () => {
    const { width: w, height: h } = svg.getBoundingClientRect(); if (!w || !h) return;
    const ml = 44, mb = 38, mt = 10, mr = 10;
    const side = Math.max(120, Math.min(w - ml - mr, h - mt - mb));
    const x0 = ml + (w - ml - mr - side) / 2, y0 = mt, max = 100;
    const X = v => x0 + v / max * side, Y = v => y0 + side - v / max * side;
    const ticks = [0, 25, 50, 75, 100];
    let s = `<g class="grid">${ticks.map(t => `<line x1="${X(0)}" x2="${X(max)}" y1="${Y(t)}" y2="${Y(t)}"/><line y1="${Y(0)}" y2="${Y(max)}" x1="${X(t)}" x2="${X(t)}"/>`).join('')}</g>`;
    s += ticks.map(t => `<text x="${X(0) - 8}" y="${Y(t) + 4}" text-anchor="end">${t}</text><text x="${X(t)}" y="${Y(0) + 16}" text-anchor="middle">${t}</text>`).join('');
    s += `<text class="lbl" x="${X(50)}" y="${Y(0) + 33}" text-anchor="middle">Panel predicted, %</text>`;
    s += `<text class="lbl" transform="translate(${X(0) - 34} ${Y(50)}) rotate(-90)" text-anchor="middle">Real people, %</text>`;
    s += `<line class="diag" x1="${X(0)}" y1="${Y(0)}" x2="${X(max)}" y2="${Y(max)}"/>`;
    s += pts.map(p => `<circle class="pt${p.hit ? '' : ' is-miss'}" data-study="${p.id}" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4.5"><title>${esc(p.label)}: predicted ${p.x}%, real ${p.y}%</title></circle>`).join('');
    svg.innerHTML = s;
  };
  new ResizeObserver(draw).observe(box);
  // hovering a ledger row lights up that study's points
  const tbl = $('[data-ledger]');
  const hl = id => { box.classList.toggle('has-hl', !!id); $$('.pt', svg).forEach(c => c.classList.toggle('is-hl', c.dataset.study === id)); $$('tbody tr', tbl).forEach(r => r.classList.toggle('is-hl', r.dataset.study === id)); };
  tbl.addEventListener('pointerover', e => { const r = e.target.closest('tr[data-study]'); hl(r ? r.dataset.study : null); });
  tbl.addEventListener('pointerleave', () => hl(null));
}

/* ------------------------------------------------------------------ persona diagram wires */
function wires() {
  const flow = $('[data-flow]'), svg = $('[data-wires]'); if (!flow || !svg) return;
  let paths = [], raf = 0, visible = false;
  const draw = () => {
    if (getComputedStyle(svg).display === 'none') { svg.innerHTML = ''; paths = []; return; }
    const f = flow.getBoundingClientRect(), c = $('[data-node=core]', flow).getBoundingClientRect();
    const cy = c.top + c.height / 2 - f.top;
    let html = '';
    $$('[data-node=in]', flow).forEach(n => {
      const r = n.getBoundingClientRect(), x1 = r.right - f.left, y1 = r.top + r.height / 2 - f.top, x2 = c.left - f.left, y2 = cy + (y1 - cy) * .3, mx = (x1 + x2) / 2;
      html += `<path d="M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}"/>`;
    });
    $$('[data-node=out]', flow).forEach(n => {
      const r = n.getBoundingClientRect(), x2 = r.left - f.left, y2 = r.top + r.height / 2 - f.top, x1 = c.right - f.left, y1 = cy + (y2 - cy) * .3, mx = (x1 + x2) / 2;
      html += `<path d="M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}"/>`;
    });
    svg.setAttribute('viewBox', `0 0 ${f.width} ${f.height}`);
    svg.innerHTML = html + $$('[data-node=in], [data-node=out]', flow).map(() => '<circle r="2.2"/>').join('');
    const ps = $$('path', svg), cs = $$('circle', svg);
    paths = ps.map((p, i) => ({ p, c: cs[i], len: p.getTotalLength(), ph: (i * .37) % 1, out: i >= $$('[data-node=in]', flow).length }));
    tick(performance.now());
  };
  const tick = t => {
    paths.forEach(({ p, c, len, ph, out }) => {
      const u = reduce.matches ? .5 : ((t / 2600 + ph) % 1);
      const pt = p.getPointAtLength(u * len);
      c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y);
      c.setAttribute('opacity', reduce.matches ? .8 : (Math.sin(u * Math.PI) * (out ? .9 : .7)).toFixed(2));
    });
  };
  const loop = t => { tick(t); if (visible && !reduce.matches) raf = requestAnimationFrame(loop); };
  new ResizeObserver(draw).observe(flow);
  document.fonts?.ready.then(draw);
  new IntersectionObserver(es => {
    visible = es.some(e => e.isIntersecting); cancelAnimationFrame(raf);
    if (visible && !reduce.matches) raf = requestAnimationFrame(loop);
  }).observe(flow);
}

/* ------------------------------------------------------------------ blind backtest (example) */
const signed = (v, d = 0) => { const r = +Math.abs(v).toFixed(d); return r === 0 ? (0).toFixed(d) : `${v < 0 ? '−' : '+'}${r.toFixed(d)}`; };

function backtest() {
  const box = $('[data-btrows]'); if (!box) return;
  const ROWS = [
    { what: 'Price up 8% on the 200 g pack', when: 'March · revenue over 6 weeks', lo: -2, exp: 2, hi: 6, act: 3.1 },
    { what: 'Diwali offer, 20% off', when: 'October · orders vs a normal month', lo: 18, exp: 26, hi: 34, act: 31 },
    { what: 'Free delivery moved from ₹499 to ₹599', when: 'June · average order value', lo: 3, exp: 6, hi: 9, act: 11.5 },
  ];
  const min = -10, max = 40, X = v => `${(v - min) / (max - min) * 100}%`;
  box.innerHTML = ROWS.map(r => {
    const inside = r.act >= r.lo && r.act <= r.hi;
    return `<div class="bt__row">
      <div class="bt__what"><b>${esc(r.what)}</b><span>${esc(r.when)}</span></div>
      <div class="bt__track" aria-hidden="true" style="--zero:${X(0)};--lo:${X(r.lo)};--hi:${X(r.hi)};--pt:${X(r.exp)};--rx:${X(r.act)}"><i class="zero"></i><i class="rk__band"></i><i class="rk__pt"></i><i class="rk__real"></i></div>
      <div class="bt__res"><span>predicted ${signed(r.lo)} to ${signed(r.hi)}%</span><b>actual ${signed(r.act, 1)}%</b>${inside ? '<span class="res-chip res-chip--hit"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>In range</span>' : '<span class="res-chip res-chip--miss"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg>Missed</span>'}</div>
    </div>`;
  }).join('') + `<div class="bt__axiswrap" aria-hidden="true"><div></div><div class="bt__axis">${[-10, 0, 10, 20, 30, 40].map(t => `<span style="left:${X(t)}">${t > 0 ? '+' : ''}${t}%</span>`).join('')}</div><div></div></div>`;
  const hits = ROWS.filter(r => r.act >= r.lo && r.act <= r.hi).length;
  $('[data-btsum]').textContent = `${hits} of ${ROWS.length} actual results landed inside the predicted range. The miss: the panel underestimated how much people add to their basket to reach free delivery, so delivery thresholds get a wider range from now on.`;
}

/* ------------------------------------------------------------------ what-if simulator (example model) */
function simulator() {
  const root = $('[data-sim]'); if (!root) return;
  const SEGS = [
    { name: 'Loyal repeat buyers', rev: .45, cust: .25, el: -.6, lift: .3, bundle: .06, churn: .08, a: 1.2 },
    { name: 'Occasional buyers',   rev: .35, cust: .40, el: -1.4, lift: .8, bundle: .03, churn: .22, a: 2.2 },
    { name: 'New customers',       rev: .20, cust: .35, el: -2.1, lift: 1.2, bundle: -.01, churn: .35, a: 2.8 },
  ];
  const FESTIVE = .33, COST = .6, BASE_MARGIN = (1 - COST) * 100;
  const price = $('[data-lever=price]', root), disc = $('[data-lever=disc]', root);
  const metrics = $('[data-simmetrics]', root), tbl = $('[data-simtbl]', root), flag = $('[data-simflag]', root);

  const draw = () => {
    const p = +price.value / 100, d = +disc.value / 100, bundle = $('input[name=sim-pack]:checked', root).value === 'bundle';
    $('[data-out=price]', root).textContent = `${signed(+price.value)}%`;
    $('[data-out=disc]', root).textContent = d ? `${disc.value}% off` : 'none';
    let P = (1 + p) * (1 - d * FESTIVE); if (bundle) P *= .95;
    const outside = p > .12 || p < -.05 || d > .2;
    const widen = outside ? 1.8 : 1;
    const rows = SEGS.map(s => {
      const v = s.el * (P - 1) + d * FESTIVE * s.lift + (bundle ? s.bundle : 0);
      const rev = (P * (1 + v) - 1) * 100;
      const churn = s.churn * (1 + s.a * p) * (1 - .5 * d * FESTIVE) * (bundle ? .95 : 1);
      const hw = (1.5 + .25 * Math.abs(rev) + .12 * Math.abs(p * 100) + .1 * d * 100) * widen;
      return { s, rev, hw, churn: (churn - s.churn) * 100 };
    });
    const rev = sum(rows.map(r => r.s.rev * r.rev)), revHw = sum(rows.map(r => r.s.rev * r.hw)) * .8;
    const margin = ((P - COST) / P) * 100 - BASE_MARGIN, marHw = (.6 + .05 * Math.abs(p * 100) + .05 * d * 100) * widen;
    const churn = sum(rows.map(r => r.s.cust * r.churn)), chHw = (.4 + .08 * Math.abs(p * 100) + .03 * d * 100) * widen;
    const M = [
      { k: 'Revenue change', v: rev, hw: revHw, unit: '%', scale: 20, good: 1 },
      { k: 'Gross margin', v: margin, hw: marHw, unit: ' pts', scale: 15, good: 1 },
      { k: 'Customers lost in 90 days', v: churn, hw: chHw, unit: ' pts', scale: 10, good: -1 },
    ];
    metrics.innerHTML = M.map(m => {
      const X = v => `${clamp(50 + v / m.scale * 50, 0, 100)}%`;
      const tone = Math.abs(m.v) < .3 ? '' : (m.v * m.good > 0 ? ' is-good' : ' is-bad');
      return `<div class="metric"><span class="metric__k">${m.k}</span><b class="metric__v${tone}">${signed(m.v, 1)}${m.unit}</b>
        <div class="metric__bar" aria-hidden="true" style="--lo:${X(m.v - m.hw)};--hi:${X(m.v + m.hw)};--pt:${X(m.v)}"><i class="zero"></i><i class="rk__band"></i><i class="rk__pt"></i></div>
        <span class="metric__r">downside <b>${signed(m.good > 0 ? m.v - m.hw : m.v + m.hw, 1)}</b> · best <b>${signed(m.good > 0 ? m.v + m.hw : m.v - m.hw, 1)}</b></span></div>`;
    }).join('');
    const cls = (v, good) => Math.abs(v) < .3 ? '' : (v * good > 0 ? 'is-good' : 'is-bad');
    tbl.innerHTML = `<caption class="sr-only">Expected change by customer segment, example data</caption><thead><tr><th scope="col">Segment</th><th scope="col" class="n">Share of revenue</th><th scope="col" class="n">Revenue change</th><th scope="col" class="n">Customers lost</th></tr></thead><tbody>${
      rows.map(r => `<tr><th scope="row">${r.s.name}</th><td class="n">${Math.round(r.s.rev * 100)}%</td><td class="n ${cls(r.rev, 1)}">${signed(r.rev, 1)}%<small>${signed(r.rev - r.hw, 0)} to ${signed(r.rev + r.hw, 0)}</small></td><td class="n ${cls(r.churn, -1)}">${signed(r.churn, 1)} pts</td></tr>`).join('')}</tbody>`;
    flag.hidden = !outside;
  };
  root.addEventListener('input', draw);
  root.addEventListener('change', draw);
  draw();
}

/* ------------------------------------------------------------------ boot */
$$('[data-year]').forEach(n => { n.textContent = new Date().getFullYear(); });
app(); correction(); backtest(); ledger(); calibration(); simulator(); wires();
