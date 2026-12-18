// Leffy on the open web: search reaches the whole web (minus misinformation
// sites), links shown are only pages the model really retrieved, every
// answer knows today's date, and the full answer and "also worth knowing"
// come through cleanly.
import test from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { TOOLSETS, BLOCKED_DOMAINS, sourceTier, seenSources, progressOf, complete } from '../lib/ai.js';
import { clean, withSources, chatText, todayLine, systemPrompt, fallbackAnswer } from '../api/ask.js';
import { detailHtml } from '../public/js/rich-text.js';

test('search covers the open web, localised to Melbourne, with misinformation sites blocked', () => {
  const [first] = TOOLSETS;
  const search = first.tools.find(t => t.name === 'web_search');
  const fetch = first.tools.find(t => t.name === 'web_fetch');
  assert.ok(search && fetch, 'search and fetch both offered');
  assert.equal(search.allowed_domains, undefined, 'no allow-list: the whole web');
  assert.deepEqual(search.blocked_domains, BLOCKED_DOMAINS);
  assert.ok(search.max_uses >= 5);
  assert.equal(search.user_location.country, 'AU');
  for (const set of TOOLSETS) for (const t of set.tools) assert.ok(!(t.allowed_domains && t.blocked_domains), `${set.name}: never both lists`);
  assert.equal(TOOLSETS.at(-1).tools.length, 0, 'the plainest fallback has no tools');
});

test('a source is marked as a health body only when it is one', () => {
  assert.equal(sourceTier('https://www.heartfoundation.org.au/x'), 'medical');
  assert.equal(sourceTier('https://pubmed.ncbi.nlm.nih.gov/123'), 'medical');
  assert.equal(sourceTier('https://www.health.nsw.gov.au/a'), 'medical');
  assert.equal(sourceTier('https://www.reddit.com/r/heart'), 'web');
  assert.equal(sourceTier('https://notheartfoundation.org.au.example.com'), 'web');
  assert.equal(sourceTier('not a url'), 'web');
});

test('every page the model saw counts as seen: direct, dynamic filtering, fetch and citations', () => {
  const seen = seenSources([
    { type: 'server_tool_use', name: 'code_execution' },
    { type: 'web_search_tool_result', caller: { type: 'code_execution_20260120' }, content: [{ url: 'https://a.example/1', title: 'A' }] },
    { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } },
    { type: 'web_fetch_tool_result', content: { url: 'https://b.example/2', content: { title: 'B' } } },
    { type: 'text', text: 'x', citations: [{ url: 'https://c.example/3', title: 'C' }, { url: 'https://a.example/1', title: 'A again' }] },
  ]);
  assert.deepEqual([...seen], [['https://a.example/1', 'A'], ['https://b.example/2', 'B'], ['https://c.example/3', 'C']]);
  assert.equal(progressOf({ type: 'server_tool_use', name: 'code_execution' }), null, 'filtering code is not a search');
  assert.equal(progressOf({ type: 'server_tool_use', name: 'web_search' }).kind, 'search');
});

test('the answer keeps the full answer, what else to know, and more of each list', () => {
  const a = clean({
    reply: 'Yes.', urgency: 'soon', detail: 'Line one.\n\n- a\n- b',
    alsoKnow: [{ point: 'one', ref: 'https://x.example' }, { point: 'two', ref: 'record' }, { point: ' ', ref: '' }, { point: 'three', ref: '' }, { point: 'four', ref: '' }],
    doNow: ['1', '2', '3', '4', '5'], evidence: Array.from({ length: 10 }, (_, i) => ({ point: 'p' + i, ref: 'general' })),
  });
  assert.equal(a.detail, 'Line one.\n\n- a\n- b');
  assert.deepEqual(a.alsoKnow.map(x => x.point), ['one', 'two', 'three']);
  assert.equal(a.doNow.length, 4);
  assert.equal(a.evidence.length, 8);
  const offline = fallbackAnswer('hello', 'routine', []);
  assert.deepEqual([offline.alsoKnow, offline.detail], [[], '']);
});

test('only links the model really retrieved are shown; invented links lose the link', () => {
  const a = withSources(clean({
    reply: 'r',
    evidence: [{ point: 'real', ref: 'https://www.heartfoundation.org.au/rehab/' }, { point: 'made up', ref: 'https://fake.example/study' }],
    alsoKnow: [{ point: 'news', ref: 'https://www.abc.net.au/news/heart' }, { point: 'invented', ref: 'https://nope.example' }, { point: 'from his record', ref: 'record' }],
  }), [
    { url: 'https://www.heartfoundation.org.au/rehab', title: 'Cardiac rehab | Heart Foundation' },
    { url: 'https://www.abc.net.au/news/heart', title: 'New heart drug listed' },
  ]);
  assert.equal(a.evidence[0].url, 'https://www.heartfoundation.org.au/rehab');
  assert.equal(a.evidence[0].site, 'heartfoundation.org.au');
  assert.equal(a.evidence[0].tier, 'medical');
  assert.deepEqual(a.evidence[1], { point: 'made up', ref: 'general' });
  assert.equal(a.alsoKnow[0].site, 'abc.net.au');
  assert.equal(a.alsoKnow[0].tier, 'web');
  assert.equal(a.alsoKnow[1].url, undefined);
  assert.equal(a.alsoKnow[2].ref, 'record');
});

