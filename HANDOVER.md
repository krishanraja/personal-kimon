# HANDOVER: for the next AI taking over

Start with `NOW.md` (state and the one next step), then `README.md`. This file is the dated build log, newest first: each section was true on its date. Everything under "What is BROKEN / disputed" and "Immediate next steps" (13 October) describes the retired Muse build and needs no action. Work since 7 December is in `docs/history/now-notes/`.

## 2026-12-07 update

Read docs/history/now-notes/2026-12-07-health-and-larger-text.md. The render check now covers larger text (300x649, 260x563 and `--text 1.3`), dark theme (`--dark`) and WCAG AA contrast; keep them all green. The app is one light design: never remove `data-theme="light"` or `color-scheme: only light`. The email forwarding address is the server setting `BESIDE_INBOX_ADDRESS`, never written in the repository.

## 2026-12-05 update (the approved app shell, built into both apps; merged to main 6 Dec, pull request #24, live)

Krish approved one screen system as mocks on 5 Dec (docs/design/2026-12-05-app-shell: SYSTEM.md, the mocks, APPROVAL.md), and it is now built into both apps. Read docs/history/now-notes/2026-12-05-app-shell.md first. Where things live:
- `public/shell.css`: the shell styles, `sh-` prefix, scoped to `body.sh`; `body.sh.k` is Kimon's larger sizes.
- `public/js/shell.js`: `tile()`, `shell()` (used by /me), `paginate()` (fills page 1 while tiles fit whole; the rest go behind the segmented pager).
- `public/js/frame.js`: the family app's bar (title, chip, back, primary action). Every family screen calls `setFrame({ el: root, ... })`; a view that is not showing leaves it alone.
- `public/index.html`: the family app's shell markup. The dock uses `.sh-dk[data-go]`; the old `.nav` and `.nav-btn` are gone.
- The older tile and deck CSS in app.css and me.css still loads. The spokes (Results, To do, Questions, History, Care plan, His log) still use their older card styles inside the shell; their title and back button sit in the shell bar.
- `node scripts/visual.mjs` stays the gate: 0 problems at all 7 sizes before anything is shown. Its anatomy rules (prefixed `anatomy-`) enforce the shell on every screen; read docs/design/2026-12-05-app-shell/BUILD-NOTES.md before changing a screen.
- Lists page only through the shell pager. Mark the list `data-deck` (fit.js draws the pages), or pass `pages: { n, page, go }` to Kimon's `frame()` when a screen pages itself. `pagerHtml()` in shell.js draws the buttons.

## 2026-12-04 update (calm reskin and the picture, merged to main 6 Dec, pull request #24)
- No scroll anywhere but the chat thread: `public/js/fit.js` pages `[data-deck]`
  containers (Back, Next, "3 to 5 of 12", swipe, arrow keys) and drops
  `data-shed="1"`, then "2"... on short screens. Text never shrinks; the old
  shrink-to-fit in `app.js` now only drops `.drop` lines.
- `public/js/picture-model.js`: the ranked picture (pace against his own
  target, tablets around a change, symptoms together, since the last cardiology
  letter, what to ask next and what blocks it). Wording rules live in `BANNED`
  and are tested; `itemWords` leaves out the quoted doctor question.
- `api/think.js`: "Think it through". Drops any paragraph that breaks a rule;
  urgency is the max of the model's and the rules'. Falls back to the picture.
- `scripts/visual.mjs`: the render check (see the now-note). Run it after any
  visual change; `--plant` proves it still catches each fault.
- Tokens are sage (Corbel); no glass, gradients or blur. Tiles: `.tl`, `.jt`.

## 2026-12-04 update
- Kimon said he saw no updates after the 17 Nov cardiologist letter was
  imported on 23 Nov. The letter was in his record, but none of his own
  screens listed letters or results. Health now has "Letters and results"
  (`documents()` in `public/js/record-model.js`, screens in `public/js/me.js`).
- Today shows "New in your record" once per document someone else filed
  (`newDocument`); the seen list is `kimon.me.seenDocs` in localStorage.
- A stale copy (no load this session, copy over a day old) shows "Last
  updated <date> · tap to refresh" on Today and Health. A retry that fails
  writes one `load-failed` note per failure with the error kind only
  (`loadFailure` in `public/js/kimon-model.js`). Those notes are left out of
  `weeklyKimonEntries`, the family history and Leffy's context. Look for them
  at the next check-up: they say whether his phone fails to load the record.
