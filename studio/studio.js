/* Stress-test studio: page logic. Depends on CompassData (../data/compass-data.js) and StudioModel (model.js).
   Optional AI: set window.STUDIO_CONFIG.aiEndpoint (config.js) to the Cloudflare Worker URL. */
(() => {
'use strict';
const M = window.StudioModel;
const CFG = window.STUDIO_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KEY = 'studio-v1', BOARD = 'compass-board-v1';
const store = {
 get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e) { return null; } },
 set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e) {} }
};
const CHECKS = [
 ['situated','is tied to local, personal or in-class material','A placement, local case, class data or the student’s own earlier work'],
 ['drafts','includes drafts, checkpoints or feedback on work in progress',''],
 ['processCrit','rewards the process in its marking criteria','Not only the finished product'],
 ['live','includes live questioning about the student’s own work','A viva, interactive oral or Q&A'],
 ['critique','asks students to judge AI output or their own AI use',''],
 ['aiStatement','asks for an AI-use or attribution statement',''],
 ['conditions','has an outcome that says whether AI may be used','For example “unaided” or “with generally available AI tools”'],
 ['multiple','is one of several tasks that assess the same outcome','Across the module or programme'],
 ['detection','relies on AI-detection software','Such as an AI score in a text-matching tool']
];
const BANDC = {low:'var(--tec)', mod:'#e8a317', high:'var(--pra)', severe:'#d63a4f'};
const BANDT = {low:'var(--tec-t)', mod:'var(--mod-t)', high:'var(--pra-t)', severe:'var(--sev-t)'};

let DB = null, A = M.blank(), picks = null, ai = null, undoFn = null, lastFocus = null;

