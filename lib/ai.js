// One grounded answer from Claude, with live web search and fetch across the
// open web (minus a short list of known health-misinformation sites). Uses a
// direct Anthropic key when set, otherwise the Vercel AI Gateway authenticated
// by the deployment's OIDC token.
import Anthropic from '@anthropic-ai/sdk';

// Medical bodies, guideline societies and journals. Search is no longer limited
// to these: they mark a source as a medical body when it is shown, and the
// prompt tells Leffy to prefer them.
export const TRUSTED_DOMAINS = [
  'heartfoundation.org.au', 'healthdirect.gov.au', 'racgp.org.au', 'betterhealth.vic.gov.au',
  'health.vic.gov.au', 'health.gov.au', 'pbs.gov.au', 'mbsonline.gov.au', 'msac.gov.au',
  'servicesaustralia.gov.au', 'tga.gov.au', 'nps.org.au', 'tg.org.au', 'mja.com.au', 'csanz.edu.au',
  'vved.org.au', 'thermh.org.au', 'alfredhealth.org.au', 'austin.org.au', 'diabetesaustralia.com.au',
  'kidney.org.au', 'stroke.org.au', 'escardio.org', 'acc.org', 'jacc.org', 'ahajournals.org',
  'heart.org', 'nih.gov', 'medlineplus.gov', 'nhs.uk', 'nice.org.uk', 'mayoclinic.org',
  'clevelandclinic.org', 'uspreventiveservicestaskforce.org', 'cochranelibrary.com', 'bmj.com',
  'thelancet.com', 'nejm.org', 'jamanetwork.com', 'academic.oup.com', 'springer.com', 'ndph.ox.ac.uk',
];

// Never read: sites known for health misinformation or for selling cures.
export const BLOCKED_DOMAINS = [
  'naturalnews.com', 'mercola.com', 'greenmedinfo.com', 'healthimpactnews.com', 'childrenshealthdefense.org',
  'infowars.com', 'thetruthaboutcancer.com', 'drjockers.com', 'drsinatra.com', 'bulletproof.com',
];

const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const under = (h, d) => h === d || h.endsWith('.' + d);
// "medical" for a health body, guideline society, journal or government
// health site; "web" for anything else.
export function sourceTier(url) {
  const h = host(url);
  if (!h) return 'web';
  if (TRUSTED_DOMAINS.some(d => under(h, d))) return 'medical';
  if (/\.(gov|gov\.au|nhs\.uk|gov\.uk)$/.test(h) || /(^|\.)(who\.int|cochrane\.org)$/.test(h)) return 'medical';
  return 'web';
}
export const siteOf = host;

const DIRECT_MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const GATEWAY_MODEL = process.env.AI_GATEWAY_MODEL || 'anthropic/claude-opus-5.5';

function gatewayToken(req) {
  return process.env.AI_GATEWAY_API_KEY || req?.headers?.['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN;
}

export function aiProvider(req) {
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  return gatewayToken(req) ? 'gateway' : null;
}

function client(req) {
  if (process.env.ANTHROPIC_API_KEY) return { c: new Anthropic({ timeout: 150000, maxRetries: 1 }), model: DIRECT_MODEL };
  return { c: new Anthropic({ apiKey: gatewayToken(req), baseURL: 'https://ai-gateway.vercel.sh', timeout: 150000, maxRetries: 1 }), model: GATEWAY_MODEL };
}

// Tool sets from richest to plainest. If the route rejects one, try the next.
// The open web, localised to Melbourne, with misinformation sites blocked.
const LOCATION = { type: 'approximate', city: 'Melbourne', region: 'Victoria', country: 'AU', timezone: 'Australia/Melbourne' };
const SEARCHES = 6, FETCHES = 4;
const openWeb = (search, fetch) => [
  { type: search, name: 'web_search', max_uses: SEARCHES, blocked_domains: BLOCKED_DOMAINS, user_location: LOCATION },
  { type: fetch, name: 'web_fetch', max_uses: FETCHES, blocked_domains: BLOCKED_DOMAINS, max_content_tokens: 20000 },
];
export const TOOLSETS = [
  { name: 'web', tools: openWeb('web_search_20260318', 'web_fetch_20260318') },
  { name: 'web-0209', tools: openWeb('web_search_20260209', 'web_fetch_20260209') },
  { name: 'web-basic', tools: openWeb('web_search_20250305', 'web_fetch_20250910') },
  { name: 'search', tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: SEARCHES, blocked_domains: BLOCKED_DOMAINS }] },
  { name: 'none', tools: [] },
];

