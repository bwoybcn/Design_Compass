# Studio AI proxy (Cloudflare Worker)

This Worker lets the Stress-test studio ask Claude Opus 5.5 to draft a redesigned assessment brief. The Anthropic API key is stored as a Worker secret and never reaches the browser. Without it, the studio still works fully; only the "Draft with Claude" panel stays hidden.

## What it does

- Accepts `POST` requests only from the origins in `ALLOWED_ORIGINS` (set to `https://bwoybcn.github.io` in `wrangler.toml`).
- Limits each IP address to 5 drafts a minute (the `LIMITER` rate-limit binding).
- Rejects bodies over 80 KB and caps every field before building the prompt.
- Calls `claude-opus-5-5` with adaptive thinking at `medium` effort, structured JSON output, and the server-side refusal fallback. Citations are restricted by the schema to the point ids the page sent, and the page filters them again.
- Stores nothing. Each request is passed to Anthropic and the answer returned.

The origin check stops other websites using your key from visitors' browsers; it does not stop a determined script. The rate limit and a monthly spend limit on the Anthropic account are the backstop.

## Deploy (about ten minutes)

1. Create an API key at https://platform.claude.com (Settings, API keys). In Settings, Limits, set a monthly spend limit you are comfortable with.
2. Sign in to Cloudflare (a free account is enough), then from this folder run:

   ```bash
   npm install
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY   # paste the key when asked
   npx wrangler deploy
   ```

3. Wrangler prints the Worker's URL, such as `https://studio-ai-proxy.<your-subdomain>.workers.dev`.
4. Put that URL in `studio/config.js` as `aiEndpoint`, then push to `main` and `gh-pages`. The "Draft with Claude" panel appears on the studio page.

To switch AI off again, empty `aiEndpoint` or run `npx wrangler delete`.

## Cost

Opus 5.5 is billed at $4 per million input tokens and $20 per million output tokens. A draft sends roughly 6,000 to 9,000 input tokens and returns roughly 2,000 to 5,000 output tokens including thinking, so expect somewhere around 5 to 13 US cents per draft. Check usage in the Anthropic Console after the first few runs.
