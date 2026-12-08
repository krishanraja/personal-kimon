# 2026-12-08: A loading screen in both apps, and What's New once per person

Status: merged to main and live on 8 Dec at Krish's "merge all to main" (fast-forward to 45b8e03).
- `/api/version` on the live site reports 45b8e03.
- Both pages serve the loading screen. Logged out, `/` and `/me` open on it and then clear to the login card, with no page errors.
- Open apps move onto it by themselves at a safe moment.
- This status line rides with the next change.

Why: Krish asked for a proper loading screen that stays until all the data has loaded, with What's New coming up after it, and for What's New to show once per person. Before this change:
- Both apps drew straight away from the copy saved on the phone, then redrew when the record came in. With no copy, Kimon's app showed a heart with no words and the family page showed its empty "nothing yet" views.
- What's New was remembered in each phone's own storage. A second phone, or the home-screen app (which keeps its own storage on an iPhone), showed it all again.

What changed:
- **Loading screen** (`public/js/splash.js`, in `me.html` and `index.html`). The heart, "Beside" and "Getting the latest" stay up until the record has come from the server.
  - After 4 seconds the line changes to "Still getting it. A slow connection takes a little longer."
  - If the phone already has a saved copy, the screen waits 8 seconds at most. Then the copy shows with its "saved copy" line while the load carries on.
  - With no copy, it waits up to 20 seconds, then shows what it can.
  - The app underneath can't be tapped or read by a screen reader until the screen goes.
  - A page this tab loaded fresh in the last 5 minutes opens without it, so moving between Kimon's app and Ask Leffy doesn't flash it.
  - With no login, the login card shows straight away.
- **What's New after the loading screen.** It comes up only once his record has answered and the loading screen has gone.
- **Once per person.** The ids Kimon has seen are kept in his record: Profile, key `app_whats_new_seen`, written through the usual outbox.
  - They count as seen the moment the sheet shows. A reload or closing the app halfway through doesn't bring it back.
  - A phone that has seen items his record lacks adds them to the record, so the old per-phone lists carry over.
  - Retired ids are dropped from the list.
  - When family view his app as a preview, it never shows and never saves.
- **App bookkeeping stays out of the record's meaning.** Profile keys starting `app_`:
  - never reach Leffy;
  - never count toward the North Star (`weeklyKimonEntries`);
  - never mark him as "seen" on Monitor.
- **Render check**:
  - two new states, `me-splash` (the slow line) and `fam-splash`;
  - every other state now waits for the loading screen to go;
  - `me-whats-new` uses a record with no seen list.
- **README**: the What's New paragraph is rewritten, and a Loading screen paragraph is added.

A CSS bug found on the way:
- Two leftover rule bodies with no selector in `app.css` (from the removed orb and ask-review styles) swallowed the rule after them, `.beat`. The heart's glow therefore had no size and spread across the screen. This was already true of the old loading heart.
- With `.j-loading` set to `height: 100dvh` inside a grid, this pushed Kimon's loading view 74px past the bottom of a phone screen.
- Both are fixed. A new test fails on any selector-less rule body in `app.css`, `me.css` and `shell.css`.
- The family page's empty-records label was also slightly too faint (4.43:1). It now uses the darker ink.

Checks:
- `npm test`: 207 of 207, including 8 new tests in `test/splash-whats-new.test.js`. They cover:
  - the record's list stops a re-show;
  - the merged list and its pruning;
  - a phone adding what the record lacks;
  - `app_` keys kept out of the North Star, Monitor and Leffy;
  - both pages carrying the screen and the cover;
  - the wait limits;
  - no selector-less CSS.
- `node scripts/simulate.mjs`: 33 of 33.
- End to end on the stand-in sheet (scratch scripts, 18 of 18):
  - phone 1 shows What's New once, only after the loading screen has gone (544ms vs 553ms);
  - his record then holds the seen list, and a reload mid-sheet doesn't bring it back;
  - back from Ask Leffy within minutes, there is no loading screen;
  - phone 2 for the same person shows no What's New, and Today is drawn;
  - the family preview shows none;
  - not logged in, the login card shows, and after the passcode the next step shows;
  - on a slow connection with a copy, the screen gives way at about 8.5 seconds and Today is drawn from the copy;
  - an old phone that has seen everything shows nothing and gives his record its list, and a new phone afterwards shows no old items.
  - There were no page errors in any run.
- `node scripts/visual.mjs`: 39 of 39 states conform (two new), with 0 problems in 351 renders (nine sizes), 78 with `--dark` and 39 with `--text 1.3`. On the way, it caught the 74px scroll from the swallowed `.beat` rule and the faint label on the family page.
- 2x screenshots of the loading screen and of What's New after it, sent to Krish.

Risk:
- If Krish (or anyone) opens Kimon's app logged in as Kimon to try it, What's New counts as seen for Kimon. To look at it, use the family login: the preview never uses it up.
- Each first show writes one Profile row, which also goes in the Changelog. It is kept out of every count.

Not done:
- The family app has no What's New, so "once per user" applies to Kimon's app. If family members should get one, that is a new piece of work.

Next:
- After the merge, on Kimon's next open, check his record for `app_whats_new_seen` and check that a second device doesn't show What's New again.

North Star check (2026-12-08): holds. Kimon no longer meets a half-drawn page or a pop-up over an empty one, and the app's own bookkeeping is kept out of the count of his entries, so the number stays honest. Not measured this session: the number needs the sheet secret, which this session does not have. The last reading in `NOW.md` is from 23 November, so it is stale (U4).