// Every URL the model actually saw: search results (direct, or run from code
// by dynamic filtering), pages it fetched, and the pages its text cites.
export function seenSources(content, into = new Map()) {
  for (const b of content || []) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content) if (r.url && !into.has(r.url)) into.set(r.url, r.title || r.url);
    }
    if (b.type === 'web_fetch_tool_result' && b.content && b.content.url && !into.has(b.content.url)) {
      into.set(b.content.url, b.content.content?.title || b.content.url);
    }
    if (b.type === 'text' && Array.isArray(b.citations)) {
      for (const c of b.citations) if (c.url && !into.has(c.url)) into.set(c.url, c.title || c.url);
    }
  }
  return into;
}

// What a streamed block means for the progress line, or null.
export function progressOf(b) {
  if (b.type === 'server_tool_use') return b.name === 'web_search' ? { kind: 'search' } : b.name === 'web_fetch' ? { kind: 'fetch' } : null;
  if (b.type === 'web_search_tool_result') return { kind: 'results', n: Array.isArray(b.content) ? b.content.length : 0 };
  if (b.type === 'web_fetch_tool_result') return { kind: 'read' };
  return null;
}

// user: a string, or content blocks (text plus an image). onText(delta) gets
// the answer text as it is written; a new text block starts with onText(null).
// signal: an AbortSignal; when it fires the call stops and complete() throws
// (code ABORTED), so a caller can keep to a time budget.
export async function complete({ system, user, req, onProgress = () => {}, onText = () => {}, web = true, effort = 'medium', maxTokens = 16000, signal = null }) {
  // Local runs and UI tests only: the dev server installs a scripted model.
  if (globalThis.__mockComplete) return globalThis.__mockComplete({ system, user, onProgress, onText, web, signal });
  if (!aiProvider(req)) { const e = new Error('no AI provider configured'); e.code = 'NO_AI'; throw e; }
  const { c, model } = client(req);
  let lastErr;
  for (const set of web ? TOOLSETS : TOOLSETS.slice(-1)) {
    try {
      const messages = [{ role: 'user', content: user }];
      const sources = new Map();
      let res, searches = 0, fetches = 0;
      // Server tools can pause a long turn; resume it, at most three times.
      for (let i = 0; i < 4; i++) {
        // Stream so progress (searches, pages read) can be shown as it happens.
        const stream = c.messages.stream({
          model, max_tokens: maxTokens,
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          output_config: { effort },
          ...(set.tools.length ? { tools: set.tools } : {}),
          messages,
        }, signal ? { signal } : undefined);
        // A new answer starts only when text follows a tool; text split by
        // citations is one answer and keeps streaming.
        let last = null;
        stream.on('streamEvent', ev => {
          if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { onText(ev.delta.text); return; }
          if (ev.type !== 'content_block_start') return;
          const b = ev.content_block;
          if (/thinking/.test(b.type)) return;
          const p = progressOf(b);
          if (p) onProgress(p);
          else if (b.type === 'text' && last !== 'text') { onText(null); onProgress({ kind: 'writing' }); }
          last = b.type;
        });
        res = await stream.finalMessage();
        seenSources(res.content, sources);
        searches += res.content.filter(b => b.type === 'server_tool_use' && b.name === 'web_search').length;
        fetches += res.content.filter(b => b.type === 'server_tool_use' && b.name === 'web_fetch').length;
        if (res.stop_reason !== 'pause_turn') break;
        messages.push({ role: 'assistant', content: res.content });
      }
      if (res.stop_reason === 'refusal') { const e = new Error('model declined'); e.code = 'REFUSAL'; throw e; }
      // The answer is the text after the last tool result.
      let lastTool = -1;
      res.content.forEach((b, i) => { if (/_tool_result$|server_tool_use/.test(b.type)) lastTool = i; });
      const text = res.content.slice(lastTool + 1).filter(b => b.type === 'text').map(b => b.text).join('');
      console.log(JSON.stringify({ ai: aiProvider(req), tools: set.name, stop: res.stop_reason, searches, fetches, sources: sources.size, textLen: text.length, usage: res.usage }));
      return { text, model, tools: set.name, searches, fetches, sources: [...sources].map(([url, title]) => ({ url, title })) };
    } catch (e) {
      if (signal?.aborted) { const a = new Error('time budget reached'); a.code = 'ABORTED'; throw a; }
      lastErr = e;
      // Only a rejected request shape is worth retrying with a plainer tool set.
      if (!(e instanceof Anthropic.BadRequestError)) throw e;
      console.error(JSON.stringify({ aiToolsetRejected: set.name, message: String(e.message).slice(0, 200) }));
    }
  }
  throw lastErr;
}