/* ---------- small helpers ---------- */
function toast(msg, u){
 $('tmsg').textContent = msg; undoFn = u || null; $('tundo').hidden = !u; $('toast').classList.add('on');
 clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 6000);
}
$('tundo').onclick = () => { if (undoFn) undoFn(); $('toast').classList.remove('on'); };
async function copyText(text, ok){
 try { await navigator.clipboard.writeText(text); toast(ok); }
 catch(e){
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select(); let done = false; try { done = document.execCommand('copy'); } catch(_) {}
  ta.remove(); toast(done ? ok : 'Copying was blocked by the browser');
 }
}
const b64e = s => { const b = new TextEncoder().encode(s); let t = ''; b.forEach(x => t += String.fromCharCode(x)); return btoa(t).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const b64d = s => { const t = atob(s.replace(/-/g,'+').replace(/_/g,'/')); return new TextDecoder().decode(Uint8Array.from(t, c => c.charCodeAt(0))); };
const P = id => DB && DB.byId.get(id);
const chName = n => n === 0 ? 'Introduction' : 'Ch. ' + n;
function pagesTxt(p){ const g = p.pages || []; if (!g.length) return ''; const a = Math.min(...g), b = Math.max(...g); return a === b ? 'p. ' + a : 'pp. ' + a + '–' + b; }
function authorsShort(a){ return a.length > 2 ? a[0].split(' ').pop() + ' et al.' : a.map(x => x.split(' ').pop()).join(' and '); }
function chip(id){
 const p = P(id); if (!p) return '';
 return `<button type="button" class="cite" data-pt="${esc(id)}"><span class="cn">${esc(chName(p.chapter_number))}${p.pages.length ? ', ' + esc(pagesTxt(p)) : ''}</span> ${esc(p.title)}</button>`;
}
const endP = t => /[.?!]$/.test(t) ? t : t + '.';
const chips = ids => `<div class="cites">${ids.filter(P).map(chip).join('')}</div>`;

/* ---------- state ---------- */
function save(){ store.set(KEY, {A, picks, ai}); }
function currentPicks(){
 const avail = new Set(M.MOVES.filter(m => m.when(A)).map(m => m.id));
 return (picks || M.suggest(A)).filter(id => avail.has(id));
}

/* ---------- form ---------- */
function buildForm(){
 $('f-level').innerHTML = '<option value="">Choose a level</option>' + M.LEVELS.map(l => `<option>${esc(l)}</option>`).join('');
 $('f-format').innerHTML = Object.entries(M.FORMATS).map(([k,f]) => `<option value="${k}">${esc(f.label)}</option>`).join('');
 $('f-stance').innerHTML = Object.entries(M.STANCES).map(([k,l]) => `<option value="${k}">${esc(l)}</option>`).join('');
 $('checks').innerHTML = CHECKS.map(([k,l,h]) => `<label class="ck" id="ck-${k}"><input type="checkbox" data-k="${k}"><span><span class="cl">${esc(l)}</span>${h ? `<small>${esc(h)}</small>` : ''}</span></label>`).join('');
 const bind = (id, key, num) => $(id).addEventListener('input', e => { A[key] = num ? (e.target.value === '' ? '' : Math.max(0, Math.min(100, +e.target.value))) : e.target.value; changed(); });
 bind('f-title','title'); bind('f-disc','discipline'); bind('f-brief','brief'); bind('f-outcome','outcome'); bind('f-weight','weight',true);
 for (const [id,key] of [['f-level','level'],['f-format','format'],['f-stance','stance']]) $(id).addEventListener('change', e => { A[key] = e.target.value; changed(); });
 document.querySelectorAll('input[name=sup]').forEach(r => r.addEventListener('change', e => { A.supervision = e.target.value; changed(); }));
 $('checks').addEventListener('change', e => { const k = e.target.dataset.k; if (k){ A[k] = e.target.checked; changed(); } });
}
function fillForm(){
 $('f-title').value = A.title; $('f-disc').value = A.discipline; $('f-level').value = A.level; $('f-weight').value = A.weight;
 $('f-brief').value = A.brief; $('f-outcome').value = A.outcome; $('f-format').value = A.format; $('f-stance').value = A.stance;
 document.querySelectorAll('input[name=sup]').forEach(r => r.checked = r.value === A.supervision);
 document.querySelectorAll('#checks input').forEach(c => c.checked = !!A[c.dataset.k]);
 document.querySelectorAll('.hinted').forEach(el => el.classList.remove('hinted'));
}
let rt = null;
function changed(){ save(); clearTimeout(rt); rt = setTimeout(render, 60); }

/* Fill answers from the brief text. Meta fields (title, discipline, level, outcome) only fill when empty. */
function fillFromBrief(source){
 const h = M.sniff(A.brief), before = JSON.parse(JSON.stringify(A)), marks = [];
 const take = (k, el) => { if (h[k] !== undefined && h[k] !== A[k]){ A[k] = h[k]; marks.push(el); } };
 const fillEmpty = (k, el) => { if (h[k] && !String(A[k] ?? '').trim()){ A[k] = h[k]; marks.push(el); } };
 fillEmpty('title','f-title'); fillEmpty('discipline','f-disc'); fillEmpty('level','f-level'); fillEmpty('outcome','f-outcome');
 if (h.weight !== undefined && (A.weight === '' || A.weight == null || source === 'file')) take('weight','f-weight');
 take('format','f-format'); take('stance','f-stance'); take('supervision','sup');
 for (const [k] of CHECKS) if (h[k] && !A[k]){ A[k] = true; marks.push('ck-' + k); }
 fillForm();
 marks.forEach(id => { const el = id === 'sup' ? document.querySelector('.segs') : $(id); if (el) el.classList.add('hinted'); });
 changed();
 return {n: marks.length, before};
}
$('readBtn').onclick = () => {
 if (!A.brief.trim()){ $('readMsg').textContent = 'Paste the brief first.'; $('f-brief').focus(); return; }
 const {n, before} = fillFromBrief('text');
 $('readMsg').textContent = n ? `Filled ${n} answer${n > 1 ? 's' : ''} from the brief, highlighted below. Check them.` : 'Nothing new found in the brief. Answer the questions below.';
 if (n) toast('Answers filled from the brief', () => { A = before; fillForm(); changed(); });
};

/* ---------- brief upload: read Word, PDF or text in the browser ---------- */
const MAX_FILE = 15 * 1024 * 1024;
async function unzipEntry(buf, name){
 const dv = new DataView(buf), u8 = new Uint8Array(buf);
 let eocd = -1;
 for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
 if (eocd < 0) throw new Error('This does not look like a Word (.docx) file.');
 let p = dv.getUint32(eocd + 16, true); const count = dv.getUint16(eocd + 10, true);
 const dec = new TextDecoder();
 for (let k = 0; k < count; k++){
  if (dv.getUint32(p, true) !== 0x02014b50) break;
  const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
  const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
  const fname = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
  if (fname === name){
   const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
   const data = u8.subarray(start, start + csize);
   if (method === 0) return dec.decode(data);
   if (method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open Word files. Save the brief as PDF or text.');
   const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
   return await new Response(stream).text();
  }
  p += 46 + nlen + xlen + clen;
 }
 throw new Error('No document text found in this Word file.');
}
function docxText(xml){
 const doc = new DOMParser().parseFromString(xml, 'application/xml');
 const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', out = [];
 for (const para of doc.getElementsByTagNameNS(W, 'p')){
  let line = '';
  for (const n of para.getElementsByTagNameNS(W, '*')){
   if (n.localName === 't') line += n.textContent;
   else if (n.localName === 'tab') line += ' ';
   else if (n.localName === 'br' || n.localName === 'cr') line += '\n';
  }
  const num = para.getElementsByTagNameNS(W, 'numPr').length;
  out.push((num && line.trim() ? '- ' : '') + line);
 }
 return out.join('\n');
}
let pdfjs = null;
async function pdfText(buf){
 if (!pdfjs){
  pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', location.href).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
 }
 const pdf = await pdfjs.getDocument({data: new Uint8Array(buf), isEvalSupported: false}).promise;
 const pages = [];
 for (let i = 1; i <= Math.min(pdf.numPages, 30); i++){
  const tc = await (await pdf.getPage(i)).getTextContent();
  let line = '', lines = [], lastY = null;
  for (const it of tc.items){
   const y = it.transform ? Math.round(it.transform[5]) : lastY;
   if (lastY !== null && y !== lastY && line.trim()){ lines.push(line); line = ''; }
   line += it.str; lastY = y;
  }
  if (line.trim()) lines.push(line);
  pages.push(lines.join('\n'));
 }
 return pages.join('\n\n');
}
async function fileText(file){
 const name = file.name.toLowerCase();
 if (file.size > MAX_FILE) throw new Error('That file is over 15 MB. Save just the brief as its own file.');
 if (/\.docx$/.test(name)) return docxText(await unzipEntry(await file.arrayBuffer(), 'word/document.xml'));
 if (/\.pdf$/.test(name) || file.type === 'application/pdf') return pdfText(await file.arrayBuffer());
 if (/\.html?$/.test(name)) return new DOMParser().parseFromString(await file.text(), 'text/html').body.innerText || '';
 if (/\.(doc|odt|rtf|pages)$/.test(name)) throw new Error('This file type cannot be read here. Save it as .docx, PDF or plain text and try again.');
 return file.text();
}
const tidy = t => String(t).replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
async function loadFile(file){
 if (!file) return;
 const box = $('upl'), msg = $('uplMsg');
 box.classList.add('busy'); msg.textContent = `Reading ${file.name}…`;
 try {
  const text = tidy(await fileText(file));
  if (text.length < 20) throw new Error(/\.pdf$/i.test(file.name) ? 'No text found. It may be a scanned PDF. Paste the brief instead.' : 'No text found in that file.');
  const prev = A.brief;
  A.brief = text.slice(0, 20000);
  const {n, before} = fillFromBrief('file');
  before.brief = prev;
  const missing = [['title','assessment name'],['discipline','discipline'],['level','level'],['outcome','what a pass must show']].filter(([k]) => !String(A[k] ?? '').trim()).map(x => x[1]);
  msg.textContent = `Read ${file.name}${text.length > 20000 ? ' (first 20,000 characters)' : ''}. Filled ${n} answer${n === 1 ? '' : 's'}, highlighted below.` + (missing.length ? ` Still to add: ${missing.join(', ')}.` : ' Check them, then add anything it missed.');
  toast('Brief read and answers filled', () => { A = before; fillForm(); changed(); });
  $('f-brief').scrollTop = 0;
 } catch(err){
  msg.textContent = err.message || 'That file could not be read. Paste the brief instead.';
 } finally {
  box.classList.remove('busy'); $('f-file').value = '';
 }
}
$('f-file').addEventListener('change', e => loadFile(e.target.files[0]));
['dragenter','dragover'].forEach(ev => $('upl').addEventListener(ev, e => { e.preventDefault(); $('upl').classList.add('drag'); }));
['dragleave','drop'].forEach(ev => $('upl').addEventListener(ev, e => { e.preventDefault(); $('upl').classList.remove('drag'); }));
$('upl').addEventListener('drop', e => loadFile(e.dataTransfer.files[0]));
$('resetBtn').onclick = () => {
 const before = {A: JSON.parse(JSON.stringify(A)), picks, ai};
 A = M.blank(); picks = null; ai = null; fillForm(); changed(); $('f-title').focus();
 toast('Cleared', () => { A = before.A; picks = before.picks; ai = before.ai; fillForm(); changed(); });
};
$('howBtn').onclick = e => { const o = $('how').hidden; $('how').hidden = !o; e.target.setAttribute('aria-expanded', String(o)); };

/* ---------- drawings ---------- */
function gauge(now, after){
 const r = 80, arc = v => { const a = Math.PI * (1 - v/100); return [Math.cos(a) * r, -Math.sin(a) * r]; };
 const path = (v) => { const [x,y] = arc(v); return `M${-r} 0 A${r} ${r} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`; };
 const b = M.band(now);
 const ticks = [35,55,75].map(v => { const [x,y] = arc(v), [x2,y2] = [x*1.13, y*1.13]; return `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="tick"/>`; }).join('');
 const afterMark = after == null ? '' : (() => { const [x,y] = arc(after); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" class="amark"/>`; })();
 return `<svg viewBox="-100 -96 200 112" aria-hidden="true" class="gsvg">
  <path d="${path(100)}" class="track"/>
  ${now > 0 ? `<path d="${path(now)}" class="val" style="stroke:${BANDC[b.key]}"/>` : ''}
  ${ticks}${afterMark}
  <text x="0" y="-14" class="gnum">${now}</text>
  <text x="0" y="8" class="glab">${esc(b.label)}</text>
 </svg>`;
}
function radar(sNow, sAfter){
 const n = M.CRITERIA.length, R = 92;
 const pt = (i, v) => { const a = -Math.PI/2 + i * 2*Math.PI/n; return [Math.cos(a) * R * v/100, Math.sin(a) * R * v/100]; };
 const poly = s => M.CRITERIA.map((c,i) => pt(i, Math.max(4, s.by[c.id].s)).map(v => v.toFixed(1)).join(',')).join(' ');
 const rings = [25,50,75,100].map(v => `<polygon points="${M.CRITERIA.map((c,i) => pt(i,v).join(',')).join(' ')}" class="ring"/>`).join('');
 const spokes = M.CRITERIA.map((c,i) => { const [x,y] = pt(i,100); return `<line x1="0" y1="0" x2="${x}" y2="${y}" class="spoke"/>`; }).join('');
 const labels = M.CRITERIA.map((c,i) => { const [x,y] = pt(i,124); return `<text x="${x.toFixed(1)}" y="${(y+4).toFixed(1)}" text-anchor="${Math.abs(x) < 5 ? 'middle' : x > 0 ? 'start' : 'end'}">${esc(c.short)}</text>`; }).join('');
 return `<svg viewBox="-170 -128 340 252" aria-hidden="true" class="radar">${rings}${spokes}
  <polygon points="${poly(sNow)}" class="pnow"/>${sAfter ? `<polygon points="${poly(sAfter)}" class="pafter"/>` : ''}${labels}</svg>`;
}
const bar = (v, cls) => `<span class="mbar ${cls||''}"><i style="width:${Math.max(2,v)}%;background:${BANDC[M.band(v).key]}"></i></span>`;

/* ---------- render ---------- */
function render(){
 if (!DB) return;
 const sNow = M.score(A), pk = currentPicks(), B = M.applyMoves(A, pk), sAfter = M.score(B), comp = M.compose(A, pk);
 const bn = M.band(sNow.total);
 // stress test panel
 $('gauge').innerHTML = gauge(sNow.total);
 $('gsum').innerHTML = `<p><b>Exposure ${sNow.total} of 100: ${esc(bn.label.toLowerCase())}.</b> ${sNow.total >= 55 ? 'A student could hand much of this to AI and the design would not show it.' : sNow.total >= 35 ? 'Parts of the design hold up; others leave the grade resting on work you cannot see being made.' : 'The design gives you moments you can trust. Check it still serves learning, not only security.'}</p>`;
 $('crit').innerHTML = M.CRITERIA.map(c => {
  const r = sNow.by[c.id], b = M.band(r.s);
  return `<li><details><summary><span class="ct"><span class="cq">${esc(c.label)}</span>${bar(r.s)}<span class="cs" style="color:${BANDT[b.key]}">${r.s}</span></span></summary>
   <div class="cd"><p class="small">${esc(c.q)}</p><ul>${r.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>${chips(c.evidence)}</div></details></li>`;
 }).join('');
 $('test').dataset.band = bn.key;

 // before / after
 const d = sNow.total - sAfter.total;
 $('ba').innerHTML = `<div class="bai"><span class="small">Now</span><b style="color:${BANDT[bn.key]}">${sNow.total}</b></div>
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12h13m-5-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
  <div class="bai"><span class="small">After</span><b style="color:${BANDT[M.band(sAfter.total).key]}">${sAfter.total}</b></div>
  <p class="small bad">${pk.length ? `${pk.length} change${pk.length > 1 ? 's' : ''} lower exposure by ${d} point${d === 1 ? '' : 's'}.` : 'No changes chosen yet.'}</p>`;

 // side by side
 const f = M.FORMATS[A.format];
 const nowParts = [`<li><span class="pn">${esc(f.noun.charAt(0).toUpperCase() + f.noun.slice(1))}</span><span class="pw">100%</span></li>`];
 const tick = (on, t) => `<li class="${on ? 'y' : 'n'}"><span class="vh">${on ? 'Yes: ' : 'No: '}</span>${esc(t)}</li>`;
 const facts = B2 => [
  [B2.supervision !== 'none' || f.supervised || f.live, (B2.supervision === 'full' || f.supervised) ? 'Done under supervision' : B2.supervision === 'part' ? 'Partly supervised' : f.live ? 'Done live' : 'No supervised or live element'],
  [isLive(B2), 'Live questioning on the work'],
  [B2.drafts, 'Checkpoints with feedback'],
  [B2.processCrit, 'Process counts in the marks'],
  [B2.situated, 'Built on local or in-class material'],
  [B2.critique, 'Students judge AI output or their own use'],
  [B2.aiStatement, 'AI-use and attribution statement'],
  [B2.stance !== 'none' && !(B2.stance === 'banned' && !(B2.supervision === 'full' || f.supervised)), 'AI rules: ' + M.STANCES[B2.stance].toLowerCase()],
  [!B2.detection, B2.detection ? 'Relies on AI detection' : 'No reliance on AI detection'],
  [B2.multiple, 'One of several tasks for this outcome']
 ];
 function isLive(X){ return X.live || !!M.FORMATS[X.format].live; }
 const head = X => `<p class="ttl">${esc(X.title || 'Untitled assessment')}</p><p class="small">${esc([X.discipline, X.level, X.weight !== '' ? X.weight + '% of the module' : ''].filter(Boolean).join(' · ') || 'Add the details on the left')}</p>`;
 $('nowBody').innerHTML = head(A) + `<h4>Structure</h4><ul class="parts">${nowParts.join('')}</ul>
  <h4>Design features</h4><ul class="facts">${facts(A).map(([o,t]) => tick(o,t)).join('')}</ul>
  <h4>Profile</h4>${profile(sNow)}`;
 $('afterBody').innerHTML = head(Object.assign({}, A, {weight: B.weight})) + `<h4>Structure <span class="opt">suggested split of this task’s marks</span></h4>
  <ul class="parts">${comp.parts.map(p => `<li${p.main ? '' : ' class="new"'}><span class="pn">${esc(p.name)}${p.note ? `<small>${esc(p.note)}</small>` : ''}</span><span class="pw">${esc(p.w)}</span></li>`).join('')}</ul>
  <h4>Design features</h4><ul class="facts">${facts(B).map(([o,t], i) => { const was = facts(A)[i][0]; return `<li class="${o ? 'y' : 'n'}${o && !was ? ' gain' : ''}"><span class="vh">${o ? 'Yes: ' : 'No: '}</span>${esc(t)}${o && !was ? ' <em>new</em>' : ''}</li>`; }).join('')}</ul>
  ${comp.lines.length ? `<h4>Around the task</h4><ul class="lines">${comp.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
  <h4>Profile</h4>${profile(sAfter, sNow)}`;

 // moves
 const ranked = M.rank(A), byId = new Map(ranked.map(r => [r.m.id, r]));
 const order = pk.concat(ranked.map(r => r.m.id).filter(id => !pk.includes(id)));
 $('moves').innerHTML = order.length ? order.map((id, i) => {
  const r = byId.get(id); if (!r) return '';
  const m = r.m, on = pk.includes(id), c = M.CRITERIA.find(x => x.id === m.crit);
  const sep = (!on && (i === 0 || pk.includes(order[i-1]))) ? `<h4 class="alsohd">${pk.length ? 'Also possible' : 'Possible changes'}</h4>` : '';
  return sep + `<article class="panel move${on ? ' on' : ''}" id="mv-${id}">
   <div class="mtop">
    <label class="mtog"><input type="checkbox" data-mv="${id}" ${on ? 'checked' : ''} aria-label="Include in the redesign: ${esc(m.title)}"><span class="sw" aria-hidden="true"></span></label>
    <div class="mt"><p class="kick2">${esc(c.short)} · lowers exposure by about ${r.gain} on its own</p><h4>${esc(m.title)}</h4></div>
   </div>
   <p class="mchange"><b>Change.</b> ${esc(m.text(A))}</p>
   ${on ? detail(m) : `<details class="mdet"><summary>Why, and the research behind it</summary>${detail(m)}</details>`}
  </article>`;
 }).join('') : `<div class="empty"><p>No changes left to suggest. This design already does what the studio’s rules look for, so the conversation is now about learning and fairness rather than exposure.</p></div>`;
 $('autoBtn').hidden = picks === null;
 $('fallback').innerHTML = `<p><b>${esc(M.FALLBACK.title)}.</b> ${esc(M.FALLBACK.text)}</p>${chips(M.FALLBACK.evidence)}`;

 // AI card
 if (CFG.aiEndpoint){ $('aiCard').hidden = false; renderAI(); }

 // brief preview
 $('preview').innerHTML = briefHTML(sNow, sAfter, pk, comp);
 navCount();
}
function detail(m){
 return `<p><b>Why.</b> ${esc(m.why)}</p>
  ${m.care ? `<p class="care"><b>Watch out.</b> ${esc(m.care.text)}</p>` : ''}
  <p class="askq"><b>Ask the academic.</b> ${esc(m.ask)}</p>
  ${chips(m.evidence.concat(m.care ? m.care.evidence : []))}`;
}
function profile(s, before){
 return `<ul class="prof">${M.CRITERIA.map(c => { const v = s.by[c.id].s, b = before ? before.by[c.id].s : null;
  return `<li><span>${esc(c.short)}</span>${bar(v)}<b>${v}${b != null && b !== v ? ` <small>${v < b ? '−' : '+'}${Math.abs(b - v)}</small>` : ''}</b></li>`; }).join('')}</ul>
  <div class="radarwrap">${radar(before || s, before ? s : null)}</div>
  ${before ? '<p class="legend small"><span class="lg now"></span>Now <span class="lg after"></span>Redesigned</p>' : ''}`;
}

$('moves').addEventListener('change', e => {
 const id = e.target.dataset.mv; if (!id) return;
 const pk = currentPicks();
 picks = e.target.checked ? pk.concat(id) : pk.filter(x => x !== id);
 changed(); render();
 requestAnimationFrame(() => { const c = document.querySelector(`[data-mv="${id}"]`); if (c) c.focus(); });
});
$('autoBtn').onclick = () => { picks = null; changed(); };

/* ---------- point dialog ---------- */
document.addEventListener('click', e => {
 const b = e.target.closest('[data-pt]'); if (!b) return;
 const p = P(b.dataset.pt); if (!p) return;
 lastFocus = b;
 const ch = DB.chapter(p.chapter_number) || {};
 $('pdbody').innerHTML = `<p class="small">${esc(chName(p.chapter_number))} · ${esc(authorsShort(p.authors))} · ${esc(pagesTxt(p))}</p>
  <h2 id="pd-title">${esc(p.title)}</h2><p class="sum">${esc(p.summary)}</p><p>${esc(p.explanation)}</p>
  ${p.quotes.map(q => `<blockquote>“${esc(q.text)}”<footer>p. ${esc(q.page)}</footer></blockquote>`).join('')}
  ${p.actionable ? `<div class="prac"><h3>In practice</h3><p>${esc(p.actionable)}</p></div>` : ''}
  <h3>Chapter</h3><p>${esc(p.authors.join(', '))}, “${esc(ch.chapter_title || p.chapter_title)}”.</p>
  <p class="small" style="margin-top:14px">Summary and explanation are paraphrases written for this tool. Quotes are verbatim.</p>`;
 $('pdopen').href = '../#point/' + p.id;
 $('pd').showModal();
});
$('pdclose').onclick = () => $('pd').close();
$('pd').addEventListener('click', e => { if (e.target === $('pd')) $('pd').close(); });
$('pd').addEventListener('close', () => { if (lastFocus) lastFocus.focus(); });

/* ---------- brief ---------- */
function citedIds(pk){
 const ids = [];
 const add = l => l.forEach(i => { if (P(i) && !ids.includes(i)) ids.push(i); });
 for (const id of pk){ const m = M.MOVES.find(x => x.id === id); add(m.evidence); if (m.care) add(m.care.evidence); }
 if (ai && ai.changes) ai.changes.forEach(c => add(c.point_ids || []));
 return ids;
}
function citeLine(p){ return `${p.authors.join(', ')}, “${p.chapter_title}” (${chName(p.chapter_number)}${p.pages.length ? ', ' + pagesTxt(p) : ''})`; }
function briefData(){
 const sNow = M.score(A), pk = currentPicks(), sAfter = M.score(M.applyMoves(A, pk)), comp = M.compose(A, pk);
 return {sNow, sAfter, pk, comp};
}
function briefMD(){
 const {sNow, sAfter, pk, comp} = briefData(), f = M.FORMATS[A.format], L = [];
 L.push(`# Assessment stress test: ${A.title || 'untitled assessment'}`, '');
 L.push(`Prepared ${new Date().toLocaleDateString('en-GB', {day:'numeric', month:'long', year:'numeric'})} with the Stress-test studio, using *Designing University Assessment for a World with Artificial Intelligence* (Corbin et al., eds, Routledge, 2027).`, '');
 L.push('## The assessment now', '');
 L.push(`- **Format:** ${f.label}`, `- **Discipline and level:** ${[A.discipline, A.level].filter(Boolean).join(', ') || 'not given'}`, `- **Weighting:** ${A.weight !== '' ? A.weight + '% of the module' : 'not given'}`, `- **AI use:** ${M.STANCES[A.stance]}`, `- **Where it is done:** ${{none:'unsupervised', part:'partly supervised', full:'fully supervised'}[A.supervision]}`);
 if (A.outcome) L.push(`- **What a pass must show:** ${A.outcome}`);
 L.push('', '## Exposure profile', '', `Overall exposure **${sNow.total}** now (${M.band(sNow.total).label.toLowerCase()}), **${sAfter.total}** after the redesign (${M.band(sAfter.total).label.toLowerCase()}). Scores run from 0, well protected, to 100, very exposed. They are a conversation starter, not a verdict.`, '');
 L.push('| Criterion | Now | After |', '|---|---|---|');
 M.CRITERIA.forEach(c => L.push(`| ${c.label} | ${sNow.by[c.id].s} | ${sAfter.by[c.id].s} |`));
 L.push('', '## Proposed redesign', '');
 comp.parts.forEach(p => L.push(`- **${p.name}**, ${p.w}${p.note ? '. ' + p.note : ''}`));
 comp.lines.forEach(l => L.push(`- ${l}`));
 L.push('', '## Changes and why', '');
 pk.forEach((id, i) => {
  const m = M.MOVES.find(x => x.id === id);
  L.push(`### ${i + 1}. ${m.title}`, '', `**Change.** ${m.text(A)}`, '', `**Why.** ${m.why}`, '');
  if (m.care) L.push(`**Watch out.** ${m.care.text}`, '');
  L.push(`**Ask.** ${m.ask}`, '', '**From the book:**');
  m.evidence.concat(m.care ? m.care.evidence : []).map(P).filter(Boolean).forEach(p => {
   L.push(`- ${endP(p.title)} ${citeLine(p)}.`);
   if (p.quotes[0]) L.push(`  > “${p.quotes[0].text}” (p. ${p.quotes[0].page})`);
  });
  L.push('');
 });
 if (!pk.length) L.push('No changes chosen.', '');
 if (ai && ai.redesigned_brief){
  L.push('## Draft brief for students (drafted by Claude Opus 5.5, check before use)', '', ai.redesigned_brief.trim(), '');
  if (ai.changes && ai.changes.length){ L.push('### Reasons given in the draft', ''); ai.changes.forEach(c => L.push(`- **${c.change}** ${c.reason}${(c.point_ids||[]).filter(P).length ? ' (' + c.point_ids.filter(P).map(i => chName(P(i).chapter_number) + ', ' + pagesTxt(P(i))).join('; ') + ')' : ''}`)); L.push(''); }
 }
 L.push('## Questions to open the conversation', '');
 M.OPENERS.forEach(o => L.push(`- ${o.q}`));
 pk.forEach(id => L.push(`- ${M.MOVES.find(x => x.id === id).ask}`));
 if (ai && ai.questions) ai.questions.forEach(q => L.push(`- ${q}`));
 L.push('', `If nothing can change this year: ${M.FALLBACK.text}`, '');
 L.push('---', '', `Source: Corbin, T., Nieminen, J. H., Tai, J., Walton, J. and Bearman, M. (eds) (2027) *Designing University Assessment for a World with Artificial Intelligence*. Abingdon: Routledge. https://doi.org/10.4324/9781003780700. Open-access edition licensed CC BY-NC-ND 4.0. Criteria, scores and suggested changes are this tool's reading of the book, not the authors' words; quotes are verbatim. Read the chapters before relying on a point.`);
 return L.join('\n');
}
function briefHTML(sNow, sAfter, pk, comp){
 const f = M.FORMATS[A.format];
 const cites = ids => `<ul class="bsrc">${ids.map(P).filter(Boolean).map(p => `<li>${esc(endP(p.title))} ${esc(citeLine(p))}.${p.quotes[0] ? `<blockquote>“${esc(p.quotes[0].text)}” <span>(p. ${esc(p.quotes[0].page)})</span></blockquote>` : ''}</li>`).join('')}</ul>`;
 return `<h1>Assessment stress test: ${esc(A.title || 'untitled assessment')}</h1>
  <p class="m">${esc([f.label, A.discipline, A.level, A.weight !== '' ? A.weight + '% of the module' : ''].filter(Boolean).join(' · '))}</p>
  ${A.outcome ? `<p><b>What a pass must show:</b> ${esc(A.outcome)}</p>` : ''}
  <div class="bscore"><div><span>Now</span><b>${sNow.total}</b><small>${esc(M.band(sNow.total).label)}</small></div><div><span>After redesign</span><b>${sAfter.total}</b><small>${esc(M.band(sAfter.total).label)}</small></div></div>
  <table class="btab"><caption class="vh">Exposure by criterion, 0 well protected to 100 very exposed</caption><thead><tr><th scope="col">Criterion</th><th scope="col">Now</th><th scope="col">After</th></tr></thead><tbody>${M.CRITERIA.map(c => `<tr><th scope="row">${esc(c.label)}</th><td>${sNow.by[c.id].s}</td><td>${sAfter.by[c.id].s}</td></tr>`).join('')}</tbody></table>
  <h2>Proposed redesign</h2><ul>${comp.parts.map(p => `<li><b>${esc(p.name)}</b>, ${esc(p.w)}${p.note ? '. ' + esc(p.note) : ''}</li>`).join('')}${comp.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
  <h2>Changes and why</h2>${pk.length ? pk.map((id,i) => { const m = M.MOVES.find(x => x.id === id); return `<article><h3>${i+1}. ${esc(m.title)}</h3><p><b>Change.</b> ${esc(m.text(A))}</p><p><b>Why.</b> ${esc(m.why)}</p>${m.care ? `<p><b>Watch out.</b> ${esc(m.care.text)}</p>` : ''}<p><b>Ask.</b> ${esc(m.ask)}</p>${cites(m.evidence.concat(m.care ? m.care.evidence : []))}</article>`; }).join('') : '<p>No changes chosen.</p>'}
  ${ai && ai.redesigned_brief ? `<h2>Draft brief for students <span class="m">drafted by Claude Opus 5.5, check before use</span></h2><div class="aimd">${md(ai.redesigned_brief)}</div>` : ''}
  <h2>Questions to open the conversation</h2><ul>${M.OPENERS.map(o => `<li>${esc(o.q)}</li>`).join('')}${pk.map(id => `<li>${esc(M.MOVES.find(x => x.id === id).ask)}</li>`).join('')}${ai && ai.questions ? ai.questions.map(q => `<li>${esc(q)}</li>`).join('') : ''}</ul>
  <p><b>If nothing can change this year.</b> ${esc(M.FALLBACK.text)}</p>
  <p class="src">Source: Corbin, T., Nieminen, J. H., Tai, J., Walton, J. and Bearman, M. (eds) (2027) <cite>Designing University Assessment for a World with Artificial Intelligence</cite>. Abingdon: Routledge. doi.org/10.4324/9781003780700. Open-access edition licensed CC BY-NC-ND 4.0. Criteria, scores and changes are this tool’s reading of the book, not the authors’ words; quotes are verbatim.</p>`;
}
/* tiny, escape-first markdown for the AI draft: headings, bullets, numbered lists, bold, paragraphs */
function md(src){
 const out = []; let list = null;
 const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>');
 const close = () => { if (list){ out.push(`</${list}>`); list = null; } };
 const lines = String(src).split(/\r?\n/);
 const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
 const isRule = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l || '');
 for (let i = 0; i < lines.length; i++){
  const l = lines[i].trimEnd(); let m;
  if (!l.trim()){ close(); continue; }
  if (l.includes('|') && isRule(lines[i + 1])){
   close(); const head = cells(l); const rows = []; i += 2;
   while (i < lines.length && lines[i].includes('|') && lines[i].trim()){ rows.push(cells(lines[i])); i++; }
   i--;
   out.push('<div class="mdtable"><table><thead><tr>' + head.map(c => `<th scope="col">${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
    rows.map(r => '<tr>' + head.map((_, k) => `<td>${inline(r[k] || '')}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
   continue;
  }
  if ((m = /^(#{1,4})\s+(.*)/.exec(l))){ close(); const n = Math.min(6, m[1].length + 2); out.push(`<h${n}>${inline(m[2])}</h${n}>`); }
  else if ((m = /^\s*[-*]\s+(.*)/.exec(l))){ if (list !== 'ul'){ close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
  else if ((m = /^\s*\d+[.)]\s+(.*)/.exec(l))){ if (list !== 'ol'){ close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
  else { close(); out.push(`<p>${inline(l)}</p>`); }
 }
 close(); return out.join('');
}
const slug = s => (s || 'assessment').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'assessment';
$('bcopy').onclick = () => copyText(briefMD(), 'Brief copied as Markdown');
$('bdl').onclick = () => {
 const url = URL.createObjectURL(new Blob([briefMD()], {type:'text/markdown'}));
 const a = document.createElement('a'); a.href = url; a.download = 'stress-test-' + slug(A.title) + '.md'; document.body.appendChild(a); a.click(); a.remove();
 setTimeout(() => URL.revokeObjectURL(url), 2000); toast('Brief downloaded');
};
$('bprint').onclick = () => { $('printout').innerHTML = $('preview').innerHTML; window.print(); };
$('bboard').onclick = () => {
 const ids = citedIds(currentPicks());
 if (!ids.length){ toast('Choose at least one change first'); return; }
 const b = store.get(BOARD) || {items:[], context:''}; if (!Array.isArray(b.items)) b.items = [];
 const before = JSON.parse(JSON.stringify(b)); let n = 0;
 ids.forEach(id => { if (!b.items.some(i => i.id === id)){ const m = M.MOVES.find(x => currentPicks().includes(x.id) && x.evidence.concat(x.care ? x.care.evidence : []).includes(id)); b.items.push({id, note: m ? 'Studio: ' + m.title : 'Studio'}); n++; } });
 if (!b.context) b.context = [A.title, A.discipline, M.FORMATS[A.format].label, A.weight !== '' ? A.weight + '%' : ''].filter(Boolean).join(', ');
 store.set(BOARD, b); navCount();
 toast(n ? `${n} point${n > 1 ? 's' : ''} pinned to your board` : 'They are already on your board', n ? () => { store.set(BOARD, before); navCount(); } : null);
};
$('bshare').onclick = () => copyText(location.href.split('#')[0] + '#s=' + b64e(JSON.stringify({A, picks})), 'Link copied. It contains your answers.');
function navCount(){ const b = store.get(BOARD); $('navcount').textContent = b && Array.isArray(b.items) ? b.items.length : 0; }
window.addEventListener('storage', e => { if (e.key === BOARD) navCount(); });

/* ---------- optional AI drafting through the Worker ---------- */
function candidates(pk){
 const ids = citedIds(pk);
 M.CRITERIA.forEach(c => c.evidence.forEach(i => { if (!ids.includes(i)) ids.push(i); }));
 const words = [A.discipline, M.FORMATS[A.format].noun].join(' ');
 DB.search(words).sort((a,b) => b.score - a.score).slice(0, 8).forEach(r => { if (r.score && !ids.includes(r.p.id)) ids.push(r.p.id); });
 return ids.slice(0, 40).map(P).filter(Boolean).map(p => ({id:p.id, title:p.title, summary:p.summary, actionable:p.actionable || '', chapter:p.chapter_number, pages:p.pages}));
}
function renderAI(){
 const o = $('aiOut');
 if (!ai){ o.innerHTML = ''; return; }
 if (ai.loading){ o.innerHTML = `<p class="small" role="status"><span class="spin" aria-hidden="true"></span> Claude is drafting. This can take up to a minute.</p>`; return; }
 if (ai.error){ o.innerHTML = `<p class="err" role="alert">${esc(ai.error)}</p>`; return; }
 o.innerHTML = `<p class="aiflag">Drafted by Claude Opus 5.5. Check it before you share it.</p>
  ${ai.summary ? `<p class="aisum">${esc(ai.summary)}</p>` : ''}
  <div class="aigrid"><div class="aimd panel">${md(ai.redesigned_brief || '')}</div>
  <div><h4>Why each change</h4><ol class="aich">${(ai.changes || []).map(c => `<li><b>${esc(c.change)}</b> ${esc(c.reason)}${chips(c.point_ids || [])}</li>`).join('')}</ol>
  ${(ai.questions || []).length ? `<h4>Questions for the academic</h4><ul>${ai.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}</div></div>
  <button type="button" class="link" id="aiClear">Remove the draft</button>`;
 $('aiClear').onclick = () => { ai = null; save(); render(); };
}
$('aiBtn').onclick = async () => {
 const pk = currentPicks();
 if (!A.brief.trim() && !A.outcome.trim()){ toast('Add the brief or the outcome first'); $('f-brief').focus(); return; }
 ai = {loading:true}; renderAI(); $('aiBtn').disabled = true;
 try {
  const body = {
   assessment: {title:A.title, discipline:A.discipline, level:A.level, weight:A.weight, brief:A.brief.slice(0, 12000), outcome:A.outcome.slice(0, 1500), format:M.FORMATS[A.format].label, supervision:A.supervision, ai_stance:M.STANCES[A.stance]},
   features: Object.fromEntries(['situated','drafts','processCrit','live','critique','aiStatement','conditions','multiple','detection'].map(k => [k, !!A[k]])),
   scores: Object.fromEntries(M.CRITERIA.map(c => [c.label, M.score(A).by[c.id].s])),
   changes: pk.map(id => { const m = M.MOVES.find(x => x.id === id); return {title:m.title, change:m.text(A), point_ids:m.evidence}; }),
   points: candidates(pk)
  };
  const r = await fetch(CFG.aiEndpoint, {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('The drafting service answered ' + r.status));
  const known = new Set(body.points.map(p => p.id));
  ai = {summary: String(j.summary || ''), redesigned_brief: String(j.redesigned_brief || ''),
   changes: (j.changes || []).slice(0, 12).map(c => ({change:String(c.change || ''), reason:String(c.reason || ''), point_ids:(c.point_ids || []).filter(i => known.has(i))})),
   questions: (j.questions || []).slice(0, 8).map(String)};
 } catch(err){ ai = {error: 'The draft did not come back. ' + err.message}; }
 $('aiBtn').disabled = false; save(); render();
};

/* ---------- examples ---------- */
$('examples').innerHTML = M.EXAMPLES.map((e,i) => `<button type="button" data-ex="${i}">${esc(e.label)}</button>`).join('');
$('examples').addEventListener('click', e => {
 const b = e.target.closest('[data-ex]'); if (!b) return;
 const before = {A: JSON.parse(JSON.stringify(A)), picks, ai};
 A = Object.assign(M.blank(), M.EXAMPLES[+b.dataset.ex].a); picks = null; ai = null; fillForm(); changed();
 toast('Example loaded', () => { A = before.A; picks = before.picks; ai = before.ai; fillForm(); changed(); });
});

/* ---------- boot ---------- */
buildForm();
const saved = store.get(KEY);
if (saved && saved.A){ A = Object.assign(M.blank(), saved.A); picks = Array.isArray(saved.picks) ? saved.picks : null; ai = saved.ai && !saved.ai.loading ? saved.ai : null; }
let shared = null;
const hm = /^#s=([\w-]+)/.exec(location.hash);
if (hm){ try { shared = JSON.parse(b64d(hm[1])); } catch(e) {} }
if (shared && shared.A){
 const before = {A, picks, ai};
 A = Object.assign(M.blank(), shared.A); picks = Array.isArray(shared.picks) ? shared.picks : null; ai = null;
 history.replaceState(null, '', location.pathname);
 setTimeout(() => toast('Loaded a shared stress test', () => { A = before.A; picks = before.picks; ai = before.ai; fillForm(); changed(); }), 300);
} else if (!saved){ A = Object.assign(M.blank(), M.EXAMPLES[0].a); }
fillForm(); navCount();
$('gsum').innerHTML = '<p class="small">Loading the book…</p>';
CompassData.load('../data/').then(db => {
 DB = db;
 const all = [];
 M.CRITERIA.forEach(c => all.push(...c.evidence)); M.MOVES.forEach(m => { all.push(...m.evidence); if (m.care) all.push(...m.care.evidence); });
 const miss = all.filter(i => !db.byId.has(i)); if (miss.length) console.warn('Studio cites unknown points:', miss);
 save(); render();
}).catch(err => { $('gsum').innerHTML = `<p class="err">The book data did not load. Reload the page. (${esc(err.message)})</p>`; });
})();
