/* Postpartum Fathers site search. Runs only in the browser, sends nothing anywhere.
   The word list it searches is /search-index.js (English) or /es/search-index.js (Spanish),
   made by tools/build_search.py. With JavaScript off the search box stays hidden. */
(function () {
  var D = window.PF_SEARCH, box = document.querySelector('.site-search');
  if (!D || !box) return;
  var input = box.querySelector('input'), out = box.querySelector('.search-out'), status = box.querySelector('.search-status'), form = box.querySelector('form');

  function norm(s) {
    return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  var STOP = {}, WEAK = {};
  D.stop.split(' ').forEach(function (w) { STOP[w] = 1; });
  D.weak.split(' ').forEach(function (w) { WEAK[w] = 1; });

  // Each page gets a map of word -> weight (title 3, plain-word list 2.5, description 1)
  var items = D.items.map(function (it) {
    var words = {}, phrases = it.k.split('|').map(norm).filter(Boolean);
    function add(text, w) { norm(text).split(' ').forEach(function (x) { if (x && !(words[x] >= w)) words[x] = w; }); }
    add(it.h + ' ' + it.g, 1); add(phrases.join(' '), 2.5); add(it.t, 3);
    return { it: it, words: words, phrases: phrases, title: norm(it.t) };
  });

  // Edit distance that counts a swapped pair of letters as one typo
  function dist(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) { d[0][j] = j; }
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  var KNOWN = {};                               // words that really appear on the site are never treated as typos
  items.forEach(function (x) { for (var w in x.words) KNOWN[w] = 1; });
  function wordMatch(q, w) {
    if (q === w) return 1;
    if (q.length >= 3 && w.indexOf(q) === 0) return 0.85;          // still typing: "slee" -> sleep
    if (w.length >= 4 && q.indexOf(w) === 0) return 0.75;          // "sleeping" -> sleep
    if (q.length >= 4 && Math.abs(q.length - w.length) <= 2 && (q.length >= 6 || q[0] === w[0]) && !KNOWN[q]) { // typos: "insomnai", "anxeity"
      var t = dist(q, w);
      if (t <= (q.length >= 7 ? 2 : 1)) return 0.6;
    }
    return 0;
  }
  function has(hay, needle) { return (' ' + hay + ' ').indexOf(' ' + needle + ' ') >= 0; }

  // Every word in each page's text (search-body.js), loaded the first time someone searches.
  // A word found only there counts less than one in a title or the plain-word list.
  var BODY = null, BODYW = null, bodyAsked = false;
  function loadBody() {
    if (bodyAsked || !D.body) return; bodyAsked = true;
    var sc = document.createElement('script'); sc.src = D.body; sc.async = true;
    sc.onload = function () {
      var B = window.PF_BODY; if (!B) return;
      var ws = B.w.split(' '), ps = B.p.split(' '); BODY = {}; BODYW = ws;
      ws.forEach(function (w, i) { KNOWN[w] = 1; BODY[w] = ps[i].split('.').map(function (n) { return parseInt(n, 36); }); });
      if (input.value) run();
    };
    document.head.appendChild(sc);
  }
  var bodyCache = {};
  function bodyHits(q) {                       // item numbers whose text has this word (or a close form of it)
    if (!BODY || q.length < 3) return {};
    if (bodyCache[q]) return bodyCache[q];
    var out = {};
    function add(w, m) { (BODY[w] || []).forEach(function (i) { if (!(out[i] >= m)) out[i] = m; }); }
    add(q, 1);
    [q + 's', q + 'es', q.replace(/e?s$/, ''), q.replace(/ing$/, ''), q.replace(/ing$/, 'e')].forEach(function (w) { if (w !== q) add(w, 0.9); });
    if (q.length >= 4) BODYW.forEach(function (w) {
      if (w.length > q.length && w.indexOf(q) === 0) add(w, 0.75);                    // "exhaus" -> exhausted
      else if (q.length >= 6 && w[0] === q[0] && Math.abs(q.length - w.length) <= 1 && dist(q, w) <= 1) add(w, 0.5);
    });
    return (bodyCache[q] = out);
  }

  function score(x, qn, toks, idx) {
    var s = 0, hit = 0;
    if (qn === x.title) s += 30;                                         // typed the guide's exact name
    x.phrases.forEach(function (p) {
      if (p.length >= 3 && has(qn, p)) s += 10 + p.split(' ').length * 2;     // "i cant sleep at night" holds "cant sleep"
      else if (qn.length >= 3 && p.indexOf(qn) === 0) s += 7;                  // typing the start of a phrase
      else if (qn.length >= 4 && (' ' + p).indexOf(' ' + qn) > 0) s += 4;   // a later word in the phrase starts with it
    });
    if (qn.length >= 3 && x.title.indexOf(qn) >= 0) s += 8;
    toks.forEach(function (q) {
      var best = 0;
      for (var w in x.words) { var m = wordMatch(q, w) * x.words[w]; if (m > best) best = m; }
      var b = bodyHits(q)[idx] || 0;
      if (b > best) best = b;
      if (best) { hit++; s += best * (WEAK[q] ? 0.3 : 1); }
    });
    if (toks.length > 1) s += 4 * hit / toks.length;
    return s;
  }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function html(s) { var d = el('div'); d.innerHTML = s; return d; }

  // Screen readers hear only this short line (the count, or the crisis line), not the whole list.
  function say(s) { if (status) status.textContent = s; }

  var hits = [];
  function run() {
    var qn = norm(input.value);
    out.innerHTML = ''; hits = []; var urgent = '';
    if (qn.length < 2) { say(''); return; }
    var all = qn.split(' '), toks = all.filter(function (t) { return !STOP[t]; });
    if (!toks.length) toks = all;
    if (new RegExp(D.crisisWords).test(qn)) { var c = html(D.crisis); out.appendChild(c); urgent = c.textContent.trim() + ' '; }
    var ranked = items.map(function (x, i) { return { x: x, s: score(x, qn, toks, i) }; })
      .filter(function (r) { return r.s > 0; }).sort(function (a, b) { return b.s - a.s; });
    var top = ranked.length ? ranked[0].s : 0;
    hits = ranked.filter(function (r) { return r.s >= Math.max(0.95, top * 0.4); }).slice(0, 6);
    if (!hits.length) { out.appendChild(html(D.fallback)); say(urgent + (D.none || '')); return; }
    var list = el('ul', 'search-hits');
    hits.forEach(function (r) {
      var li = el('li'), a = el('a', 'search-hit');
      a.href = r.x.it.u; a.appendChild(el('strong', '', r.x.it.t)); a.appendChild(el('span', '', r.x.it.h));
      li.appendChild(a); list.appendChild(li);
    });
    var count = hits.length === 1 ? D.one : D.many.replace('N', hits.length);
    out.appendChild(el('p', 'search-count', count));
    say(urgent + count);
    out.appendChild(list);
    out.appendChild(html(D.more));
  }

  var timer;
  input.addEventListener('focus', loadBody);
  input.addEventListener('input', function () { loadBody(); clearTimeout(timer); timer = setTimeout(run, 120); });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault(); clearTimeout(timer); run();
    if (hits.length) window.location.href = hits[0].x.it.u;
  });
  box.hidden = false;

  // Words sent from the search box in the Menu arrive as guides.html#q=words.
  // The part after # never leaves the phone; it is read here and searched like typing.
  function fromMenu() {
    var m = location.hash.match(/^#q=(.*)$/), q;
    if (!m) return;
    try { q = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (err) { return; }
    input.value = q; loadBody(); run();
    var nav = document.getElementById('nav'), btn = document.querySelector('.menu-btn');
    if (nav && nav.classList.contains('open')) { nav.classList.remove('open'); if (btn) btn.setAttribute('aria-expanded', 'false'); }
    box.scrollIntoView({ block: 'start' });
  }
  fromMenu();
  window.addEventListener('hashchange', fromMenu);
})();
