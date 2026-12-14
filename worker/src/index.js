/* Stress-test studio AI proxy (Cloudflare Worker).
   Receives the studio's answers, asks Claude Opus 5.5 for a redesigned brief with cited reasons,
   and returns JSON. The Anthropic API key lives only in the Worker secret ANTHROPIC_API_KEY. */
import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5';
const MAX_BODY = 80_000; // bytes

const SYSTEM = `You help educational developers who are supporting an academic colleague to redesign one university assessment for a world where students have generative AI.

You work from the book "Designing University Assessment for a World with Artificial Intelligence" (Corbin, Nieminen, Tai, Walton and Bearman, eds, Routledge, 2027). You are given key points from it, each with an id. Ground every reason in those points and cite them only by the ids given. Never invent page numbers, quotes or ids, and do not quote the book.

The book's stance, which you share: no assessment is AI-proof and there is no single fix; start from what the task must let you infer about the student; prefer structural design changes (live conversation, staged work, process in the criteria, programme-level assurance) over rules, declarations or detection, which is unreliable and has harmed students; weigh fairness, workload and inclusion alongside security.

Write in plain UK English. The redesigned brief is addressed to students: clear, specific, kind in tone, with the structure, what to submit, how AI may be used and how it will be marked. Build on the changes the developer already chose; you may adjust them to fit the discipline, but say why. Keep the brief under 600 words.`;

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
const json = (obj, status, headers) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...headers } });
const str = (v, n) => String(v ?? '').slice(0, n);

function schemaFor(ids) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'redesigned_brief', 'changes', 'questions'],
    properties: {
      summary: { type: 'string', description: 'Two or three sentences for the developer: what the redesign does and why.' },
      redesigned_brief: { type: 'string', description: 'The student-facing assessment brief, in Markdown.' },
      changes: {
        type: 'array',
        description: 'Each design change and the reason for it.',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['change', 'reason', 'point_ids'],
          properties: {
            change: { type: 'string' },
            reason: { type: 'string' },
            point_ids: { type: 'array', items: { type: 'string', enum: ids } }
          }
        }
      },
      questions: { type: 'array', items: { type: 'string' }, description: 'Three to five questions for the developer to ask the academic.' }
    }
  };
}

function buildPrompt(b) {
  const a = b.assessment || {};
  const lines = [
    '## The assessment now',
    `Title: ${str(a.title, 200)}`, `Discipline: ${str(a.discipline, 120)}`, `Level: ${str(a.level, 80)}`,
    `Weighting: ${str(a.weight, 10)}% of the module`, `Format: ${str(a.format, 120)}`,
    `Supervision: ${str(a.supervision, 20)}`, `AI use stated in the task: ${str(a.ai_stance, 60)}`,
    `What a pass must show: ${str(a.outcome, 1500)}`, '', 'Brief as students see it:', str(a.brief, 12000), '',
    '## Design features already present',
    ...Object.entries(b.features || {}).slice(0, 12).map(([k, v]) => `- ${str(k, 40)}: ${v ? 'yes' : 'no'}`), '',
    '## Exposure scores from the studio (0 well protected, 100 very exposed)',
    ...Object.entries(b.scores || {}).slice(0, 8).map(([k, v]) => `- ${str(k, 80)}: ${Number(v) || 0}`), '',
    '## Changes the developer chose',
    ...(b.changes || []).slice(0, 12).map(c => `- ${str(c.title, 120)}: ${str(c.change, 600)} (points: ${(c.point_ids || []).slice(0, 6).map(x => str(x, 12)).join(', ')})`), '',
    '## Points from the book you may cite',
    ...(b.points || []).slice(0, 40).map(p => `- [${str(p.id, 12)}] ${str(p.title, 160)} (Ch. ${Number(p.chapter) || 0}). ${str(p.summary, 500)}${p.actionable ? ' In practice: ' + str(p.actionable, 400) : ''}`), '',
    'Draft the redesign now. Give the student-facing brief, the reason for each change with the ids of the points behind it, and questions for the developer to ask the academic.'
  ];
  return lines.join('\n');
}

export default {
  async fetch(request, env) {
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    if (!allowed.includes(origin)) return json({ error: 'This origin may not use the drafting service.' }, 403, {});
    const h = cors(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405, h);

    if (env.LIMITER) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.LIMITER.limit({ key: ip });
      if (!success) return json({ error: 'Too many drafts in a short time. Wait a minute and try again.' }, 429, h);
    }

    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: 'The request is too large. Shorten the brief.' }, 413, h);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: 'The request was not valid JSON.' }, 400, h); }
    const ids = [...new Set((body.points || []).slice(0, 40).map(p => str(p.id, 12)).filter(id => /^ch\d{2}-p\d{2}$/.test(id)))];
    if (!ids.length) return json({ error: 'No book points were sent.' }, 400, h);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    try {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: schemaFor(ids) } },
        system: SYSTEM,
        messages: [{ role: 'user', content: buildPrompt(body) }]
      });
      if (response.stop_reason === 'refusal') return json({ error: 'Claude declined to draft this one. Try rewording the brief.' }, 422, h);
      if (response.stop_reason === 'max_tokens') return json({ error: 'The draft ran too long. Try a shorter brief.' }, 502, h);
      const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
      let out;
      try { out = JSON.parse(text); } catch { return json({ error: 'The draft came back in an unexpected shape. Try again.' }, 502, h); }
      return json(out, 200, h);
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) return json({ error: 'The drafting service is busy. Try again in a minute.' }, 429, h);
      if (err instanceof Anthropic.AuthenticationError) return json({ error: 'The drafting service is not set up correctly.' }, 500, h);
      if (err instanceof Anthropic.BadRequestError) return json({ error: 'The drafting service could not read that request.' }, 400, h);
      if (err instanceof Anthropic.APIConnectionError) return json({ error: 'Could not reach Claude. Try again.' }, 502, h);
      if (err instanceof Anthropic.APIError) return json({ error: 'Claude returned an error (' + err.status + '). Try again.' }, 502, h);
      return json({ error: 'Something went wrong in the drafting service.' }, 500, h);
    }
  }
};
