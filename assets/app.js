/* Design compass: explorer, chapters, conversation board.
   Optional AI hook, not built: define before this script
     window.CompassAI = { available: () => true, explain: async (point, context) => 'text' }
   and an "Explain this for my context" button appears in each point. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const AI = () => (window.CompassAI && typeof window.CompassAI.available === 'function' && window.CompassAI.available()) ? window.CompassAI : null;
const LK = ['pedagogic','technical','philosophical','practical'];
const LC = {pedagogic:'ped',technical:'tec',philosophical:'phi',practical:'pra'};
const ANG = {pedagogic:-90, technical:0, philosophical:90, practical:180};
const PAGE = 30;
const PRESETS = [
 {l:'A take-home essay', tags:['process-over-product','authorship','validity','authentic-assessment']},
 {l:'Adding a viva or oral', tags:['oral-assessment','interactive-orals','student-voice']},
 {l:'Moving beyond detection', tags:['detection','assessment-security','two-lane-approach','cheating']},
 {l:'Programme-level change', tags:['programmatic-assessment','institutional-change','workload']},
 {l:'Attribution and originality', tags:['attribution','originality','postplagiarism']},
 {l:'Feedback and judgement', tags:['feedback','evaluative-judgement','self-regulation','feedback-literacy']},
 {l:'Equity and inclusion', tags:['equity','inclusion','wellbeing']},
 {l:'Supporting colleagues', tags:['learning-designers','third-space','staff-development']}
];
const TITLES = {explore:'Design compass', chapters:'Chapters · Design compass', board:'Conversation board · Design compass', guide:'Guide · Design compass'};

const S = {lens:new Set(), type:new Set(), aud:new Set(), tag:new Set(), ch:'', q:'', prac:false, quote:false, sec:false, sort:'rel', limit:PAGE, allTags:false, tagq:''};
let DB = null, board = {items:[], context:''}, preview = null, undo = null, list = [], view = 'explore', lastLens = null, booted = false;

const store = {
 get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e) { return null; } },
 set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e) {} }
};
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- helpers ---------- */
const words = () => S.q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').split(/[^a-z0-9]+/).filter(w => w.length > 1);
function hl(text){
 const e = esc(text), w = words();
 if (!w.length) return e;
 return e.replace(new RegExp('(' + w.join('|') + ')', 'gi'), '<mark>$1</mark>');
}
function pagesTxt(p){ const g = p.pages || []; if (!g.length) return ''; const a = Math.min(...g), b = Math.max(...g); return a === b ? 'p. ' + a : 'pp. ' + a + '–' + b; }
function authorsShort(a){ return a.length > 2 ? a[0].split(' ').pop() + ' et al.' : a.map(x => x.split(' ').pop()).join(' and '); }
function lensTag(l){ return `<span class="lens" style="color:var(--${LC[l]}-t)"><i style="background:var(--${LC[l]})"></i>${esc(DB.LENS[l].label)}</span>`; }
const chName = n => n === 0 ? 'Introduction' : 'Chapter ' + n;
function toast(msg, undoFn){
 $('tmsg').textContent = msg; undo = undoFn || null; $('tundo').hidden = !undoFn; $('toast').classList.add('on');
 clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 6000);
}
async function copyText(text, ok){
 try { await navigator.clipboard.writeText(text); toast(ok); }
 catch(e){
  const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly',''); ta.style.position='fixed'; ta.style.opacity='0';
  document.body.appendChild(ta); ta.select();
  let done = false; try { done = document.execCommand('copy'); } catch(_) {}
  ta.remove(); toast(done ? ok : 'Copying was blocked by the browser');
 }
}
const b64e = s => { const b = new TextEncoder().encode(s); let t=''; b.forEach(x => t += String.fromCharCode(x)); return btoa(t).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const b64d = s => { const t = atob(s.replace(/-/g,'+').replace(/_/g,'/')); return new TextDecoder().decode(Uint8Array.from(t, c => c.charCodeAt(0))); };

/* ---------- filtering ---------- */
function filter(skip){
 let L = DB.points;
 if (S.q && skip !== 'q') L = DB.search(S.q, L).map(r => (r.p._score = r.score, r.p));
 return L.filter(p =>
  (skip==='lens' || !S.lens.size || (S.sec ? p.lenses.some(l => S.lens.has(l)) : S.lens.has(p.category))) &&
  (skip==='type' || !S.type.size || S.type.has(p.point_type)) &&
  (skip==='aud' || !S.aud.size || p.audience.some(a => S.aud.has(a))) &&
  (skip==='tag' || !S.tag.size || p.tags.some(t => S.tag.has(t))) &&
  (skip==='ch' || S.ch === '' || p.chapter_number === +S.ch) &&
  (!S.prac || p.actionable) && (!S.quote || p.quotes.length));
}
const countBy = (L, fn) => { const m = new Map(); for (const p of L) for (const k of fn(p)) m.set(k, (m.get(k)||0) + 1); return m; };
function sortList(L){
 if (S.sort === 'rel'){
  L.forEach(p => p._rank = (S.q ? p._score||0 : 0) + (S.tag.size ? 2 * p.tags.filter(t => S.tag.has(t)).length : 0) + (p.actionable ? .5 : 0) + (p.quotes.length ? .25 : 0));
  L.sort((a,b) => b._rank - a._rank || a.order - b.order);
 } else if (S.sort === 'lens') L.sort((a,b) => LK.indexOf(a.category) - LK.indexOf(b.category) || a.order - b.order);
 else L.sort((a,b) => a.order - b.order);
 return L;
}

/* ---------- URL state for explore ---------- */
function stateToQuery(){
 const u = new URLSearchParams();
 if (S.q) u.set('q', S.q);
 [['lens',S.lens],['type',S.type],['aud',S.aud],['tag',S.tag]].forEach(([k,s]) => s.size && u.set(k, [...s].join(',')));
 if (S.ch !== '') u.set('ch', S.ch);
 if (S.prac) u.set('prac','1'); if (S.quote) u.set('quote','1'); if (S.sec) u.set('sec','1');
 if (S.sort !== 'rel') u.set('sort', S.sort);
 return u.toString();
}
function queryToState(q){
 const u = new URLSearchParams(q), set = k => new Set((u.get(k)||'').split(',').filter(Boolean));
 S.q = u.get('q') || ''; S.lens = new Set([...set('lens')].filter(l => LK.includes(l)));
 S.type = new Set([...set('type')].filter(t => DB.TYPES[t])); S.aud = new Set([...set('aud')].filter(a => DB.AUDIENCE[a]));
 S.tag = new Set([...set('tag')].filter(t => DB.tags.some(x => x.tag === t)));
 S.ch = u.has('ch') && DB.chapter(+u.get('ch')) ? String(+u.get('ch')) : '';
 S.prac = u.get('prac') === '1'; S.quote = u.get('quote') === '1'; S.sec = u.get('sec') === '1';
 S.sort = ['rel','book','lens'].includes(u.get('sort')) ? u.get('sort') : 'rel';
}
function saveFilters(){
 store.set('compass-filters-v2', stateToQuery());
 if (view === 'explore' && !$('pd').open && !location.hash.startsWith('#point/')){ const q = stateToQuery(); history.replaceState(null, '', '#explore' + (q ? '?' + q : '')); }
}

/* ---------- compass ---------- */
function wedge(a0,a1,r0,r1){
 const P = (a,r) => [(r*Math.cos(a*Math.PI/180)).toFixed(1), (r*Math.sin(a*Math.PI/180)).toFixed(1)];
 const [x0,y0] = P(a0,r1), [x1,y1] = P(a1,r1), [x2,y2] = P(a1,r0), [x3,y3] = P(a0,r0);
 return `M${x0},${y0}A${r1},${r1} 0 0 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 0 0 ${x3},${y3}Z`;
}
const TICKS = Array.from({length:72}, (_,i) => { const a = i*5*Math.PI/180, r1 = i%18===0 ? 166 : i%2 ? 184 : 178;
 return `<line x1="${(191*Math.cos(a)).toFixed(1)}" y1="${(191*Math.sin(a)).toFixed(1)}" x2="${(r1*Math.cos(a)).toFixed(1)}" y2="${(r1*Math.sin(a)).toFixed(1)}" stroke="#5a6296" stroke-width="${i%18===0?3:1.4}"/>`; }).join('');
function drawCompass(lc, total){
 const any = S.lens.size > 0;
 const w = LK.map(l => { const a = ANG[l], on = S.lens.has(l), m = a*Math.PI/180, lx = 116*Math.cos(m), ly = 116*Math.sin(m);
  return `<g class="w" data-lens="${l}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${DB.LENS[l].label} lens, ${lc.get(l)||0} points">
   <path class="ring" d="${wedge(a-44,a+44,62,164)}" fill="var(--${LC[l]})" stroke="transparent" style="opacity:${!any||on?1:.32}"/>
   <text x="${lx.toFixed(1)}" y="${(ly-5).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="${l==='philosophical'?17:19}" font-weight="800">${DB.LENS[l].label}</text>
   <text x="${lx.toFixed(1)}" y="${(ly+17).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="16" opacity=".92">${lc.get(l)||0}</text></g>`; }).join('');
 const tgt = lastLens && S.lens.has(lastLens) ? ANG[lastLens] + 90 : (S.lens.size ? ANG[[...S.lens][0]] + 90 : 28);
 $('cmp').innerHTML = `<circle r="197" fill="${'#232a52'}"/>${TICKS}${w}
  <g id="needle" style="transform:rotate(${tgt}deg)"><path d="M0,-58 L9,0 L0,8 L-9,0Z" fill="var(--pin)"/><path d="M0,58 L9,0 L0,-8 L-9,0Z" fill="#5a6296"/></g>
  <circle r="40" fill="#1a2040" stroke="#5a6296" stroke-width="2"/>
  <text y="6" text-anchor="middle" fill="#fff" font-size="26" font-weight="800">${total}</text>
  <text y="24" text-anchor="middle" fill="#aab0cc" font-size="12">points</text>`;
 $('lensbar').innerHTML = LK.map(l => { const on = S.lens.has(l);
  return `<button type="button" class="lb" data-lens="${l}" aria-pressed="${on}" style="${on?`background:var(--${LC[l]})`:''}"><i style="background:var(--${LC[l]})"></i>${esc(DB.LENS[l].label)} <small>${lc.get(l)||0}</small></button>`; }).join('');
}

/* ---------- explore render ---------- */
function chips(el, entries, set, key){
 el.innerHTML = entries.map(([k,label,n]) => `<button class="chip" type="button" data-${key}="${esc(k)}" aria-pressed="${set.has(k)}" ${!n && !set.has(k) ? 'disabled' : ''}>${esc(label)} <small>${n}</small></button>`).join('') || '<p class="small">No tags match.</p>';
}
function cardHTML(p){
 const pinned = board.items.some(i => i.id === p.id);
 const badges = [p.actionable && '<span class="badge p">In practice</span>', p.quotes.length && `<span class="badge">${p.quotes.length===1?'Quote':p.quotes.length+' quotes'}</span>`].filter(Boolean).join('');
 return `<article class="card${pinned?' pinned':''}" data-id="${esc(p.id)}">
  <div class="kick">${lensTag(p.category)}<span class="ty">${esc(DB.TYPES[p.point_type]||p.point_type)}</span></div>
  <h3><a href="#point/${esc(p.id)}">${hl(p.title)}</a></h3>
  <p class="sum">${hl(p.summary)}</p>
  <div class="meta">${esc(chName(p.chapter_number))} · ${esc(authorsShort(p.authors))} · ${esc(pagesTxt(p))}</div>
  ${badges ? `<div class="badges">${badges}</div>` : ''}
  <div class="acts"><button class="btn sm pin" type="button" data-pin="${esc(p.id)}" aria-pressed="${pinned}" aria-label="${pinned?'Unpin':'Pin'} “${esc(p.title)}”">${pinned?'Pinned':'Pin to board'}</button></div>
 </article>`;
}
function render(){
 list = sortList(filter());
 drawCompass(countBy(filter('lens'), p => S.sec ? p.lenses : [p.category]), list.length);
 const tc = countBy(filter('type'), p => [p.point_type]);
 chips($('f-type'), Object.keys(DB.TYPES).map(k => [k, DB.TYPES[k], tc.get(k)||0]), S.type, 'type');
 const ac = countBy(filter('aud'), p => p.audience);
 chips($('f-aud'), Object.keys(DB.AUDIENCE).map(k => [k, DB.AUDIENCE[k], ac.get(k)||0]), S.aud, 'aud');
 const gc = countBy(filter('tag'), p => p.tags), tq = S.tagq.toLowerCase();
 let tg = DB.tags.map(t => [t.tag, t.label, gc.get(t.tag)||0]).filter(t => (t[2] || S.tag.has(t[0])) && (!tq || t[1].toLowerCase().includes(tq))).sort((a,b) => b[2]-a[2]);
 const more = !S.allTags && !tq && tg.length > 20;
 if (more) tg = tg.filter((t,i) => i < 20 || S.tag.has(t[0]));
 chips($('f-tag'), tg, S.tag, 'tag');
 $('tagAll').hidden = !!tq; $('tagAll').textContent = S.allTags ? 'Show fewer tags' : 'Show all ' + DB.tags.length + ' tags';
 $('f-ch').value = S.ch; $('f-prac').checked = S.prac; $('f-quote').checked = S.quote; $('f-sec').checked = S.sec; $('sort').value = S.sort;
 if ($('q').value !== S.q && document.activeElement !== $('q')) $('q').value = S.q;
 $('qclear').hidden = !$('q').value;

 const nf = S.type.size + S.aud.size + S.tag.size + (S.ch!==''?1:0) + S.prac + S.quote;
 $('fcount').hidden = !nf; $('fcount').textContent = nf;
 $('count').innerHTML = list.length === 549 ? 'All 549 points' : `${list.length} ${list.length===1?'point':'points'}<span>of 549</span>`;
 const act = [];
 if (S.q) act.push(['q','',`Search: “${S.q}”`]);
 S.lens.forEach(l => act.push(['lens',l,DB.LENS[l].label]));
 S.type.forEach(t => act.push(['type',t,DB.TYPES[t]]));
 S.aud.forEach(a => act.push(['aud',a,'For ' + DB.AUDIENCE[a].toLowerCase()]));
 S.tag.forEach(t => act.push(['tag',t,DB.tagLabel(t)]));
 if (S.ch !== '') act.push(['ch','',chName(+S.ch)]);
 if (S.prac) act.push(['prac','','In-practice note']);
 if (S.quote) act.push(['quote','','Has a quote']);
 $('active').innerHTML = act.map(([f,v,l]) => `<button class="chip x" type="button" data-clear="${f}" data-v="${esc(v)}" aria-label="Remove filter: ${esc(l)}">${esc(l)} <small aria-hidden="true">✕</small></button>`).join('') + (act.length > 1 ? '<button class="link" type="button" data-clear="all">Clear all</button>' : '');
 $('copyview').hidden = !act.length;
 const ch = S.ch !== '' ? DB.chapter(+S.ch) : null;
 $('chban').innerHTML = ch ? `<div class="chban"><div class="meta">${esc(ch.book_section)} · pp. ${esc(ch.page_range)}</div><h3>${esc(chName(ch.chapter_number))}. ${esc(ch.chapter_title)}</h3><div class="meta">${esc(ch.authors.join(', '))}</div><p class="ca">${esc(ch.central_argument)}</p><p>${esc(ch.chapter_summary)}</p></div>` : '';
 $('grid').innerHTML = list.length ? list.slice(0, S.limit).map(cardHTML).join('')
  : `<div class="empty"><p>No points match all of these filters. Try removing one, or search for a broader word.</p><button class="btn" type="button" data-clear="all">Clear all filters</button></div>`;
 const left = list.length - S.limit;
 $('moreBtn').hidden = left <= 0; $('moreBtn').textContent = `Show ${Math.min(left, PAGE)} more (${Math.max(left,0)} left)`;
 document.querySelectorAll('#pre button').forEach((b,i) => b.setAttribute('aria-pressed', S.tag.size === PRESETS[i].tags.length && PRESETS[i].tags.every(t => S.tag.has(t))));
 saveFilters();
}
const rerender = () => { S.limit = PAGE; render(); };

/* ---------- point dialog ---------- */
let curId = null;
function pointHTML(p){
 const pinned = board.items.some(i => i.id === p.id);
 const qs = p.quotes.map(q => `<blockquote>“${esc(q.text)}”<footer>${esc(authorsShort(p.authors))}, p. ${esc(q.page)}</footer></blockquote>`).join('');
 const rel = p.related_chapters.filter(n => DB.chapter(+n));
 return `<div class="kick">${lensTag(p.category)}${p.secondary_categories.map(l => `<span class="ty">also ${esc(DB.LENS[l]?.label.toLowerCase()||l)}</span>`).join('')}<span class="ty">· ${esc(DB.TYPES[p.point_type])}</span></div>
  <h2 id="pd-title">${esc(p.title)}</h2>
  <p class="sum">${esc(p.summary)}</p>
  <p class="meta">${p.chapter_number ? esc(chName(p.chapter_number)) + ': ' : ''}${esc(p.chapter_title)} · ${esc(p.authors.join(', '))} · ${esc(pagesTxt(p))}</p>
  <div class="pdacts">
   <button class="btn pin" type="button" data-pin="${esc(p.id)}" aria-pressed="${pinned}">${pinned?'Pinned to board':'Pin to board'}</button>
   <button class="btn" type="button" data-cite="${esc(p.id)}">Copy citation</button>
   <button class="btn" type="button" data-plink="${esc(p.id)}">Copy link</button>
  </div>
  ${p.actionable ? `<div class="prac"><h3>In practice</h3><p>${esc(p.actionable)}</p></div>` : ''}
  <h3>The argument</h3><p>${esc(p.explanation)}</p>
  ${qs ? '<h3>In the authors’ words</h3>' + qs : ''}
  ${p.examples.length ? `<h3>Examples from the chapter</h3><ul>${p.examples.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
  ${p.cited_sources.length ? `<h3>Draws on</h3><p class="small">${esc(p.cited_sources.join('; '))}</p>` : ''}
  <h3>Where it appears</h3><p class="small">${esc(p.chapter_section)}</p>
  ${rel.length ? `<h3>Links to</h3><p>${rel.map(n => `<a href="#explore?ch=${+n}">${esc(chName(+n))}</a>`).join(', ')}</p>` : ''}
  <h3>Written for</h3><p class="small">${esc(p.audience.map(a => DB.AUDIENCE[a]).join(', '))}</p>
  <h3>Tags</h3><div class="tags">${p.tags.map(t => `<a class="chip" href="#explore?tag=${esc(t)}">${esc(DB.tagLabel(t))}</a>`).join('')}</div>
  ${AI() ? `<h3>For your context</h3><button class="btn" type="button" data-ai="${esc(p.id)}">Explain this for my context</button><div class="aiout" aria-live="polite"></div>` : ''}`;
}
function navList(){ return list.some(p => p.id === curId) ? list : DB.points; }
function openPoint(id){
 const p = DB.byId.get(id); if (!p) return false;
 curId = id; const L = navList(), i = L.findIndex(x => x.id === id);
 $('pdbody').innerHTML = pointHTML(p);
 $('pdpos').textContent = `${i+1} of ${L.length}${L === DB.points ? ' in the book' : ''}`;
 $('pdprev').disabled = i <= 0; $('pdnext').disabled = i >= L.length - 1;
 const d = $('pd'); if (!d.open) d.showModal();
 $('pd').scrollTop = 0; $('pdbody').scrollTop = 0; d.querySelector('.pdbody').parentElement.scrollTop = 0;
 document.title = p.title + ' · Design compass';
 return true;
}
function stepPoint(k){ const L = navList(), i = L.findIndex(x => x.id === curId), n = L[i+k]; if (n){ history.replaceState(null,'','#point/' + n.id); openPoint(n.id); } }
function closePoint(){ if ($('pd').open) $('pd').close(); }

/* ---------- board ---------- */
function saveBoard(){ store.set('compass-board-v1', board); $('navcount').textContent = board.items.length; }
function setPin(id, on){
 const before = clone(board.items);
 if (on && !board.items.some(i => i.id === id)) board.items.push({id, note:''});
 if (!on) board.items = board.items.filter(i => i.id !== id);
 saveBoard(); syncPins(id);
 if (view === 'board') renderBoard();
 if (on) toast(`Pinned. ${board.items.length} on your board.`);
 else toast('Removed from board', () => { board.items = before; saveBoard(); syncPins(id); if (view === 'board') renderBoard(); });
}
function syncPins(id){
 const on = board.items.some(i => i.id === id);
 document.querySelectorAll(`[data-pin="${CSS.escape(id)}"]`).forEach(b => {
  b.setAttribute('aria-pressed', on);
  b.textContent = on ? (b.closest('dialog') ? 'Pinned to board' : 'Pinned') : 'Pin to board';
  const c = b.closest('.card'); if (c) c.classList.toggle('pinned', on);
 });
}
function renderBoard(){
 const B = preview || board, ro = !!preview;
 $('sharedban').innerHTML = preview ? `<div class="shared"><p><b>Someone shared a board with ${preview.items.length} ${preview.items.length===1?'point':'points'}.</b> You are previewing it. Your own board is unchanged until you choose.</p><div class="row"><button class="btn solid" type="button" id="pvReplace">Use this board</button><button class="btn" type="button" id="pvMerge">Add to my board</button><button class="btn" type="button" id="pvDismiss">Back to my board</button></div></div>` : '';
 $('bctx').value = B.context || ''; $('bctx').readOnly = ro;
 $('blist').innerHTML = B.items.length ? B.items.map((it,i) => { const p = DB.byId.get(it.id); if (!p) return '';
  return `<div class="bi" data-bid="${esc(p.id)}"><span class="num" aria-hidden="true">${i+1}</span>
   <div class="kick">${lensTag(p.category)}<span class="ty">${esc(DB.TYPES[p.point_type])}</span></div>
   <h3><a href="#point/${esc(p.id)}">${esc(p.title)}</a></h3>
   <p class="sum">${esc(p.summary)}</p>
   <div class="meta">${esc(chName(p.chapter_number))} · ${esc(authorsShort(p.authors))} · ${esc(pagesTxt(p))}</div>
   ${ro ? (it.note ? `<p class="sum"><b>Note:</b> ${esc(it.note)}</p>` : '') : `<label class="vh" for="n-${esc(p.id)}">Your note on ${esc(p.title)}</label><textarea id="n-${esc(p.id)}" rows="2" data-note placeholder="Why this matters for their assessment">${esc(it.note||'')}</textarea>
   <div class="row"><button class="btn sm" type="button" data-mv="-1" ${i?'':'disabled'} aria-label="Move “${esc(p.title)}” up">Move up</button><button class="btn sm" type="button" data-mv="1" ${i<B.items.length-1?'':'disabled'} aria-label="Move “${esc(p.title)}” down">Move down</button><button class="btn sm" type="button" data-rm aria-label="Remove “${esc(p.title)}”">Remove</button></div>`}</div>`; }).join('')
  : `<div class="bempty"><p><b>Your board is empty.</b> Open the explorer, pick a situation or a lens, and press “Pin to board” on the points you want to raise. Five to eight is plenty for one conversation.</p><a class="btn solid" href="#explore">Find points to pin</a></div>`;
 ['bcopy','bdl','bprint','bshare','bclear'].forEach(id => $(id).disabled = !B.items.length || (ro && id === 'bclear'));
 if (preview){
  $('pvReplace').onclick = () => { const before = clone(board); board = clone(preview); preview = null; saveBoard(); history.replaceState(null,'','#board'); renderBoard(); toast('Board replaced with the shared one', () => { board = before; saveBoard(); renderBoard(); }); };
  $('pvMerge').onclick = () => { const before = clone(board); preview.items.forEach(it => { if (!board.items.some(x => x.id === it.id)) board.items.push(it); }); if (!board.context && preview.context) board.context = preview.context; preview = null; saveBoard(); history.replaceState(null,'','#board'); renderBoard(); toast('Added to your board', () => { board = before; saveBoard(); renderBoard(); }); };
  $('pvDismiss').onclick = () => { preview = null; history.replaceState(null,'','#board'); renderBoard(); };
 }
}
function briefMD(B){
 const L = ['# Conversation board: assessment and AI', ''];
 if ((B.context||'').trim()) L.push('**Assessment under discussion:** ' + B.context.trim(), '');
 L.push(`${B.items.length} points from *Designing University Assessment for a World with Artificial Intelligence* (Routledge, 2027).`);
 B.items.forEach((it,i) => { const p = DB.byId.get(it.id); if (!p) return;
  L.push('', `## ${i+1}. ${p.title}`, `${DB.LENS[p.category].label} · ${DB.TYPES[p.point_type]} · ${chName(p.chapter_number)}, ${p.authors.join(', ')}, ${pagesTxt(p)}`, '', p.summary);
  if (p.actionable) L.push('', `**In practice:** ${p.actionable}`);
  p.quotes.forEach(q => L.push('', `> "${q.text}" (p. ${q.page})`));
  if ((it.note||'').trim()) L.push('', `**Our note:** ${it.note.trim()}`);
 });
 const chs = [...new Set(B.items.map(i => DB.byId.get(i.id)?.chapter_number).filter(n => n != null))].sort((a,b) => a-b);
 if (chs.length){ L.push('', '## Chapters cited', ''); chs.forEach(n => { const c = DB.chapter(n); L.push(`- ${c.authors.join(', ')} (2027) "${c.chapter_title}", in T. Corbin, J. H. Nieminen, J. Tai, J. Walton and M. Bearman (eds), *Designing University Assessment for a World with Artificial Intelligence*. Routledge, pp. ${c.page_range}.`); }); }
 L.push('', '---', 'Summaries and in-practice notes are paraphrases made for Design compass; quotes are verbatim. Open-access edition: https://doi.org/10.4324/9781003780700 (CC BY-NC-ND 4.0).');
 return L.join('\n');
}
function shareURL(B, withNotes){
 const ids = B.items.map(i => DB.shortId(i.id)).join('-');
 let h = '#board?ids=' + ids;
 if (withNotes){ const d = {c: B.context || '', n: B.items.map(i => i.note || '')}; if (d.c || d.n.some(Boolean)) h += '&d=' + b64e(JSON.stringify(d)); }
 return location.href.split('#')[0] + h;
}
function parseShared(q){
 const u = new URLSearchParams(q);
 const ids = (u.get('ids')||'').split('-').map(DB.fromShort).filter(id => id && DB.byId.has(id));
 if (!ids.length) return null;
 let d = {c:'', n:[]}; try { if (u.get('d')) d = JSON.parse(b64d(u.get('d'))); } catch(e) {}
 const seen = new Set(), items = [];
 ids.forEach((id,i) => { if (!seen.has(id)){ seen.add(id); items.push({id, note: String((d.n||[])[i]||'').slice(0,2000)}); } });
 return {items, context: String(d.c||'').slice(0,2000)};
}
function printBoard(B){
 $('printout').innerHTML = `<h1>Conversation board: assessment and AI</h1>${(B.context||'').trim() ? `<div class="ctx"><b>Assessment under discussion:</b> ${esc(B.context.trim())}</div>` : ''}` +
  B.items.map((it,i) => { const p = DB.byId.get(it.id); if (!p) return '';
   return `<article><h2>${i+1}. ${esc(p.title)}</h2><p class="m">${esc(DB.LENS[p.category].label)} · ${esc(DB.TYPES[p.point_type])} · ${esc(chName(p.chapter_number))}, ${esc(p.authors.join(', '))}, ${esc(pagesTxt(p))}</p><p>${esc(p.summary)}</p>${p.actionable ? `<p><b>In practice:</b> ${esc(p.actionable)}</p>` : ''}${p.quotes.map(q => `<blockquote>“${esc(q.text)}” (p. ${esc(q.page)})</blockquote>`).join('')}${(it.note||'').trim() ? `<p class="note"><b>Our note:</b> ${esc(it.note.trim())}</p>` : ''}</article>`; }).join('') +
  `<p class="src">Source: Corbin, Nieminen, Tai, Walton and Bearman (eds) (2027) Designing University Assessment for a World with Artificial Intelligence. Routledge. doi.org/10.4324/9781003780700. Open access under CC BY-NC-ND 4.0. Summaries are paraphrases made for Design compass; quotes are verbatim.</p>`;
 window.print();
}

