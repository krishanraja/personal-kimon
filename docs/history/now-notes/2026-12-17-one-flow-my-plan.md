# 2026-12-17: My plan on Today, one go each morning, and his week for the family

**Status:** merged to main in krishanraja/personal-kimon#30 (squash, `8c588de`) on Krish's say-so, and live. Production's `/api/version` reports `8c588de`, and it serves `plan-model.js`, the new `me.js` and `record.js`, and the `2026-12-plan` What's new item (checked 17 Dec).

Nothing was written to the live sheet and nothing was sent. The live sheet was only read, through the Google Sheets connector.

**Why.** Krish asked how to make the app 10x more insightful and enjoyable, keeping the UX simple. A read-only usage audit of the live sheet (4 Nov to 17 Dec) showed:

- **One habit holds.** He typed a blood pressure reading on 43 of 44 days. He ticked his tablets on about two thirds of them.
- **Almost everything else has stopped.**
  - The weekly check-in has been done once (4 Nov).
  - The body check has been done 3 times.
  - Quick questions were answered only in one sitting on 8 Nov, and none since, even though four new ones went live on 3 Dec.
  - Leffy has had about 8 chats. Two of them were "show me my doctor's report".
- **Today's one button runs in a set order** (reading, then tablets, then the question), and he leaves after the first one or two.
- **The number he logs has gone flat.** His readings have sat between 110 and 127 over 70 to 85 for six weeks. Meanwhile the cardiologist's letter of 17 Nov moved his plan on to cholesterol: LDL under 1.5, with a re-test.
- **The family has written nothing in the app since October.**

**What changed**

- **My plan on Today** (`public/js/plan-model.js`, `myPlan`).
  - The hero is his cholesterol goal (`ldlGoal`), his last test and whether it came before his tablet or its rise, and the next step. The next step is a blood test, booked, or a result to add, taken from his `ldl-recheck` quick-check answers. A tap opens the cardiologist's letter.
  - Blood pressure moves to a tile with its month line.
  - Cited or silent: no line without a row behind it, and no dose in the words (the picture's `BANNED` rules are tested on every line).
  - Without a cholesterol test or tablet, Today is as before.
- **One go each morning** (`savedScreen` in `public/js/me.js`).
  - After a reading, the Saved screen says what comes next and offers today's tablets ("Took my tablets", the same one-tap guard as Today, now shared as `tickTablets`).
  - Then it offers the weekly check-in or the one quick question. "Later" leaves.
  - "That's wrong? Fix it" sits under the card and gives way first on a short screen. Readings still fixes any reading.
- **A line that is new each day** (`public/js/daily-line.js`). It replaces the month line that repeated after every save. In order:
  1. a streak milestone;
  2. lowest or highest top number in 30 days;
  3. this week against last (3 or more apart);
  4. the steady month;
  5. the next step on his plan;
  6. the streak.

  The last few lines shown are kept on the phone (`kimon.me.dailyLine`), so the same line is not shown twice running when another is true.
- **His week for the family** (`public/js/week-model.js`, His record's hero).
  - It covers the Monday to Sunday week in Melbourne: blood pressure days and average against last week, plus the latest thing he said or asked Leffy, else the next thing to ask him about.
  - A tap opens Monitor, where "Send a nudge" is the action.
  - The old hero ("Next visit" or "Where things are") is now the first tile.
  - In the app only (Krish, 17 Dec): nothing is emailed.
- **The Saved screen now passes the shell rules.** It was never in the render check before. It had an old `h2`, two colours outside the palette, and no room at small sizes; all are fixed. The action row narrows its padding at 300px and below, so "Share with my doctor" no longer spills at 260px.
- **What's new:** one item, `2026-12-plan`.
- **On tiny screens**, parts give way in this order:
  1. the fix link;
  2. the week strip;
  3. the day's line;
  4. the tablet names.

  The toast after the tick still names the tablets.
- **The family card's quote** is its first clause, cut at a whole word with "…" (`shortQuote`). His log has it in full.
- **Not done, on purpose:** no weight anywhere (Krish, 17 Dec), no email or push, no Apps Script change. Monitor's hero is unchanged; it already shows his blood pressure and week.

**Evidence**

- `npm test`: 219 of 219. There are 12 new tests in `test/plan-model.test.js`, using invented data. `node scripts/simulate.mjs`: 33 of 33.
- End to end on the stand-in sheet (scratch script), at 360x560 and on a Pixel 7: 25 of 26 checks pass; the one miss is a page count, see below.
  - Today leads with the plan.
  - Saving a reading writes 1 row. The Saved screen shows the day's line and "Next: today's tablets".
  - A double tap on "Took my tablets" writes exactly 1 `meds-taken` row and stays on Saved, which then offers the weekly check-in.
  - Five taps write 1 `body-check` note, and the flow returns to Today.
  - There is no page scroll at any step and no console errors.
  - Today's page count matches the build before (4 at 360x560, 2 at 390x844 and on Pixel 7). The script's own "at most 2 pages" check fails at 360x560, where Today has 4 pages; that was already true before this change.
- `node scripts/visual.mjs`: 360 renders, 0 problems, 40 of 40 states conform. `--dark`: the same.
  - There are two new states, `me-saved-flow` and `me-plan`.
  - `me-picture` is retired: Today's picture tile gave way to My plan, and the same screen is For my doctor (`me-doctor`).
- `--text 1.3` was already failing before this change: 349 problems on main, mostly the tab bar's "Medicines" label. After the change it has 355. Compared line by line, the new problems are:
  - the two new states, which inherit the tab-bar problem and the letter screen's "Share with my doctor" at 260px;
  - two lines on the old screens that grew by one reading, because `me-saved-flow` saves one;
  - the two new hero cards, which clip their last line at 260x563 only. That is the most extreme size; the old emergency and "Where things are" heroes clip there too.
- At 360x560 and on a Pixel 7, Today has the same number of pages as before (4 and 2).

**Risk**

- On a phone shorter than about 600px, the plan card and the new-letter tile take page 1, and the tablets and blood pressure tiles move to page 2. The page count is the same as before. The main button is unchanged ("Add today's reading" first).
- The daily line's memory is per phone. A second phone may repeat yesterday's line once.

**Next step:** Kimon sees What's new on his next open. Read the sheet on 24 Dec against this pass bar, for the week:
- at least 3 `quick-check` notes;
- a weekly check-in done;
- `meds-taken` on at least 6 of 7 reading days;
- daily readings not down.

**For Krish:** the North Star's second line says "his cardiologist finds his notes useful". The 17 Nov letter ends routine cardiology follow-up, and his GP now manages his care. Only Krish changes that line.

**North Star check (2026-12-17):** holds, U1.
- Week of 7 Dec: 12 entries by Kimon (7 readings, 5 notes) against a target of 3.
- Week of 14 Dec, Monday to Thursday so far: 7 entries on 4 days (4 readings, 3 tablet ticks) against a target of 4.
- These were counted from the live sheet by the `weeklyKimonEntries` rules (the app's `app_` profile change is left out).

This change aims at both lines: more of his one-tap answers each week, and a plan his GP can see him following.