test("Leffy is told today's date in Melbourne, outside the cached system prompt", () => {
  const now = new Date('2026-12-07T15:30:00Z'); // already the 8th in Melbourne
  assert.equal(todayLine(now), 'Today is Tuesday 8 December 2026 (Melbourne).');
  const text = chatText({ speaker: 'Kimon himself', canon: null, rules: { level: 'routine', reasons: [] }, thread: [], who: 'Kimon', message: 'Is there anything new for calcium in the arteries?', now });
  assert.match(text, /^# Today\nToday is Tuesday 8 December 2026/);
  assert.match(text, /# Latest message from Kimon\nIs there anything new/);
  assert.doesNotMatch(systemPrompt(), /Today is/);
});

// Krish, 18 Dec 2026: the web only when the question needs it (chat-intent.js
// needsWeb); with it, search properly; without it, never claim a search.
test('the system prompt searches the open web when it has it, proactivity and the full answer', () => {
  const s = systemPrompt();
  assert.match(s, /When you have web search, search the open web/);
  assert.match(s, /When you do not have it, answer from his record/);
  assert.match(s, /reply at most 60 words/);
  assert.match(s, /search at least twice/);
  assert.match(s, /"alsoKnow"/);
  assert.match(s, /"detail"/);
  assert.match(s, /never override his doctors' instructions or the firm medicine limit/);
  assert.doesNotMatch(s, /limited to trusted medical sites/);
  assert.doesNotMatch(s.split('# Evidence corpus')[0], /—/, 'no em dashes in the instructions');
});

test('the full answer is escaped and shaped into paragraphs, bullets and headings', () => {
  const html = detailHtml('What it means:\nPlaque <script>x</script> builds **slowly**.\nOver years.\n\n- Statin\n- Call 000\n\nCosts:\nPBS.');
  assert.equal(html, '<h4>What it means</h4><p>Plaque &lt;script&gt;x&lt;/script&gt; builds slowly. Over years.</p><ul class="dlist"><li>Statin</li><li>Call <a href="tel:000">000</a></li></ul><h4>Costs</h4><p>PBS.</p>');
  assert.equal(detailHtml(''), '');
});

// A stand-in for the Anthropic stream: replays content blocks as events.
function fakeStream(content, stop = 'end_turn') {
  const handlers = [];
  return {
    on(name, fn) { if (name === 'streamEvent') handlers.push(fn); return this; },
    async finalMessage() {
      for (const b of content) {
        for (const fn of handlers) fn({ type: 'content_block_start', content_block: b.type === 'text' ? { type: 'text', text: '' } : b });
        if (b.type === 'text') for (const fn of handlers) fn({ type: 'content_block_delta', delta: { type: 'text_delta', text: b.text } });
      }
      return { content, stop_reason: stop, usage: {} };
    },
  };
}

test('complete(): a rejected tool set falls back, preamble is dropped, citation-split text streams as one answer', async () => {
  const realStream = Anthropic.Messages.prototype.stream;
  const before = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  const calls = [];
  Anthropic.Messages.prototype.stream = function (params) {
    calls.push(params.tools.map(t => t.type));
    if (calls.length === 1) throw new Anthropic.BadRequestError(400, { type: 'error' }, 'tool version not supported', new Headers());
    return fakeStream([
      { type: 'thinking', thinking: '' },
      { type: 'text', text: 'Let me check.' },
      { type: 'server_tool_use', name: 'web_search' },
      { type: 'web_search_tool_result', content: [{ url: 'https://www.heartfoundation.org.au/a', title: 'A' }] },
      { type: 'server_tool_use', name: 'web_search' },
      { type: 'web_search_tool_result', content: [{ url: 'https://www.abc.net.au/b', title: 'B' }] },
      { type: 'text', text: '{"reply": "Hello ' },
      { type: 'text', text: 'there", "urgency": "routine"}', citations: [{ url: 'https://www.abc.net.au/b', title: 'B' }] },
    ]);
  };
  try {
    const text = [], progress = [];
    let resets = 0;
    const out = await complete({ system: 's', user: 'u', onText: d => (d === null ? resets++ : text.push(d)), onProgress: p => progress.push(p.kind) });
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], ['web_search_20260318', 'web_fetch_20260318']);
    assert.deepEqual(calls[1], ['web_search_20260209', 'web_fetch_20260209']);
    assert.equal(out.tools, 'web-0209');
    assert.equal(out.text, '{"reply": "Hello there", "urgency": "routine"}', 'only the text after the last tool result');
    assert.equal(out.searches, 2);
    assert.deepEqual(out.sources.map(s => s.url), ['https://www.heartfoundation.org.au/a', 'https://www.abc.net.au/b']);
    assert.equal(resets, 2, 'one reset for the preamble, one after the tools, none at the citation split');
    assert.deepEqual(progress.filter(k => k === 'search').length, 2);
  } finally {
    Anthropic.Messages.prototype.stream = realStream;
    if (before === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = before;
  }
});

test("What's new: one item tells Kimon, and Show me opens Leffy", async () => {
  const { WHATS_NEW } = await import('../public/js/whats-new.js');
  const it = WHATS_NEW.find(x => x.id === '2026-12-leffy-web');
  assert.ok(it);
  assert.equal(it.action, 'leffy');
  assert.match(it.line, /Full answer/);
  assert.doesNotMatch(JSON.stringify(it), /—/);
});
