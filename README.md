# Beside: evidence-backed cardiac care companion

A phone-first web app for a family supporting their father (67, Melbourne)
through a severe coronary artery calcification finding and the cardiology
pathway, mostly from overseas. Live at **https://laurenthermos.com**
(Vercel project `kimon`), behind one family passcode (Vercel env `ACCESS_CODE`).

**What it is here to achieve** ([North Star](docs/NORTH_STAR.md)): everyone in
the family knows where his care stands and what to ask next, and Kimon adds to
his own record himself, every week. A change earns its place by making that
more likely. The latest reading and the one next step are in [NOW.md](NOW.md).

## Who sees what

One passcode for everyone. After it, the phone asks once who is using it:

- **Kimon** lands on his own home screen (`/me`). A "Full dashboard" button
  opens the family app (`/?full=1`), with "My home" to come back. Everything
  he adds is attributed to "Kimon" by the server, whatever the phone says.
- **Family** lands on the family app as before.

Each person picks their own name from the family list (Vercel env `PEOPLE`,
kept out of this public repo), or "Someone else" with their name and what
they call Kimon. Leffy and the app then speak to that person: Kimon hears
"you"; someone who calls him Dad hears "your dad" (and sees "Ask Dad");
someone who calls him Kim hears "Kim". Anyone not on the list hears
"Kimon" unless they pick otherwise. Each person has their own chat history.
Settings can switch a phone between people. An optional `KIMON_CODE` logs
straight in as Kimon. Changing `ACCESS_CODE` logs every phone out.

## What it does

- **Who answers a chat message** (`public/js/chat-intent.js`, Dec 2026):
  most of Kimon's chats were not medical questions, so each message is
  sorted on the phone first. The red-flag rules still run first, and
  anything they flag goes to Leffy.
  - His own numbers ("My blood pressure", tablets, cholesterol, his letter,
    "What is next?") are answered on the phone in well under a second, with
    a card (`public/js/record-answer.js`). The answer is logged like any chat.
  - "I feel fine" gets a quick reply and one tap to tell the family. A
    symptom in his own words goes to Leffy and gets one tap to add it to his
    symptom log.
  - "Show me my doctor's report" opens the letter in his app (`/me?open=letter`).
    "Log out" opens Settings; it never logs out by itself.
  - Only real health questions get the open web (`needsWeb`); everything else
    is answered from his record and the care guide, faster.
- **Leffy never leaves a dead end**: the model has 75 seconds
  (`ANSWER_BUDGET_MS` in `api/ask.js`), then the care guide answers. The phone
  collects a saved answer and retries once on its own before it says Leffy
  couldn't answer. Each failure writes one `chat-failed` note with the kind
  of failure only, never the question. Like `load-failed`, it never counts as
  his entry. Each answer's `source` records how long it took (`ms`) and
  whether the web was offered.
- **One reply, one More**: replies are two or three sentences. The full
  answer, what to watch for, questions for the doctor ("Save for my doctor")
  and sources open together under one "More". The header is one slim row,
  with a switch to have replies read aloud.
- **Ask Leffy**: a chat with Leffy, an animated Greek-Australian heart
  helper (`public/js/leffy.js`). Type, talk, or tap a predicted reply pill.
  Replies stream in as he "talks"; each one carries urgency, what to do, what
  to watch for, questions for the doctor and its sources. Grounded in his
  live record, the knowledge bank and `knowledge/cac-evidence-corpus.md`,
  and he searches the open web for real health questions only (from Melbourne,
  at least twice: latest evidence, and local practical details). Under a
  reply: "Also worth knowing" (up to 3 things nobody asked, hidden when the
  reply is urgent), with the full answer behind "More". Links show only
  for pages he actually retrieved; a short block list keeps out known
  misinformation sites (`lib/ai.js`).
  Every message and reply is logged to the sheet (`Notes`, tag `concern`).
- **Add a document or a photo of a result**: Kimon's Health tab has "Add a
  document" (a photo, a screenshot or a PDF); the family app adds a photo from
  the chat or Results. A photo is shrunk on the phone, read by the model,
  shown back for checking, and only the confirmed rows are written to
  `TestResults` (noted "From a photo, read by AI"). Rows already in the
  record are flagged and skipped. The file itself is not stored.
- **Documents by email** (`api/inbox.js`): Kimon forwards a doctor's email to
  a private address shown only in his own app. An n8n workflow checks that the
  mail is really his and passes on up to 4 PDFs or photos. Each one waits on
  Today as "Check your document"; nothing is filed until he taps Save.
- **Think it through** (`api/think.js`): a short write-up, on demand, that
  connects what the record already shows (`public/js/picture-model.js`). A
  paragraph that breaks a wording rule is dropped, and the model can never
  lower the red-flag level.
- **Knowledge bank** (`public/js/knowledge-bank.js`): rebuilt from the whole
  sheet on every read, so it never forgets older entries. Derived knowledge
  (symptom timelines, habits and tablets kept, result trends, check-in
  verdicts) plus facts Leffy learns in chats, saved one per row as `Notes`
  tagged `fact`. "What Leffy knows" lists it, and any learned fact can be
  forgotten. It is fed to every Leffy reply.