- "Ask Leffy about this" hands the question over in this tab's
  sessionStorage (`handAsk`/`takeAsk` in `public/js/handoff.js`) and opens
  `/?full=1&leffy=1`; `kimonLeffy` asks it once. The address never carries a
  question: a link must not be able to ask Leffy anything as Kimon.
- A letter (`doc-*` rows) takes a read only when the read is a letter's
  (source `pdf`), names the letter, or most of its tests are the letter's; a
  photo or emailed document keeps its own read. Day gaps are real days.
- Load-failed notes never count as the family's "last seen" (`monitor`) or
  "latest update" (`latestUpdate`).
- The Health chart now shares its room with five rows (floor 126px).
- No Apps Script change, no sheet writes from this session, nothing sent.

## 2026-12-03 update
- The record works its facts out instead of storing them, so they cannot go
  stale: the LDL goal (newest result or letter, else 2.0), whether a
  cholesterol tablet is current and started after the last test, a past
  appointment read as not booked, and conditions phrased against the latest
  pathway stage (`ldlGoal`, `ldlContext`, `lipidMed`, `conditionLines`).
- Blood pressure has a month line (`bpMonth`, `monthLine` in
  `public/js/metrics.js`) used by the Saved screen, Your numbers, For my
  doctor, Leffy and the family card. Dose changes count as medicine changes.
- Quick questions gained four derived checks (cholesterol re-check, statin
  start month, muscle aches after a dose rise, next heart doctor visit), and
  `todaysSlot` gives the weekly check-in the Today slot in a week without one.
- Each metric has `askMine`, the first-person question Kimon sends Leffy.
- No Apps Script change: every answer uses the existing `note` and
  `medication` actions. The start month is written as the 15th so a time-zone
  shift in the sheet never moves it into another month.
- Not done here, waiting on Krish: the one-off correction of the stale cells
  in the live sheet, and the "Send me your doctor's emails" What's new card.

## 2026-10-16 update
- Who is chatting decides how Kimon is named: the family list is Vercel env
  `PEOPLE` (names stay out of the repo), matched by name or nickname; see
  `public/js/people.js`. Chats are stored per person on each phone.
- Login is one passcode from Vercel env `ACCESS_CODE` (no default in code: the
  repo is public and the old defaults were readable by anyone). After the
  code the phone picks Kimon or family. Kimon lands on `/me` with a Full
  dashboard button; family lands on the family app.
- Ask is now "Ask Leffy", a chat (`public/js/chat.js`, `public/js/leffy.js`)
  with streamed replies, predicted reply pills, voice and photos.
- Knowledge bank (`public/js/knowledge-bank.js`) distils the whole sheet;
  learned facts are `Notes` tagged `fact`. No Apps Script redeploy needed:
  everything uses the existing `note` and `testResult` actions.
- Photo of a test result: `/api/photo` and the chat read it; people confirm
  before rows are written.
- `scripts/simulate.mjs` runs a month of Kimon and family use through the real
  Code.gs in an emulator and checks every row. Run it after any change to the
  data layer.

## 2026-10-13 update (supersedes "BROKEN" items below)
- App rebuilt in this repo (`public/`, `api/`) and deployed on Vercel at
  laurenthermos.com with access code login + 1-year cookie. Muse artifact is
  retired, which also retires the Android viewer and nav-overlap issues.
- Sheet secret now lives only in Vercel env `SHEET_API_SECRET` (server side).
- New: Ask (voice concern, evidence-grounded answer, logged to Notes tag
  `concern`), deterministic red-flag triage, one-tap check-ins, record deck,
  doctor brief. See README.md.
- Apps Script source moved from `api/apps-script/` to `apps-script/` (Vercel
  treats `api/` as functions). The deployed script is unchanged.

---


Date: 2026-10-13. Previous agent built all of the below; user asked to move it
to this repo and continue here.

## What this is
"Beside Kimon": a phone-only, zero-scroll, ADHD/overwhelm-friendly companion
web app for Krish's wife. Her father (67, Northcote, Melbourne) had a severe
coronary artery calcification finding (CT calcium score, Sep 2026) and is in
the cardiology referral pathway. She lives in a different country — all
caregiving is remote (phone/video). The app is a **data-backed medical
copilot**: structured check-ins with him → verdicts, a shareable brief for
clinicians, cardiologist questions, knowledge gaps, clinical perspective with
realistic dangers, reassurance. Evidence-grounded clinical guidance is wanted;
personalized prescriptions are not.