/* ---------- chapters ---------- */
function renderChapters(){
 const byCh = new Map();
 DB.points.forEach(p => { const m = byCh.get(p.chapter_number) || {n:0}; m.n++; m[p.category] = (m[p.category]||0) + 1; byCh.set(p.chapter_number, m); });
 $('chlist').innerHTML = DB.sections.map(s => `<section class="sect"><h2>${esc(s.title)}</h2><div class="chgrid">${s.chapters.map(n => { const c = DB.chapter(n), m = byCh.get(n) || {n:0};
  const kc = (c.key_concepts||[]).map(k => `<dt>${esc(k.term)}${k.page ? ` <span class="small">p. ${esc(k.page)}</span>` : ''}</dt><dd>${esc(k.definition)}</dd>`).join('');
  const fw = (c.frameworks_models||[]).map(f => `<dt>${esc(f.name)}${f.page ? ` <span class="small">p. ${esc(f.page)}</span>` : ''}</dt><dd>${esc(f.description)}</dd>`).join('');
  const oq = (c.open_questions||[]).map(q => `<li>${esc(q)}</li>`).join('');
  return `<article class="chc" id="chapter-${n}">
   <div class="n">${esc(chName(n))} · pp. ${esc(c.page_range)}</div>
   <h3>${esc(c.chapter_title)}</h3><div class="by">${esc(c.authors.join(', '))}</div>
   <p class="ca">${esc(c.central_argument)}</p>
   <div class="lensmix" role="img" aria-label="${LK.map(l => `${m[l]||0} ${DB.LENS[l].label.toLowerCase()}`).join(', ')}">${LK.map(l => `<span style="width:${((m[l]||0)/m.n*100).toFixed(1)}%;background:var(--${LC[l]})"></span>`).join('')}</div>
   <div class="mixkey" aria-hidden="true">${LK.filter(l => m[l]).map(l => `<span><i style="background:var(--${LC[l]})"></i>${esc(DB.LENS[l].label)} ${m[l]}</span>`).join('')}</div>
   <details><summary>Summary, concepts and open questions</summary><p>${esc(c.chapter_summary)}</p>
    ${c.research_design ? `<h4>Study</h4><p>${esc([c.research_design.method, c.research_design.participants, c.research_design.context].filter(Boolean).join('. '))}</p>` : ''}
    ${kc ? `<h4>Key concepts</h4><dl>${kc}</dl>` : ''}${fw ? `<h4>Frameworks and models</h4><dl>${fw}</dl>` : ''}${oq ? `<h4>Open questions</h4><ul>${oq}</ul>` : ''}</details>
   <div class="acts"><a class="btn solid" href="#explore?ch=${n}&sort=book">Explore its ${m.n} points</a></div></article>`; }).join('')}</div></section>`).join('');
}

