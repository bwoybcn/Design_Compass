/* Shared data layer for the AI-and-assessment book tools (Design compass, Stress-test studio).
   Loads data/book.json + data/points.json and builds indexes. No AI, no globals beyond window.CompassData.
   Usage: CompassData.load(base, onProgress).then(db => { db.points, db.byId, db.chapter(n), db.search(q) }) */
(function () {
  const LENS = {
    pedagogic: { label: 'Pedagogic', blurb: 'How students learn: teaching, feedback, curriculum and design.' },
    technical: { label: 'Technical', blurb: 'How GenAI, detection, data and tools actually work.' },
    philosophical: { label: 'Philosophical', blurb: 'What originality, knowledge and assessment are for.' },
    practical: { label: 'Practical', blurb: 'Policy, process, workload and what to do on Monday.' }
  };
  const AUDIENCE = {
    'educators': 'Educators', 'learning-designers': 'Learning designers', 'leaders-policy': 'Leaders and policy',
    'quality-assurance': 'Quality assurance', 'researchers': 'Researchers', 'students': 'Students'
  };
  const TYPES = {
    argument: 'Argument', critique: 'Critique', recommendation: 'Recommendation', finding: 'Finding',
    example: 'Example', definition: 'Definition', question: 'Question'
  };
  const TAG_FIX = { 'ai-literacy': 'AI literacy', 'critical-ai': 'Critical AI', 'ai-shaming': 'AI shaming' };
  const tagLabel = t => TAG_FIX[t] || (t.charAt(0).toUpperCase() + t.slice(1)).replace(/-/g, ' ');

  async function fetchText(url, onProgress, label) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(label + ' did not load (' + r.status + ')');
    if (!r.body || !r.body.getReader) return r.text();
    const reader = r.body.getReader(); const chunks = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      onProgress && onProgress(label, got);
    }
    const all = new Uint8Array(got); let o = 0;
    for (const c of chunks) { all.set(c, o); o += c.length; }
    return new TextDecoder().decode(all);
  }

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  async function load(base, onProgress) {
    base = base || 'data/';
    const [bookTxt, ptsTxt] = await Promise.all([
      fetchText(base + 'book.json', onProgress, 'book'),
      fetchText(base + 'points.json', onProgress, 'points')
    ]);
    const book = JSON.parse(bookTxt), points = JSON.parse(ptsTxt);
    const chapters = new Map(book.chapters.map(c => [c.chapter_number, c]));
    const byId = new Map();
    const tagCount = new Map();
    points.forEach((p, i) => {
      p.order = i;
      byId.set(p.id, p);
      const ch = chapters.get(p.chapter_number) || {};
      p.authors = ch.authors || [];
      p.lenses = [p.category].concat(p.secondary_categories || []);
      p._text = norm([p.title, p.summary, p.explanation, p.actionable, p.chapter_title, p.chapter_section,
        p.authors.join(' '), (p.tags || []).join(' ').replace(/-/g, ' '), (p.examples || []).join(' '),
        (p.quotes || []).map(q => q.text).join(' '), (p.cited_sources || []).join(' ')].join(' \u0001 '));
      p._title = norm(p.title + ' ' + p.summary);
      (p.tags || []).forEach(t => tagCount.set(t, (tagCount.get(t) || 0) + 1));
    });
    const tags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ tag: t, n, label: tagLabel(t) }));

    /* Search: every word must appear; title/summary hits rank higher. Returns [{p, score}] */
    function search(q, list) {
      list = list || points;
      const words = norm(q).split(/[^a-z0-9]+/).filter(w => w.length > 1);
      if (!words.length) return list.map(p => ({ p, score: 0 }));
      const out = [];
      for (const p of list) {
        let score = 0, ok = true;
        for (const w of words) {
          if (!p._text.includes(w)) { ok = false; break; }
          score += p._title.includes(w) ? 3 : 1;
        }
        if (ok) out.push({ p, score });
      }
      return out;
    }

    /* Short ids for links: ch01-p03 -> 0103 */
    const shortId = id => id.replace(/^ch(\d+)-p(\d+)$/, '$1$2');
    const fromShort = s => { const m = /^(\d{2})(\d{2})$/.exec(s); return m ? 'ch' + m[1] + '-p' + m[2] : null; };

    /* A plain-text citation for a point, for briefs and later for the studio's rationale */
    function cite(p) {
      const pages = (p.pages || []).length ? ' p. ' + p.pages.join(', ') : '';
      return p.authors.join(', ') + ', "' + p.chapter_title + '" (Ch. ' + p.chapter_number + ')' + pages;
    }

    return {
      book, sections: book.sections, chapters, chapter: n => chapters.get(n), points, byId, tags,
      search, shortId, fromShort, cite, LENS, AUDIENCE, TYPES, tagLabel
    };
  }

  window.CompassData = { load, LENS, AUDIENCE, TYPES, tagLabel };
})();
