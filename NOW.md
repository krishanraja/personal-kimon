---
repo: krishanraja/personal-kimon
product: Beside
as_of: 2026-12-26
head: see git log
lifecycle: live
production_url: none
state_doc: README.md
history_log: docs/history/LOG.md
truth_files: [docs/NORTH_STAR.md]
authority_order: [docs/NORTH_STAR.md, README.md]
steward: https://github.com/krishanraja/ai-harness/blob/main/docs/steward/RUNBOOK.md
---

# Beside: where it is right now

## What it is

Beside: a phone-first app that helps a family support their father through a cardiology pathway, mostly from overseas.

## Who it is for and why it matters for Mindmake

One family. It shows what an evidence-first companion app looks like when the stakes are personal.

## Where it is right now (as of 2026-12-22)

<!-- north-star-state {"week_of": "2026-12-14", "week_target": 4, "current": 7, "current_as_of": "2026-12-17", "current_source": "Live sheet rows attributed to Kimon by the server, counted by weeklyKimonEntries rules (read via the Google Sheets connector)", "urgency": 1, "urgency_reason": "at or above this week's target"} --> **North Star number: U1, on pace.** 7 of 4, ahead by 3, Monday to Thursday. Times a week Kimon adds something to Beside himself: 7 entries on 4 days so far in the week of 14 December (4 readings, 3 tablet ticks); 12 in the week of 7 December against a target of 3. He has typed a blood pressure reading on 43 of 44 days since 4 November, but check-ins, quick questions and Leffy have nearly stopped. One proposal a week that would raise the ceiling.

Lifecycle: live. Production serves the latest merge to `main`; `/api/version` gives the live commit, so no pull request is named here. On 22 December the latest production deployment was the head of `main`. The email route for documents is built and switched on; when it was last checked, on 3 December, no email had come through it. The detail is in `README.md`.

## What changed recently

- 2026-12-24 **Medicines in a few taps, with the whole list kept each time, beside how he felt** (merged in krishanraja/personal-kimon#36 and live since 26 Dec). One screen changes a medicine, and each save keeps the change and the full list after it. A new page sets his changes against his symptoms, before and after, as counts with no claim of cause. No Apps Script deploy is needed. See `docs/history/now-notes/2026-12-24-medicine-changes.md`.

- 2026-12-22 **Tests now run on every pull request.** A merge deploys the live app, and nothing checked a change before it. `ci.yml` runs the 228 tests and the 33-step simulation, with no secrets. The older closeout notes moved to `docs/history/now-notes/`.

- 2026-12-21 **Documents brought back into line with the app.** The README, API contract and handover now cover the document inbox, Think it through and the 75-second answer rules. Finished steps are off the waiting list, and what is left names who clears it.

- 2026-12-18 **Leffy answers from his record at once, never leaves a dead end, and gets out of the way.** A question about his blood pressure had ended in "That didn't come through". His own numbers, his letter and how he feels are now answered or logged on the phone. The model has a 75-second budget before the care guide answers, the web is used only for real health questions, and failures are counted. The header is half the height, and there is one More under each reply. Merged in krishanraja/personal-kimon#31. See `docs/history/now-notes/2026-12-18-leffy-chat.md`.

- 2026-12-17 **My plan on Today, one go each morning, and his week for the family** (merged in krishanraja/personal-kimon#30 and live since 17 Dec). A usage audit showed one habit holding (a reading almost every day) and everything else stopped. Today now leads with his cholesterol goal and next step. The Saved screen carries his tablets and today's one question. A new line each day replaces the repeating month line. The family's His record opens on his week. See `docs/history/now-notes/2026-12-17-one-flow-my-plan.md`.

- 2026-11-23 **For my doctor, exact tablets, and the record moves on after an appointment.** Usage audit of the live sheet: daily use, but the tablet tick recorded a test-only medicine as daily, double taps wrote two rows, and the record froze at the 16 November appointment with no result. Kimon's Health tab now has "For my doctor": his numbers and the questions worth asking next, worked out from gaps in his record. Leffy and the family brief use the same list. A one-time "What's new" sheet tells him. See `docs/history/now-notes/2026-11-23-for-my-doctor.md`.

Older entries are in `docs/history/LOG.md`.

## What is next and what is waiting on Krish

- Next (2026-12-21): on or after 24 December, a session with the Google Sheets connector reads the week of 17 to 23 December and writes the result here. It passes with at least 3 `quick-check` notes, one weekly check-in, tablets on at least 6 of 7 reading days, and readings not down. Proof: the four counts and the new North Star reading, dated, in this file. For each line that misses, one change to that step of the morning flow goes to Krish as a mock.
- In the same read, Leffy's side: Kimon's chats, `chat-failed` notes and their kinds, `ms` per answer, symptom or family notes made from chat, and any `load-failed` note (it means his phone could not open the record). If there are `chat-failed` notes, Krish gives the Vercel connector access to the project so the logs can be read.
- Hold: the email route had carried no real document when last checked on 3 December. Clears when Kimon forwards one doctor's email to the address in Health, Add a document. Krish asks him; the proof is an `inbox-pending` note in the sheet. The same document is the first live check that the model fills Leffy's read.
- Hold: a one-off correction of a few stale cells in the live sheet needs Krish's yes or no (listed in `docs/history/now-notes/2026-12-03-check-up.md`). Whether it has been done since is unverified (2026-12-21).
- For Krish: the North Star's second line depends on one named kind of doctor, and that no longer matches who looks after him. Its date is 31 December, so it needs new wording or is recorded as missed on that day. Only Krish changes it.
- Signs the doctor list is in use: a `doctor-asked` note, an answer to the appointment question, or a photo of the result. None is recorded here yet; read for them on 24 December.
- North Star check (2026-12-22): recalibration proposed. The weekly count is above its last ladder step, while the second line cannot be met as worded; naming the doctor who sees him now would make it reachable. Krish decides.

## Read next

- `docs/NORTH_STAR.md`: the North Star, its number and its weekly ladder.
- `README.md`: what this repository is and how it runs.
- `docs/API.md`: the app and sheet API contract.
- `docs/history/now-notes/`: the full record of each change, by date.

## Do not trust

- `HANDOVER.md` sections dated 13 October ("BROKEN", "Immediate next steps"): they describe the retired Muse build.
- Status lines in `docs/history/now-notes/` that say "not merged" or "on branch": every one of them has since reached `main`.