/* ---------- routing ---------- */
function show(v, focus){
 view = v;
 ['explore','chapters','board','guide'].forEach(x => $('v-' + x).hidden = x !== v);
 document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === v ? a.setAttribute('aria-current','page') : a.removeAttribute('aria-current'));
 document.title = TITLES[v];
 if (focus){ window.scrollTo(0,0); const h = $('v-' + v).querySelector('h1'); h.setAttribute('tabindex','-1'); h.focus({preventScroll:true}); }
}
function route(fromNav){
 const h = location.hash.slice(1), [path, query=''] = h.split('?'), [name, arg] = path.split('/');
 if (name === 'point' && DB.byId.has(arg)){ if (view !== 'explore' && !booted) show('explore'); openPoint(arg); return; }
 closePoint();
 if (name === 'chapters') return show('chapters', fromNav);
 if (name === 'guide' || name === 'about'){ show('guide', fromNav && name === 'guide'); if (name === 'about') $('about').scrollIntoView(); return; }
 if (name === 'board'){ preview = null; if (query){ const sh = parseShared(query); if (sh && JSON.stringify(sh.items.map(i=>i.id)) !== JSON.stringify(board.items.map(i=>i.id))) preview = sh; else if (!sh) toast('That board link has no points I recognise'); }
  show('board', fromNav); renderBoard(); return; }
 const wasExplore = view === 'explore';
 if (name === 'explore' && query){ queryToState(query); }
 show('explore', fromNav && !wasExplore);
 rerender();
 if (fromNav && query && booted) $('toolbar').scrollIntoView({block:'start'});
}