- **Red flags never wait for AI**: `public/js/triage.js` is a deterministic
  rule set (heart attack, stroke, collapse, breathless at rest...) that runs
  in the browser as she types and again on the server. The model can raise
  urgency, never lower it.
- **Check-in**: six one-tap questions to ask him on a call, verdict computed
  by the sheet API (Stable / Changed / Act-now).
- **His record**: key numbers, recent concerns, cardiologist questions (tap to
  mark asked), knowledge gaps, and a one-tap brief to paste to his doctor.
- **Dad tab (family)**: monitor what Kimon logs (alerts first, habits and
  tablets this week, his body check, what he said), send him nudges, and set
  his care plan (daily habits, tablets).
- **For my doctor (`/me`, Health)**: his home blood pressure, tablets ticked
  and check-ins on one page, plus the questions worth asking next, each worked
  out from a gap in his record (`public/js/for-doctor.js`): the angiogram
  result, a cholesterol re-check against his goal, which kind of care he is
  getting, his blood pressure since a medicine change, and who reviews him.
  "I asked this" hides one. Leffy and the family brief use the same list.
  It also says, in one line, how his blood pressure has held over the month
  since his last medicine stop or restart (dose changes count, test-only
  medicines do not); the Saved screen and the family card use the same line.
- **Changing a medicine (`/me`, Medicines)**: tap a medicine, tap what is
  different (taking it or not, strength, time of day, since when), Save. Undo
  is on the Saved screen, and "Fix a mistake" corrects the list without
  counting as a change. Every save writes two things: the medicine row, and a
  `meds-state` note with the change and the whole list after it
  (`public/js/med-log.js`). Changes made offline are kept on the phone and sent
  in the order he made them.
- **Changes and how I felt (`/me`, Medicines)**: his medicine changes on one
  line of days with his symptoms, and for each change the days he noted a
  symptom before and after, over up to 28 days (`public/js/med-feel.js`).
  Symptoms, check-ups and the one-tap "How do you feel today?" are saved with
  what he was taking and his latest change. The same counts go to Leffy, the
  family's "What Leffy knows" and the text he shares with his doctor. They are
  counts only: nothing here says a medicine caused anything.
- **Letters and results (`/me`, Health)**: every letter and result in his
  record, newest first, worked out by `documents()` in
  `public/js/record-model.js`. Rows imported from a letter (ids `doc-...`) are
  one document, joined to Leffy's read (a `result-read` note); a photo or an
  emailed document is its read plus the rows it names; anything else is
  grouped by date and lab. Blood pressure readings stay out (they have their
  chart); a letter's own line about blood pressure stays in. A document opens
  on Leffy's read, in pages of whole sentences, then "What the report says"
  (the rows word for word), "Ask Leffy about this" (his chat opens with the
  question asked in his own words) and "Share with my doctor". When someone
  else files a document Leffy read, Today shows "New in your record" once, in
  the week strip's place, until he opens it or closes it on that phone
  (`newDocument`, last 60 days; what he saved himself he has already seen).
- **A copy that is out of date says so**: when his record has not loaded and
  the copy on the phone is more than a day old, Today and Health show "Last
  updated <date> · tap to refresh" in place of the eyebrow; a tap asks again.
  If it still fails, one `load-failed` note is written with the kind of error
  only (`timeout`, `network`, `http-502`...), once per failure. Those notes
  are the app's, never counted as his entries or shown in his history.
- **Worked out, never stored**: his cholesterol goal comes from the newest
  result or letter that states one (else 2.0), and the LDL card says whether
  the last test came before his cholesterol tablet started or went up. A past
  appointment reads as not booked, and a condition still marked "under
  investigation" is shown with the test that has since answered it
  (`public/js/metrics.js`, `public/js/for-doctor.js`).
- **One quick question a day** (`public/js/quick-checks.js`), each worked out
  from his record and each answer saved as a `quick-check` note: the
  appointment result, a cholesterol re-check while his last LDL is stale, the
  month he started a cholesterol tablet, muscle aches for about 4 weeks after
  its dose goes up, and when he next sees the heart doctor when nothing is
  booked. In a week with no check-in, the weekly check-in takes the quick
  question's place on Today ("Not today" brings the question back).
- **My plan on Today (`public/js/plan-model.js`)**: Kimon's Today screen
  leads with his cholesterol goal from his cardiologist's letter (`ldlGoal`),
  his last test and whether it came before his tablet, and the one next step
  (a blood test, booked, or a result to add, from his `ldl-recheck` answers).
  A tap opens the letter. Blood pressure, steady for weeks, is a tile with
  its month in one line. Cited or silent: no line without a row behind it.
- **One go each morning**: after he saves a reading, the Saved screen asks
  for today's tablets (the same one-tap guard as Today), then the weekly
  check-in or today's one quick question. Each is one tap; "Later" leaves.
  The Saved screen's line is new each day (`public/js/daily-line.js`): a
  streak milestone, his lowest or highest top number in 30 days, this week
  against last, his steady month, or the next step on his plan. The same
  line is not shown twice running when another one is true.