## What is DONE and verified
- [x] Sheet "Kimon Thermos - Medical" (`1Vs6UP0B9EtqOu0ZCPbFXfI-QcE5e9_Yf1Wo4scnvkww`)
      — 10 tabs created, headers frozen/styled, seeded from Aug–Sep 2026
      reports (bloods, lipids, calcium score) + 9 cardiology questions + 8
      knowledge gaps. Verified by reading back.
- [x] Apps Script API deployed and **verified live**: ping returns ok; two
      real test check-ins POSTed through it landed in the sheet with correct
      verdicts (all-baseline → "Stable"; worse walking → "Changed"); test
      rows then deleted. Code in `api/apps-script/` (secret redacted here).
- [x] Live API URL:
      `https://script.google.com/macros/s/AKfycbx2St8EsY9-VzrOldutPJnP-1lrxW7erN14cYzjhD91Yg0lgSGiyVgagFVdSVsLecXvtA/exec`
      (An earlier deployment URL `.../AKfycbwa7V8A44CZqxLUZE2y8UvBMWpENl_0R5FkHsmBFNPBX3UpfeLiIhngwdPGB34p_aXJbw/exec`
      is dead — wrong project, never had the code. Ignore it.)
- [x] App rebuilt against the API (Muse web artifact, slug `companion-app`).
      Reads sheet on load; check-ins/notes append; honest sync state.
- [x] A real symptom report from the patient (Oct 13: orthostatic dizziness a
      few seconds a couple of times/week; very mild palpitations, not weekly;
      exertional breathlessness sometimes) logged to sheet Notes
      (tag `symptom-report`). Note: dizziness-on-standing is NOT in his
      reports — new info for the GP.

## What is BROKEN / disputed — start here
1. **Android viewer shows "Something went wrong"** (user-reported, twice).
   That text exists nowhere in the app — it is the phone viewer's own load-
   failure screen. Prime suspect was boot-path stalls (render-blocking Google
   Fonts + unbounded sheet fetch on load); fix shipped: app renders from
   baked-in snapshot first, fonts async with fallbacks, sheet sync deferred
   with safety timer, all requests time-bounded (9s read / 15s save). Sandbox
   audit passed, but the Android viewer could not be reproduced — user says
   still broken. Next step: reproduce on a real phone; check whether the
   viewer is loading a cached/published copy (see 3); consider that the
   viewer itself may be at fault.
2. **Buttons underlapping the bottom nav** (user screenshot, check-in
   screen). Fix shipped (72px + safe-area clearance, verified in audit) but
   user said "you didnt bother fixing the UX" — treat as unverified, re-check
   on a real phone at 360x640.
3. **Share state**: the public link
   `https://muse.ai/s/companion-app-eb6mxv6xvxuvzi` may serve an older
   published build; newer builds need `artifact.share` to republish (only on
   the user's explicit request).

## Secrets map (values NOT in this repo — public!)
- API secret: in the deployed Apps Script project (Script Properties /
  hardcoded `APP_SECRET`), and at `~/workspace/companion-app-data/.app_secret`
  on the build machine. Inject at deploy; never commit.
- Sheet access for automation: via the connected Google Sheets connector on
  the build machine (`hatch_gws_cli sheets ...`).
- API code with secret baked: `~/workspace/companion-app-data/apps-script/Code.deploy.gs`
  (local only, do not publish).

## Key files on the build machine (~/workspace)
- `companion-app-data/seed.json` — full seed WITH patient data (private, never commit)
- `companion-app-data/API.md` — API contract + app requirements used for builds
- `companion-app-data/README.md` — deploy/test notes
- `user/files/` — the medical reports (private, never commit)
- App source: Muse artifact slug `companion-app`; export via artifact.export
  (static) to get a single HTML file.

## Immediate next steps
1. Fix the Android load failure (see Broken #1) — this is the top priority.
2. Re-verify nav clearance on a real phone (Broken #2).
3. Republish the share link once the user confirms (needs his explicit ask).
4. Ongoing: every new report/check-in goes to the sheet (append vs overwrite
   per `data/schema.json`); the app regenerates Brief/Summary/What-Next from
   canon at load, so it gets smarter as data grows.