/* ---------- events ---------- */
const toggleIn = (set, v) => set.has(v) ? set.delete(v) : set.add(v);
function goResults(){ const tb = $('toolbar'); if (tb.getBoundingClientRect().top > 70) tb.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); }
document.addEventListener('click', e => {
 const t = e.target.closest('button,[data-lens]'); if (!t || t.disabled) return;
 const d = t.dataset;
 if (d.lens){ toggleIn(S.lens, d.lens); lastLens = d.lens; rerender(); return; }
 if (d.type){ toggleIn(S.type, d.type); return rerender(); }
 if (d.aud){ toggleIn(S.aud, d.aud); return rerender(); }
 if (d.tag){ toggleIn(S.tag, d.tag); return rerender(); }
 if (d.preset !== undefined){ const p = PRESETS[+d.preset], on = t.getAttribute('aria-pressed') === 'true'; S.tag = new Set(on ? [] : p.tags); S.sort = 'rel'; rerender(); if (!on) goResults(); return; }
 if (d.clear){ const f = d.clear;
  if (f === 'all'){ S.lens.clear(); S.type.clear(); S.aud.clear(); S.tag.clear(); S.ch = ''; S.q = ''; S.prac = S.quote = false; $('q').value = ''; }
  else if (f === 'q'){ S.q = ''; $('q').value = ''; } else if (f === 'ch') S.ch = ''; else if (f === 'prac') S.prac = false; else if (f === 'quote') S.quote = false;
  else S[f].delete(d.v);
  return rerender(); }
 if (d.pin){ setPin(d.pin, t.getAttribute('aria-pressed') !== 'true'); return; }
 if (d.cite){ const p = DB.byId.get(d.cite); copyText(`${p.authors.join(', ')} (2027) "${p.chapter_title}", in T. Corbin et al. (eds), Designing University Assessment for a World with Artificial Intelligence. Routledge, ${pagesTxt(p)}.`, 'Citation copied'); return; }
 if (d.plink){ copyText(location.href.split('#')[0] + '#point/' + d.plink, 'Link copied'); return; }
 if (d.ai){ const out = t.nextElementSibling; out.textContent = 'Thinking…'; AI().explain(DB.byId.get(d.ai), board.context).then(x => out.textContent = x).catch(() => out.textContent = 'That did not work. Try again in a moment.'); return; }
 const bi = t.closest('.bi');
 if (bi && d.mv){ const i = board.items.findIndex(x => x.id === bi.dataset.bid), j = i + (+d.mv); [board.items[i], board.items[j]] = [board.items[j], board.items[i]]; saveBoard(); renderBoard(); const nb = document.querySelector(`.bi[data-bid="${CSS.escape(bi.dataset.bid)}"] [data-mv="${d.mv}"]`); (nb && !nb.disabled ? nb : document.querySelector(`.bi[data-bid="${CSS.escape(bi.dataset.bid)}"] textarea`))?.focus(); return; }
 if (bi && t.hasAttribute('data-rm')){ setPin(bi.dataset.bid, false); return; }
});
$('cmp').addEventListener('keydown', e => { const w = e.target.closest('[data-lens]'); if (w && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); const l = w.dataset.lens; toggleIn(S.lens, l); lastLens = l; rerender(); $('cmp').querySelector(`[data-lens="${l}"]`).focus(); }});
let qt;
$('q').addEventListener('input', e => { $('qclear').hidden = !e.target.value; clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value.trim(); rerender(); }, 180); });
$('sf').addEventListener('submit', e => { e.preventDefault(); clearTimeout(qt); S.q = $('q').value.trim(); rerender(); goResults(); });
$('qclear').addEventListener('click', () => { $('q').value = ''; S.q = ''; rerender(); $('q').focus(); });
$('f-ch').addEventListener('change', e => { S.ch = e.target.value; rerender(); });
$('f-prac').addEventListener('change', e => { S.prac = e.target.checked; rerender(); });
$('f-quote').addEventListener('change', e => { S.quote = e.target.checked; rerender(); });
$('f-sec').addEventListener('change', e => { S.sec = e.target.checked; rerender(); });
$('sort').addEventListener('change', e => { S.sort = e.target.value; rerender(); });
$('tagq').addEventListener('input', e => { S.tagq = e.target.value.trim(); render(); });
$('tagAll').addEventListener('click', () => { S.allTags = !S.allTags; render(); });
$('moreBtn').addEventListener('click', () => { const n = S.limit; S.limit += PAGE; render(); $('grid').children[n]?.querySelector('a')?.focus(); });
$('copyview').addEventListener('click', () => copyText(location.href, 'Link to this filtered view copied'));
function filtersOpen(on){
 document.body.classList.toggle('fopen', on); $('fscrim').hidden = !on; $('fbtn').setAttribute('aria-expanded', on);
 if (on) $('fclose').focus(); else $('fbtn').focus();
}
$('fbtn').addEventListener('click', () => filtersOpen(true));
$('fclose').addEventListener('click', () => filtersOpen(false));
$('fscrim').addEventListener('click', () => filtersOpen(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('fopen')) filtersOpen(false); });
/* dialog */
$('pdclose').addEventListener('click', closePoint);
$('pdprev').addEventListener('click', () => stepPoint(-1));
$('pdnext').addEventListener('click', () => stepPoint(1));
$('pd').addEventListener('keydown', e => { if (e.target.closest('textarea,input')) return; if (e.key === 'ArrowLeft') stepPoint(-1); if (e.key === 'ArrowRight') stepPoint(1); });
$('pd').addEventListener('click', e => { if (e.target === $('pd')) closePoint(); });
$('pd').addEventListener('close', () => {
 if (location.hash.startsWith('#point/')){ const q = stateToQuery(); history.replaceState(null, '', view === 'explore' ? '#explore' + (q ? '?' + q : '') : '#' + view); }
 document.title = TITLES[view];
 const c = document.querySelector(`.card[data-id="${CSS.escape(curId||'')}"] h3 a`); if (c && view === 'explore') c.focus({preventScroll:false});
});
/* board */
$('bctx').addEventListener('input', e => { if (preview) return; board.context = e.target.value; saveBoard(); });
$('blist').addEventListener('input', e => { if (!e.target.hasAttribute('data-note') || preview) return; const it = board.items.find(x => x.id === e.target.closest('.bi').dataset.bid); if (it){ it.note = e.target.value; saveBoard(); } });
const curBoard = () => preview || board;
$('bcopy').addEventListener('click', () => copyText(briefMD(curBoard()), 'Brief copied. Paste it into an email or document.'));
$('bdl').addEventListener('click', () => {
 const blob = new Blob([briefMD(curBoard())], {type:'text/markdown'}), a = document.createElement('a');
 a.href = URL.createObjectURL(blob); a.download = 'conversation-board.md'; document.body.appendChild(a); a.click(); a.remove();
 setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Brief downloaded');
});
$('bprint').addEventListener('click', () => printBoard(curBoard()));
$('bshare').addEventListener('click', () => copyText(shareURL(curBoard(), $('bnotes').checked), $('bnotes').checked ? 'Share link copied, with your notes' : 'Share link copied, without notes'));
$('bclear').addEventListener('click', () => { const before = clone(board); board = {items:[], context:''}; saveBoard(); renderBoard(); toast('Board cleared', () => { board = before; saveBoard(); renderBoard(); }); });
$('tundo').addEventListener('click', () => { if (undo) undo(); undo = null; $('toast').classList.remove('on'); });
window.addEventListener('hashchange', () => route(true));
window.addEventListener('storage', e => { if (e.key === 'compass-board-v1'){ const b = store.get('compass-board-v1'); if (b) { board = b; saveBoard(); if (view === 'board') renderBoard(); } } });