- **His week for the family (`public/js/week-model.js`)**: the family
  app's His record opens on his week (Monday to Sunday, Melbourne): blood
  pressure days and average against last week, the latest thing he said or
  asked Leffy, else what to ask him about. A tap opens Monitor. In the app
  only: nothing is sent.
- **Kimon's own app (`/me`)**: big text. One small thing a day from the care
  plan, tick tablets, log a symptom any time (red flags show "Call 000"), a
  weekly 5-question body check designed for honest answers, "Tell the family"
  by voice, and "Add a document". Everything he logs is shared with family.
- Voice: recorded on the phone, transcribed on the server (OpenAI
  gpt-4o-transcribe, then whisper-1, then AI Gateway).
- No page scrolling: every screen fits the phone. The chat thread is the one
  place that scrolls, as chats do.

## Architecture

```
Phone (public/: static, no build)  --cookie-->  Vercel functions (api/)
                                                 |  login: ACCESS_CODE -> signed HttpOnly cookie (1 year)
                                                 |  canon/write: proxy with SHEET_API_SECRET (server only)
                                                 |  ask: triage -> model (AI Gateway or Anthropic) -> log
                                                 v
                              Apps Script Web App (apps-script/Code.gs)
                                                 v
                              Google Sheet "Kimon Thermos - Medical"  <-- CANON
```

The sheet is the single source of truth. The browser never sees the sheet
secret; the previous Muse build baked it into the page, this one does not.

## Vercel environment variables

| Name | Required | Notes |
|---|---|---|
| `SESSION_SECRET` | yes | 32+ random chars; signs the login cookie |
| `SHEET_API_SECRET` | yes | the `APP_SECRET` value in the deployed Apps Script |
| `ACCESS_CODE` | yes | the one passcode; no default (the repo is public); changing it logs everyone out |
| `KIMON_CODE` | no | optional second code that opens straight as Kimon |
| `PEOPLE` | no | family list, JSON: `[{"name":"Kimon","aliases":["Kim"],"patient":true},{"name":"...","aliases":["..."],"calls":"Dad"}]`; `calls` is what that person calls Kimon |
| `OPENAI_API_KEY` | no | best transcription (gpt-4o-transcribe) |
| `SHEET_API_URL` | no | defaults to the live Apps Script `/exec` URL |
| `ANTHROPIC_API_KEY` | no | if set, Ask calls Anthropic directly |
| `AI_GATEWAY_API_KEY` | no | otherwise Vercel AI Gateway via the deployment's OIDC token |
| `ANTHROPIC_MODEL`, `AI_GATEWAY_MODEL` | no | override the default model on either route |
| `INBOX_SECRET` | no | the key the n8n workflow sends to `/api/inbox`; without it the inbox is off |
| `BESIDE_INBOX_ADDRESS` | no | the address Kimon forwards emails to, shown only to his login; never written in this repo |

With no AI reachable, Leffy still answers from the triage rules and care guide.

## Develop

```
npm test                                             # unit tests
node scripts/simulate.mjs                            # a month of Kimon + family use, checked row by row
node scripts/visual.mjs                              # every screen at every size; 0 problems before anything is shown (needs Playwright)
SHEET_API_SECRET=... node scripts/north-star.mjs     # this week's North Star count, counts only (read-only)
MOCK_SHEET=1 MOCK_AI=1 node scripts/dev-server.mjs   # app on :3000, passcode "local"
```

**What's new (Kimon's app):** any change Kimon would notice adds one item,
with a new id, to `WHATS_NEW` in `public/js/whats-new.js`. He sees it once
per person, not per phone: it comes up after the loading screen, only once
his record has answered, and counts as seen the moment it shows. The ids he
has seen are kept in his record (`Profile`, key `app_whats_new_seen`), so a
second phone, the home-screen app or a reload never shows it again. Profile
keys starting `app_` are the app's bookkeeping: they never reach Leffy,
never count toward the North Star, never show as "seen" on Monitor.
Invisible fixes add nothing. Someone who has never used the app never sees
it.

**Loading screen (both apps):** each page opens on the heart, "Beside" and
"Getting the latest" (`public/js/splash.js`), until the record has come
from the server. With a copy on the phone it waits 8 seconds at most, then
the copy shows with its "saved copy" line while the load carries on. A page
this tab loaded fresh in the last 5 minutes opens without it, so moving
between Kimon's app and his Ask Leffy never flashes it.

`MOCK_SHEET=1` runs the real `apps-script/Code.gs` against an in-memory sheet
(`scripts/gas-emulator.mjs`), with Google Sheets' own typing of dates and
numbers, so local runs exercise the deployed sheet logic. `MOCK_AI=1` swaps
the model for a scripted one (`scripts/mock-ai.mjs`). Both use invented data.

## Privacy: this repo is public

NEVER commit patient PII, the API secret, or the medical reports. Patient data
lives only in the sheet and is fetched at runtime behind the access code.
Profile fields like Medicare, address, phone and DOB are stripped before
anything is sent to the model.
