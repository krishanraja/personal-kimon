# 2026-12-08: Leffy searches the open web, says what else is worth knowing, and gives a full answer

Status: merged to main and live on 8 Dec at Krish's yes (fast-forward to cf237fa; Vercel deploy succeeded; `/api/version` on the live site reports cf237fa). Open apps move onto it by themselves at a safe moment. This status line rides with the next change.

Why: a user said ChatGPT felt more comprehensive than Leffy. The code showed four reasons:
- Search was limited to a short list of health sites, so anything else (a Melbourne program, a recent trial, a cost) could not be found.
- The prompt asked for at most one search, and only "when needed".
- Leffy did not know today's date, so "latest" had no meaning.
- Replies were capped short, with nothing extra on request, and nothing he had not been asked.

What changed:
- **Open web.** Leffy searches the whole web, from Melbourne, up to 6 searches and 4 full-page reads per question. A short block list keeps out known misinformation sites. Health bodies and journals are marked as such in the sources; other sites are labelled with their name.
- **Searches like a specialist.** The prompt asks for at least two searches for a health question: one for the latest evidence or guidelines, one for practical details in Melbourne and Victoria (PBS, Medicare, programs, costs). Sources are ranked: guidelines and health bodies first, forums only as "people with this say". His record and the evidence corpus come first. Nothing overrides his doctors or the medicine rules.
- **Today's date** goes in every question (in the message, so the cached system prompt stays cached).
- **Also worth knowing**: up to 3 things nobody asked about, shown under each reply, each with its source or "from his record". It is hidden when the reply is urgent, so nothing competes with what to do now.
- **Full answer**: the first button under each reply opens a longer answer of up to 400 words, with headings and lists.
- **Only real links.** A link shows only if Leffy actually retrieved that page in this answer. Any other link is dropped.
- **Newer search tools** (with a fallback to the older ones if the gateway refuses them), and the progress line now says "Searching the web (2)", "Found 9 pages", "Reading a page in full".
- **What's new** card: "Leffy looks things up for you". Show me opens his chat.

Cost: about 2 to 6 searches per question at $10 per 1,000, plus longer answers. Roughly double the cost per question. Not measured on the real model yet.

Checks:
- `npm test`: 199 of 199, including 10 new tests in `test/leffy-web.test.js` (tool fallback, source labels, link filtering, the date, the full answer's escaping).
- `node scripts/simulate.mjs`: 33 of 33.
- `node scripts/visual.mjs`: three new states (the reply, the full answer, and Kimon's own chat) at all nine sizes. They first failed on small source links, a small Full answer button, faint site labels and a wrong corner radius, and the timestamp above a reply was also faint. All fixed, 0 problems. The full run afterwards: 37 of 37 states conform, 0 problems in 333 renders (nine sizes), 74 with `--dark` and 37 with `--text 1.3`.
- A 2x screenshot then showed the reply buttons crowding Leffy's small avatar, which the render check does not test for. The cause was a negative margin added in this change, now removed. The chat states were rechecked at nine sizes with 0 problems.
- The chat driven end to end with the stand-in model: the progress line reads "Searching the web (1)", "Found 5 pages", "Searching the web (2)"; Sources shows a count; the source link is 48px tall and opens in a new tab; a thank-you does not search.
- Not tested: the real model. There is no model key in this session, and a paid call needs Krish's yes. The first real question after it goes live is the check: look for "Searching the web (2)" and a Sources count above 0.

Next:
- Ask Leffy one real question on the live app and check the sources: look for "Searching the web (2)" and a Sources count above 0.
- If the gateway refuses the newer search tools, the log line shows `tools=web-0209` or `web-basic`; the answer still works.

North Star check (2026-12-08): holds. Kimon's questions to Leffy are saved as his own notes, so a Leffy that answers fully is a reason to come back to Beside rather than another app. Not measured this session: the number needs the sheet secret, which this session does not have.