/* ---------- boot ---------- */
$('pre').innerHTML = PRESETS.map((p,i) => `<button type="button" data-preset="${i}" aria-pressed="false">${esc(p.l)}</button>`).join('');
const kb = {book:0, points:0};
CompassData.load('data/', (k,n) => { kb[k] = n; $('loading').textContent = `Loading the book… ${Math.round((kb.book + kb.points)/1024)} of about 830 KB`; })
.then(db => {
 DB = db;
 $('f-ch').innerHTML = '<option value="">All chapters</option>' + db.sections.map(s => `<optgroup label="${esc(s.title)}">${s.chapters.map(n => { const c = db.chapter(n); return `<option value="${n}">${n ? n + '. ' : ''}${esc(c.chapter_title.split(':')[0])}</option>`; }).join('')}</optgroup>`).join('');
 $('lensdefs').innerHTML = LK.map(l => `<div><h3><i style="background:var(--${LC[l]})"></i>${esc(db.LENS[l].label)}</h3><p>${esc(db.LENS[l].blurb)} ${db.points.filter(p => p.category === l).length} points take this as their main lens.</p></div>`).join('');
 const b = store.get('compass-board-v1');
 if (b && Array.isArray(b.items)) board = {items: b.items.filter(i => db.byId.has(i.id)), context: b.context || ''};
 saveBoard();
 const h = location.hash;
 if (!/^#explore\?/.test(h)){ const f = store.get('compass-filters-v2'); if (typeof f === 'string' && f) queryToState(f); }
 $('loading').remove();
 renderChapters();
 if (h.startsWith('#point/')){ show('explore'); render(); }
 route(false);
 booted = true;
})
.catch(err => { $('loading').textContent = 'The book data did not load. Check your connection and reload the page. (' + err.message + ')'; console.error(err); });
})();
