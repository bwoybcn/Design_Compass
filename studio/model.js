/* Stress-test studio: the rule-based model.
   Criteria, scoring, redesign moves and the composer. No DOM, no AI: runs in the browser and in Node for tests.
   Every move cites point ids from data/points.json; the page checks they exist when it loads. */
(function (root) {
'use strict';

/* ---------- formats ---------- */
const FORMATS = {
 essay:     {label:'Essay or report (take-home)', noun:'essay', base:88, written:true},
 reflective:{label:'Reflective writing', noun:'reflective account', base:72, written:true},
 quiz:      {label:'Online quiz or test (unsupervised)', noun:'online test', base:86, written:false},
 coding:    {label:'Coding or technical project', noun:'project', base:84, written:false},
 portfolio: {label:'Portfolio', noun:'portfolio', base:66, written:true},
 group:     {label:'Group project', noun:'group project', base:62, written:true},
 recorded:  {label:'Presentation (pre-recorded or read out)', noun:'presentation', base:70, written:false},
 exam:      {label:'Exam (in person, invigilated)', noun:'exam', base:22, written:true, supervised:true},
 oral:      {label:'Live oral, viva or interactive oral', noun:'oral', base:18, written:false, live:true},
 practical: {label:'Observed practical, lab, clinical or performance', noun:'practical assessment', base:20, written:false, supervised:true, live:true}
};

const STANCES = {
 none:    'Not stated',
 banned:  'Not allowed',
 parts:   'Allowed for some parts',
 ack:     'Allowed with acknowledgement',
 required:'Required and assessed'
};

const LEVELS = ['Foundation or first year', 'Intermediate years', 'Final year', 'Postgraduate taught', 'Postgraduate research'];

/* ---------- default answers ---------- */
function blank(){
 return {title:'', discipline:'', level:'', brief:'', outcome:'', format:'essay', supervision:'none', weight:50,
  situated:false, drafts:false, processCrit:false, live:false, critique:false, aiStatement:false,
  multiple:false, detection:false, conditions:false, stance:'none'};
}

const clamp = v => Math.max(0, Math.min(100, Math.round(v)));
const isLive = A => A.live || !!FORMATS[A.format].live;
const supervised = A => A.supervision === 'full' || !!FORMATS[A.format].supervised;

/* ---------- criteria ---------- */
const CRITERIA = [
 {id:'completion', short:'Completion', label:'Could AI complete it?', weight:.24,
  q:'Could a student hand most of the graded work to AI and still pass?',
  evidence:['ch01-p12','ch08-p13','ch02-p17'],
  score(A){
   const f = FORMATS[A.format], why = [];
   let s = f.base;
   why.push(f.label + ' starts at ' + f.base + '.');
   if (A.supervision === 'full' && !f.supervised){ s = Math.min(s, 24); why.push('Fully supervised conditions cap it.'); }
   else if (A.supervision === 'part'){ s *= .72; why.push('Part of it is done under supervision.'); }
   if (A.situated){ s -= 14; why.push('Tied to local, personal or in-class material.'); }
   if (A.drafts){ s -= 8; why.push('Work in progress is seen along the way.'); }
   if (A.processCrit){ s -= 8; why.push('The marks reward process, not only the product.'); }
   if (A.live && !f.live){ s -= 26; why.push('Students explain their work live.'); }
   return {s:clamp(s), why};
  }},
 {id:'assurance', short:'Assurance', label:'Is there a moment you can trust?', weight:.24,
  q:'Is there a point where you can see what the student can do themselves, in proportion to the stakes?',
  evidence:['ch08-p05','ch01-p26','ch03-p24'],
  score(A){
   const f = FORMATS[A.format], why = [];
   let s;
   if (supervised(A) || f.live){ s = 22; why.push('Students are seen doing the work.'); }
   else if (A.supervision === 'part'){ s = 52; why.push('Only part of it is supervised.'); }
   else { s = 88; why.push('Nothing in it is done where you can see it.'); }
   if (A.live && !f.live){ s -= 42; why.push('A live conversation lets you probe their understanding.'); }
   if (A.multiple){ s -= 16; why.push('Other tasks assess the same outcome.'); }
   const w = +A.weight || 0;
   if (w >= 40){ s += 8; why.push('It carries ' + w + '% of the grade.'); }
   else if (w && w <= 20){ s *= .7; why.push('At ' + w + '% the stakes are modest.'); }
   return {s:clamp(s), why};
  }},
 {id:'process', short:'Process', label:'Can you see how it was made?', weight:.15,
  q:'Does the design show how the work came together, or only the finished product?',
  evidence:['ch15-p26','ch14-p10','ch11-p25'],
  score(A){
   const why = [];
   const f = FORMATS[A.format];
   let s = f.live ? 46 : f.supervised ? 56 : 86;
   if (f.live) why.push('A live format shows some of the thinking.');
   else if (f.supervised) why.push('Supervised, but only the final answers are marked.');
   else why.push('Only the finished product is marked by default.');
   if (A.drafts){ s -= 30; why.push('Drafts or checkpoints show the work developing.'); }
   if (A.processCrit){ s -= 28; why.push('Process counts in the criteria.'); }
   if (A.aiStatement){ s -= 12; why.push('Students account for their AI use.'); }
   if (A.live && !FORMATS[A.format].live){ s -= 14; why.push('Students talk through how they worked.'); }
   return {s:clamp(s), why};
  }},
 {id:'clarity', short:'Clarity', label:'Are the AI rules clear and workable?', weight:.12,
  q:'Do students know which tools they may use and why, without relying on detection to enforce it?',
  evidence:['ch14-p05','ch03-p22','ch06-p16'],
  score(A){
   const why = [];
   const base = {none:82, banned: supervised(A) ? 26 : 84, parts:42, ack:36, required:22};
   let s = base[A.stance];
   if (A.stance === 'none') why.push('Students have to guess what is allowed.');
   else if (A.stance === 'banned' && !supervised(A)) why.push('A ban on unsupervised work cannot be checked, so use goes underground.');
   else why.push('The AI stance is "' + STANCES[A.stance].toLowerCase() + '".');
   if (A.detection){ s += 14; why.push('It leans on AI detection, which is unreliable.'); }
   if (A.conditions){ s -= 16; why.push('The outcomes say whether AI is part of the conditions.'); }
   if (A.aiStatement){ s -= 8; why.push('An AI-use statement makes expectations concrete.'); }
   return {s:clamp(s), why};
  }},
 {id:'judgement', short:'Judgement', label:'Does it build judgement about AI?', weight:.12,
  q:'Does the task ask students to judge AI output, their own work or their own AI use?',
  evidence:['ch01-p29','ch13-p22','ch17-p21'],
  score(A){
   const why = [];
   let s = 80;
   if (A.critique){ s -= 42; why.push('Students evaluate AI output or their own AI use.'); }
   else why.push('Nothing asks students to judge AI or their own use of it.');
   if (A.stance === 'required'){ s -= 10; why.push('AI use is part of the task.'); }
   if (A.aiStatement){ s -= 10; why.push('Attribution asks for some reflection.'); }
   if (isLive(A)){ s -= 12; why.push('A live exchange can probe their reasoning.'); }
   if (A.drafts){ s -= 8; why.push('Feedback on drafts gives a chance to self-assess.'); }
   return {s:clamp(s), why};
  }},
 {id:'programme', short:'Programme', label:'Is it carrying too much alone?', weight:.13,
  q:'Is this task the only evidence for its outcome, or one moment in a programme of assessment?',
  evidence:['ch01-p24','ch01-p17','ch02-p26'],
  score(A){
   const why = [];
   let s = 70;
   if (A.multiple){ s -= 40; why.push('Other tasks in the programme assess the same outcome.'); }
   else why.push('It looks like the only evidence for its outcome.');
   const w = +A.weight || 0;
   if (w >= 50){ s += 18; why.push('At ' + w + '% a lot rides on one task.'); }
   else if (w && w <= 20){ s -= 18; why.push('At ' + w + '% it is one piece among several.'); }
   return {s:clamp(s), why};
  }}
];

function score(A){
 const by = {}; let total = 0;
 for (const c of CRITERIA){ const r = c.score(A); by[c.id] = r; total += r.s * c.weight; }
 return {by, total: clamp(total)};
}

function band(s){
 if (s >= 75) return {key:'severe', label:'Very exposed'};
 if (s >= 55) return {key:'high', label:'Exposed'};
 if (s >= 35) return {key:'mod', label:'Partly exposed'};
 return {key:'low', label:'Well protected'};
}

/* ---------- moves ---------- */
/* when(A): does the move apply; patch(A): the answers after the move; text(A): the concrete change.
   ask: a question to put to the academic. care: a caution, with its own evidence. */
const MOVES = [
 {id:'outcome', crit:'clarity', title:'Start from what a pass must show',
  when: A => !A.conditions,
  patch: A => ({conditions:true}),
  text: A => `Rewrite the outcome so it names the capability and the conditions: ${A.outcome ? '“' + A.outcome.trim().replace(/[.\s]+$/,'') + '”, ' : 'what the student can do, '}and whether they show it with generally available AI tools or without them.`,
  why: 'Before changing the format, agree what inference the task has to support and whether AI has changed it. An outcome that states its conditions makes every later choice easier to justify.',
  ask: 'In one sentence, what should a pass on this task let you say about a student?',
  evidence:['ch03-p26','ch01-p20','ch04-p21'],
  care:null},
 {id:'live', crit:'assurance', title:'Add a short live conversation about the work',
  when: A => !isLive(A) && !['exam','quiz'].includes(A.format),
  patch: A => ({live:true}),
  text: A => `Follow the ${FORMATS[A.format].noun} with a 10 to 15 minute interactive oral. Students explain the choices they made and answer follow-up questions about their own work. Keep it a real exchange, not a read-out or a recall quiz.`,
  why: 'A live exchange lets you vouch for the student’s understanding rather than the product alone, and it can surface ways of knowing that writing hides. Interactive orals have been run at scale for cohorts of up to about 200.',
  ask: 'Could you find 10 to 15 minutes per student, or share the load across the teaching team?',
  evidence:['ch12-p13','ch08-p22','ch12-p14'],
  care:{text:'Plan for fairness and reliability with calibration and moderation rather than a rigid script, and plan for students who cannot show their knowledge well by speaking.', evidence:['ch12-p15','ch13-p26']}},
 {id:'stage', crit:'process', title:'Stage it with checkpoints',
  when: A => !A.drafts && !['exam','quiz'].includes(A.format),
  patch: A => ({drafts:true}),
  text: A => `Split the ${FORMATS[A.format].noun} into stages: a short plan or proposal, a work-in-progress check with feedback, then the final submission. Map the weeks from the student’s side and keep each checkpoint small.`,
  why: 'Checkpoints let you take part in the work as it unfolds, so you can vouch for the working and not only the work. GenAI is incapable of slowness, so pacing and pauses change what students actually do each week.',
  ask: 'Where in the teaching weeks could a checkpoint sit without adding much marking?',
  evidence:['ch10-p26','ch11-p25','ch09-p29'],
  care:{text:'Keep checkpoints realistic for students with work, caring and health demands.', evidence:['ch10-p01']}},
 {id:'process', crit:'process', title:'Mark the process, not only the product',
  when: A => !A.processCrit,
  patch: A => ({processCrit:true}),
  text: A => `Add a criterion for the quality of the process: the decisions the student made, how they used feedback, and how they worked through difficulty. Give it real weight in the rubric.`,
  why: 'If the criteria reward only a final product, students will reasonably discount the process and offload it, and any added restriction feels arbitrary. Rewarding evidence of the learning process changes that incentive.',
  ask: 'What would good process look like in this discipline, and could it be evidenced in a page or a log?',
  evidence:['ch15-p26','ch14-p10','ch00-p22'],
  care:null},
 {id:'situate', crit:'completion', title:'Tie it to local, personal or in-class material',
  when: A => !A.situated,
  patch: A => ({situated:true}),
  text: A => `Anchor the ${FORMATS[A.format].noun} in material a general-purpose model does not have: data from a class activity, a placement or local case, a partner’s real artefact, or the student’s own earlier work.`,
  why: 'Locally contextualised, authentic tasks are among the book’s practical strategies, and working with real professional artefacts lets students show critical engagement with AI in context.',
  ask: 'Is there a local case, dataset, partner or class activity this task could be built around?',
  evidence:['ch09-p29','ch17-p21','ch08-p14'],
  care:{text:'Context alone is not security: students can paste the context into a tool. Test whether AI could still complete the task.', evidence:['ch01-p12']}},
 {id:'rules', crit:'clarity', title:'Say which tools are allowed, and why',
  when: A => A.stance === 'none' || (A.stance === 'banned' && !supervised(A)),
  patch: A => ({stance:'ack'}),
  text: A => `Replace ${A.stance === 'banned' ? 'the ban' : 'the silence'} with a short statement of which tools students may use for which parts of the task, tied to the tools used in the discipline, and that they remain responsible for the work. Phrase it as guidance, not threat.`,
  why: 'Every task admits some tools, so the real decision is which ones. A ban on unsupervised work cannot be enforced and just makes AI use invisible. Students can share control with AI and still keep full responsibility.',
  ask: 'Which uses of AI would undermine what this task must show, and which would not?',
  evidence:['ch14-p05','ch03-p22','ch16-p26'],
  care:{text:'Even explicit permission can be distrusted when expectations differ across modules, so say it in class too.', evidence:['ch00-p08','ch10-p13']}},
 {id:'attrib', crit:'clarity', title:'Ask for an AI-use and attribution statement',
  when: A => !A.aiStatement,
  patch: A => ({aiStatement:true}),
  text: A => `Ask students to submit a short statement with the work: which tools and sources they used, for what, and what they did with the output. Treat it as part of the learning, not a confession form.`,
  why: 'An AI-use statement is one of the book’s concrete strategies, and attribution itself asks students to reflect on their intellectual lineage and judge which sources deserve weight.',
  ask: 'Would you rather students describe their AI use in a short statement, or show it in a log or prompt history?',
  evidence:['ch09-p29','ch16-p22','ch06-p26'],
  care:{text:'A statement is a discursive measure. On its own it does not assure learning, so pair it with a structural change.', evidence:['ch03-p24']}},
 {id:'critique', crit:'judgement', title:'Build in a judgement task',
  when: A => !A.critique,
  patch: A => ({critique:true}),
  text: A => `Add a short component in which students judge AI: critique an AI-generated answer to part of the task, or evaluate their own AI use and say what they could and could not have done without it.`,
  why: 'Using GenAI is itself a series of evaluative judgements, and that judgement needs deliberate, repeated practice. Self-assessment of one’s own AI use builds it, including its ethical side.',
  ask: 'Where do professionals in this field have to judge machine output, and could students practise that here?',
  evidence:['ch01-p29','ch13-p22','ch01-p28'],
  care:null},
 {id:'detect', crit:'clarity', title:'Stop relying on AI detection',
  when: A => A.detection,
  patch: A => ({detection:false}),
  text: A => `Drop AI-detection scores as evidence of misconduct. Put the effort into teaching how to use and acknowledge sources well, and into the design changes above.`,
  why: 'Detection tools are not reliable or stable, address only one framing of the problem and have harmed students. Direct teaching reduces plagiarism more than detection does.',
  ask: 'What happens today when a detector flags a submission, and who checks it?',
  evidence:['ch00-p17','ch06-p16','ch16-p06'],
  care:{text:'Suspicion falls unequally, for example on students with disabilities, so review existing misconduct processes too.', evidence:['ch13-p15']}},
 {id:'programme', crit:'programme', title:'Secure the key moment, not every task',
  when: A => !A.multiple,
  patch: A => ({multiple:true}),
  text: A => `With the course team, map where this outcome is assessed across the programme. Secure one well-chosen moment for it, and let other tasks, this one included if it suits, focus on learning.`,
  why: 'Programme-wide assessment asks which key moments are needed to assure the degree and secures those selectively. Whole-of-programme design is described as the most credible, if challenging, option.',
  ask: 'Which other modules assess this outcome, and who would need to be in the room to map it?',
  evidence:['ch08-p05','ch01-p24','ch01-p17'],
  care:{text:'This needs course-team time and a mapping exercise. It will not happen inside one module this term.', evidence:['ch08-p13']}},
 {id:'stakes', crit:'programme', title:'Lower the stakes of the open task',
  when: A => !supervised(A) && !isLive(A) && (+A.weight || 0) >= 40,
  patch: A => ({weight:20}),
  text: A => `Reduce the weighting of the unsupervised ${FORMATS[A.format].noun} to around 20% or make it formative with feedback, and move the assurance weight to a secured or live component.`,
  why: 'Earlier, open tasks can emphasise feedback while assurance is concentrated later, in less but better-protected assessment. Non-graded and formative tasks are often overlooked routes to the book’s aims.',
  ask: 'If this task were mostly for feedback, where would the grade come from instead?',
  evidence:['ch01-p26','ch18-p22','ch02-p26'],
  care:null},
 {id:'supervise', crit:'assurance', title:'Add a short supervised component',
  when: A => A.supervision === 'none' && !FORMATS[A.format].supervised && !FORMATS[A.format].live,
  patch: A => ({supervision:'part'}),
  text: A => `Add one short in-class element, such as a timed write-up of a section, an in-class analysis of new material or a supervised reflection on the ${FORMATS[A.format].noun}.`,
  why: 'While the deeper questions stay open, structural changes that assure learning through security are more dependable than instructions to students.',
  ask: 'Is there a teaching session where students could do one part of this under observation?',
  evidence:['ch03-p24','ch08-p02'],
  care:{text:'Controlled conditions inhibit misuse but cannot assure every outcome, live settings are not immune to technology, and in-person sessions can cost remote and disabled students.', evidence:['ch01-p19','ch15-p13']}}
];

const FALLBACK = {title:'If nothing can change this year', text:'Talk with students about the assessment: explain why it is set as it is, what AI means for their learning in it, and hear their views. Use what you learn to plan next year’s redesign.',
 evidence:['ch18-p23','ch10-p13']};

const OPENERS = [
 {q:'In big-picture terms, what should graduates of this programme be able to do, and where does this task sit in that trajectory?', evidence:['ch18-p10']},
 {q:'How do you frame the problem: integrity, a mismatch with how the discipline now works, or the student experience?', evidence:['ch00-p13']}
];

function applyMoves(A, ids){
 let B = Object.assign({}, A);
 for (const id of ids){ const m = MOVES.find(x => x.id === id); if (m && m.when(A)) B = Object.assign(B, m.patch(B)); }
 return B;
}

/* Rank applicable moves by how much each lowers the total on its own. */
function rank(A){
 const base = score(A).total;
 return MOVES.filter(m => m.when(A)).map(m => ({m, gain: base - score(applyMoves(A, [m.id])).total}))
  .sort((a,b) => b.gain - a.gain || MOVES.indexOf(a.m) - MOVES.indexOf(b.m));
}

/* The default selection: the outcome move, then a greedy pick by marginal gain that prefers
   spreading across criteria, up to six moves in all; detection and missing AI rules always make the list. */
function suggest(A){
 const pick = [], covered = new Set();
 const avail = MOVES.filter(m => m.when(A));
 for (const id of ['outcome','detect','rules']) if (avail.some(m => m.id === id)){ pick.push(id); covered.add('clarity'); }
 const EXCL = {live:'supervise', supervise:'live'};
 while (pick.length < 6){
  const cur = score(applyMoves(A, pick)).total;
  let best = null, bestV = 0;
  for (const m of avail){
   if (pick.includes(m.id) || pick.includes(EXCL[m.id])) continue;
   const g = cur - score(applyMoves(A, pick.concat(m.id))).total;
   const v = covered.has(m.crit) ? g * .55 : g;
   if (v > bestV){ best = m; bestV = v; }
  }
  if (!best || bestV < 2) break;
  pick.push(best.id); covered.add(best.crit);
 }
 return pick;
}

/* ---------- the composer: a redesigned structure ---------- */
function compose(A, ids){
 const on = id => ids.includes(id) && MOVES.find(m => m.id === id).when(A);
 const B = applyMoves(A, ids), f = FORMATS[A.format];
 const parts = [];
 if (on('stage')) parts.push({name:'Plan or proposal, with feedback', w:'formative or 5%', pct:5, note:'Short. Feedback, not a grade, is the point.'});
 let main = f.noun.charAt(0).toUpperCase() + f.noun.slice(1);
 const mods = [];
 if (on('situate')) mods.push('built on local or in-class material');
 if (on('supervise')) mods.push('one section done in class');
 parts.push({name: main + (mods.length ? ' (' + mods.join('; ') + ')' : ''), w:'', main:true,
  note: on('process') ? 'Rubric includes a process criterion.' : ''});
 if (on('critique')) parts.push({name:'Judgement task: critique an AI answer or your own AI use', w:'10%', pct:10, note:'Can sit inside the reflection or appendix.'});
 if (on('attrib')) parts.push({name:'AI-use and attribution statement', w:'unweighted, required', note:'Which tools and sources, for what, and what was done with them.'});
 if (on('live')) parts.push({name:'Interactive oral on the submitted work (10–15 min)', w:'about 25%', pct:25, note:'Explain choices; answer follow-up questions.'});
 // suggested split of this task's marks
 const used = parts.reduce((n, p) => n + (p.pct || 0), 0);
 const mainPart = parts.find(p => p.main);
 mainPart.w = used ? 'about ' + (100 - used) + '%' : '100%';
 const lines = [];
 if (on('outcome')) lines.push('The outcome states whether it is shown with or without AI tools.');
 if (B.stance !== A.stance) lines.push('AI guidance: tools allowed with acknowledgement, the student stays responsible.');
 else lines.push('AI guidance: ' + STANCES[A.stance].toLowerCase() + '.');
 if (on('detect')) lines.push('No AI-detection scores used as evidence.');
 if (on('stakes')) lines.push('Weighting of the open task drops to about 20% of the module, or it becomes formative.');
 if (on('programme')) lines.push('Course team maps this outcome across the programme and secures one key moment.');
 return {parts, lines, after: B};
}

/* ---------- reading a brief (rule-based hints, never final) ---------- */
function sniff(text){
 const t = ' ' + String(text || '').toLowerCase() + ' ';
 const out = {}, has = re => re.test(t);
 if (has(/\b(viva|interactive oral|oral exam|oral assessment|interview)\b/)) out.format = 'oral';
 else if (has(/\b(invigilated|exam hall|closed[- ]book|in-person exam|examination)\b/)) out.format = 'exam';
 else if (has(/\b(osce|placement observation|practical exam|lab practical|performance)\b/)) out.format = 'practical';
 else if (has(/\b(quiz(?:zes)?|multiple[- ]choice|mcq|online test)\b/)) out.format = 'quiz';
 else if (has(/\b(portfolio|e-portfolio)\b/)) out.format = 'portfolio';
 else if (has(/\b(group project|in groups|group work|team project)\b/)) out.format = 'group';
 else if (has(/\b(coding|programming|source code|write code|software|repository|github|jupyter|notebook)\b/)) out.format = 'coding';
 else if (has(/\b(presentation|video|podcast|poster)\b/)) out.format = 'recorded';
 else if (has(/\b(reflective|reflection|reflect on|learning journal)\b/)) out.format = 'reflective';
 else if (has(/\b(essay|report|dissertation|assignment|literature review|case study)\b/)) out.format = 'essay';
 const w = t.match(/(\d{1,3})\s?%/); if (w && +w[1] > 0 && +w[1] <= 100) out.weight = +w[1];
 const words = t.match(/(\d{1,2}[,.]?\d{3}|\d{3,4})\s?(-|to)?\s?(word)/); if (words) out.words = words[1].replace(/[,.]/,'');
 if (has(/\b(drafts?|proposal|outline|checkpoints?|formative feedback|work[- ]in[- ]progress|milestones?)\b/)) out.drafts = true;
 if (has(/\b(viva|follow-up questions|questioning|oral defen[cs]e|q ?& ?a|interactive oral)\b/)) out.live = true;
 if (has(/\b(turnitin|ai detect|detection software|gptzero|originality report)\b/)) out.detection = true;
 if (has(/\b(declare|declaration|acknowledge|acknowledgement|ai statement|ai use statement|cover sheet)\b/) && has(/\b(ai|genai|chatgpt|copilot|generative)\b/)) out.aiStatement = true;
 if (has(/\b(placement|local|your own (data|experience|practice)|fieldwork|in class|class activity|community partner|client)\b/)) out.situated = true;
 if (has(/\b(critique|evaluate|critically assess)\b.{0,60}\b(ai|chatgpt|generated|output)\b/)) out.critique = true;
 if (has(/\b(must not|may not|not permitted|prohibited|not allowed|banned)\b.{0,60}\b(ai|chatgpt|genai|generative)\b/)) out.stance = 'banned';
 else if (has(/\b(required to use|must use|use (chatgpt|copilot|an ai|genai))\b/)) out.stance = 'required';
 else if (has(/\b(ai|chatgpt|genai|generative)\b.{0,80}\b(permitted|allowed|may use|can use)\b/) || has(/\b(permitted|allowed|may use|can use)\b.{0,80}\b(ai|chatgpt|genai|generative)\b/)) out.stance = out.aiStatement ? 'ack' : 'parts';
 if (has(/\b(invigilated|supervised|in class|in-class|timed|exam hall)\b/) && out.format !== 'exam') out.supervision = 'part';
 if (out.format === 'exam') out.supervision = 'full';
 Object.assign(out, sniffMeta(text));
 return out;
}

/* Title, discipline, level and outcome from a full brief document (keeps case). */
function sniffMeta(text){
 const src = String(text || '').replace(/\r/g, '');
 const lines = src.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
 const out = {}, clip = (s, n) => s.replace(/^[\s:–—-]+|[\s.;,:–—-]+$/g, '').slice(0, n).trim();
 const field = re => { for (const l of lines){ const m = re.exec(l); if (m && clip(m[1], 200)) return clip(m[1], 200); } return ''; };
 // title: module code + module/assessment name
 const code = (src.match(/\b([A-Z]{2,5}[ -]?\d{3,5}[A-Z]?)\b/) || [])[1] || '';
 const mod = field(/^(?:module(?: title| name)?|unit(?: title)?|course(?: title)?)\s*[:\-–]\s*(.+)$/i);
 const task = field(/^(?:assessment(?: title| name| task)?|assignment(?: title)?|task(?: title)?)\s*[:\-–]\s*(.+)$/i);
 let title = [code && !(mod + task).includes(code) ? code : '', mod, task].filter(Boolean).join(' ').replace(/\s+/g, ' ');
 if (!mod && !task && code){ const l = lines.find(x => x.includes(code)); if (l) title = l.slice(l.indexOf(code)).split(/[.!?](\s|$)/)[0]; }
 if (title) out.title = clip(title, 90);
 // discipline
 let d = field(/^(?:discipline|subject(?: area)?|programme|program|course of study)\s*[:\-–]\s*(.+)$/i);
 if (!d){ const m = src.match(/\b(?:School|Department|Faculty|Institute) of ([A-Z][A-Za-z&,' ]{2,60}?)(?=[\n.,;(]|\s{2}|$)/); if (m) d = m[1]; }
 if (d) out.discipline = clip(d.replace(/^(BSc|BA|BEng|LLB|MSc|MA|MBA|MEng|PGCert|PGDip)\s*(\(Hons\))?\s*/i, ''), 60);
 // level
 const t = src.toLowerCase(); let lv = '';
 const fheq = t.match(/\b(?:fheq |rqf )?level\s*([3-8])\b/);
 if (fheq) lv = {3:0, 4:0, 5:1, 6:2, 7:3, 8:4}[fheq[1]];
 else if (/\b(phd|doctoral|postgraduate research|pgr)\b/.test(t)) lv = 4;
 else if (/\b(msc|m\.sc|\bma\b|mba|postgraduate taught|pgt|master'?s)\b/.test(t)) lv = 3;
 else if (/\b(final[- ]year|year 3|third[- ]year|year three)\b/.test(t)) lv = 2;
 else if (/\b(year 2|second[- ]year|year two)\b/.test(t)) lv = 1;
 else if (/\b(year 1|first[- ]year|year one|foundation year|year 0)\b/.test(t)) lv = 0;
 if (lv !== '' && lv !== undefined) out.level = LEVELS[lv];
 // outcome: items after a learning outcomes heading, or a "will be able to" sentence
 const hi = lines.findIndex(l => /\b(intended )?learning outcomes?\b|\bILOs?\b|\boutcomes? (assessed|covered)\b/i.test(l) && l.length < 120);
 const items = [];
 if (hi >= 0){
  const inl = lines[hi].split(/outcomes?[^:]*:/i)[1]; if (inl && inl.trim().length > 15) items.push(inl);
  for (let i = hi + 1; i < lines.length && items.length < 3; i++){
   const l = lines[i];
   if (/^(\d+[.)]|[-•*▪●–]|\(?[a-z]\)|lo ?\d+[:.)]?|ilo ?\d+[:.)]?)\s*/i.test(l) || /^[A-Z][a-z]+ /.test(l) && l.length > 20 && l.length < 300) items.push(l.replace(/^(\d+[.)]|[-•*▪●–]|\(?[a-z]\)|i?lo ?\d+[:.)]?)\s*/i, ''));
   else if (items.length) break;
   if (/^(assessment|task|brief|submission|marking|criteria|word count|deadline)\b/i.test(l)) break;
  }
 }
 if (!items.length){ const m = src.replace(/\s+/g, ' ').match(/(?:will|should) be able to:?\s*(.{15,300}?[.;])/i); if (m) items.push(m[1]); }
 if (items.length) out.outcome = (o => o.charAt(0).toUpperCase() + o.slice(1))(clip(items.slice(0, 3).map(x => clip(x, 200)).join('; '), 500) + '.');
 return out;
}

/* ---------- examples for workshops ---------- */
const EXAMPLES = [
 {key:'essay', label:'Take-home essay, History', a:{title:'HIS2104 Empire and memory: essay', discipline:'History', level:'Intermediate years', weight:60, format:'essay', supervision:'none', stance:'none', detection:true,
  outcome:'Construct a historical argument from primary and secondary sources.',
  brief:'Write a 3,000-word essay answering one of the set questions on the memory of empire in post-war Britain. Use at least eight scholarly sources. Submit through Turnitin by week 11. Worth 60% of the module.'}},
 {key:'quiz', label:'Online quiz, Biology', a:{title:'BIO1003 Cell biology weekly quizzes', discipline:'Biological sciences', level:'Foundation or first year', weight:30, format:'quiz', supervision:'none', stance:'banned',
  outcome:'Explain core processes of cell biology and apply them to unfamiliar examples.',
  brief:'Ten online multiple-choice quizzes, open for 48 hours each, taken on the VLE. Students must not use AI tools or other people. Together worth 30% of the module.'}},
 {key:'portfolio', label:'Placement portfolio, Nursing', a:{title:'NUR3020 Reflective practice portfolio', discipline:'Nursing', level:'Final year', weight:100, format:'portfolio', supervision:'none', stance:'parts', situated:true,
  outcome:'Critically reflect on their own clinical practice using an evidence base.',
  brief:'A portfolio of four reflective accounts from your placement using Gibbs’ cycle, with an action plan. You may use AI tools for grammar and structure only. 100% of the module.'}}
];

const API = {FORMATS, STANCES, LEVELS, CRITERIA, MOVES, FALLBACK, OPENERS, EXAMPLES, blank, score, band, rank, suggest, applyMoves, compose, sniff};
if (typeof module === 'object' && module.exports) module.exports = API; else root.StudioModel = API;
})(this);
