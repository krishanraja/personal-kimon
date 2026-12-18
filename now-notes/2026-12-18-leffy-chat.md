# 2026-12-18: Leffy answers from his record at once, never leaves a dead end, and gets out of the way

**Status:** merged to main in krishanraja/personal-kimon#31 on Krish's instruction (18 Dec 2026: "do them all and merge to main"). It goes live with the deploy that follows. Kimon sees the What's new item `2026-12-chat` on his next open.

**Why.** Krish sent a screenshot of Kimon's Ask Leffy. "How is my bp trending" had ended in "That didn't come through. Your words are kept." The chat chrome took a third of the screen, and the last reply's buttons sat there with no reply above them. He asked for every way to make it ten times better, then for all of it, merged.

What the evidence showed:
- **No trace of the failure.** The question never reached the sheet, so it failed before the server logged anything. The Vercel connector in that session saw none of the projects, so the server logs could not be read. A slow model call against the 180-second function limit is the likely cause, but it is not proven.
- **Most of his 9 chats were not medical questions.**
  - Looking things up: "show me my doctor's report" twice, plus his blood pressure trend.
  - Telling Leffy how he was: "I'm feeling well", "Gout is starting to settle", "I felt dizzy standing up".
  - A command: "Log out".
  - Every one of them went through the slow model with web search, and came back as a 300 to 550 character reply.

**What changed**

1. **Instant answers from his record** (`public/js/chat-intent.js`, `public/js/record-answer.js`). Blood pressure, cholesterol, tablets, his letter and "what is next" are answered on the phone, with a card: a two-week line, his goal, or his week of tablets. They are logged to the sheet as a `concern` note like any chat, with source `record`.
2. **No dead ends.**
   - The model has 75 seconds (`ANSWER_BUDGET_MS`). Then the care guide answers, and any half-written reply is replaced through a new `reset` event.
   - The phone collects a saved answer (3 tries) and retries once on its own. Only then does it say "Leffy couldn't answer that just now. Your question is still here."
   - Each failure writes one `chat-failed` app note with the kind of failure only. It is kept out of the North Star, Monitor, history and Leffy's context.
   - Each answer's `source` now records `ms` and `webOffered`.
3. **The web only when needed** (`needsWeb`): only a real question about health, treatment, costs or services gets it. A statement, his own numbers, how he feels and a photo do not. Without the web the model runs at low effort. The prompt now says to search only when it has search, and never to claim a search it did not make.
4. **A slimmer header.** The Leffy card is one row: a 36px Leffy, his name and status, read-aloud and new chat, at 48px targets for Kimon. It was about 100px tall and is now about 52px.
5. **One reply, one More.** Replies are capped at 60 words in the prompt, down from 110. The full answer, what to watch for, questions for the doctor ("Save for my doctor") and the sources open together under one "More".
6. **Cards in the chat** (item 1).
7. **Telling Leffy how he feels is logging it.**
   - "I feel fine today" gets a quick reply and a "Tell the family" button, which writes `kimon-says`.
   - A symptom in his own words goes to Leffy, without the web, with an "Add to my symptom log" button. That writes a `symptom-log` note with his words, "earlier today", and the urgency Leffy and the rules gave it.
   - "Leffy will remember" is now a small "Remembered:" line instead of a green card.
8. **Commands are done.** "Show me my doctor's report" opens the letter in his app (`/me?open=letter`). "Log out" opens Settings; it never logs out by itself.
9. **Starters from what he asks:** My blood pressure · My doctor's letter · I feel fine today · Something's not right. A fix on the way: pills were being dropped because the fit check measured them mid-animation. They are now fitted by layout position, for the family too.
10. **Leffy speaks first** with something true today ("Your blood pressure has held about 120/78 for 6 weeks"). The greeting follows his record once it loads.
11. **Read-aloud** is a switch in the header, per person, and Kimon's chat uses larger text.
    - Not done: moving Ask Leffy into his own app. It still opens the family app's address, with his tabs. That is a bigger change, best done on its own.
- **What's new:** `2026-12-chat`.

**Evidence**

- `npm test`: 228 of 228. There are 9 new tests in `test/chat-intent.test.js`, with invented records and his kinds of message. The old "search the web for every question" prompt test was rewritten to the new rule.
- `node scripts/simulate.mjs`: 33 of 33.
- **End to end** on the stand-in sheet (Pixel 7 and 360x640, scratch script): 22 of 22.
  - The header is 52px. The greeting carries his blood pressure line, and all four starters show.
  - "My blood pressure" is answered from the record in about 100 ms, with no model call, and logged.
  - "I feel fine today" plus a tap writes one `kimon-says` note.
  - "I felt dizzy standing up" goes to Leffy with `webOffered:false`. A tap writes one `symptom-log` note.
  - "What does my calcium score mean?" is offered the web, and has one More and the speaker.
  - "Log out" opens Settings, and "show me my doctors report" opens his letter.
  - With a 20-second model and a 2.5-second budget, the care guide answers.
  - With no connection, the honest failure shows after one retry, with one `chat-failed` note of kind `network`.
  - There is no page scroll and no console error.
- `node scripts/visual.mjs`: 369 renders, 0 problems, 41 of 41 states conform. The new state is `me-leffy-record`. `--dark`: the same.
- `--text 1.3`: 359 problems, against 355 on main on 17 Dec. Compared line by line, the new ones are:
  - text that shifts with the demo dates and counts (for example "1 of 11" in What's new, and "Since 3 Dec");
  - the new `me-leffy-record` state, which shows the tab-bar label problem every screen already has.

  None are in the chat's own layout.
- The 17 Dec morning-flow check still passes 25 of 26. Its one miss, 4 pages at 360x560, was already true before.

**Next step:**
- Read the sheet on 24 Dec: Leffy chats by Kimon, `chat-failed` notes and their kinds, `ms` per answer, and `symptom-log` or `kimon-says` notes from chat.
- If `chat-failed` notes show up, give the Vercel connector access to the project so the logs can be read.

**North Star check (2026-12-18):** holds, U1. This change aims at both lines. What he tells Leffy becomes entries in his record with one tap. His questions about his own numbers get an answer instead of a failure.
