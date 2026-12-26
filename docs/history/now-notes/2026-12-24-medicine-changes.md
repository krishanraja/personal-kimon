# 2026-12-24: medicine changes, the list after each one, and how he felt

**Status:** merged in krishanraja/personal-kimon#36 and live since 26 December. No Apps Script deploy was needed. The first real change in the live sheet has not been read back yet.

**Asked for:** Kimon changes his medicines easily and saves them; the change and the current list are both logged; changes are matched to the symptoms and feelings he logs, and easy to compare over time.

**What changed**

1. **One screen to change a medicine.** Medicines, tap the medicine, tap what is different, Save. It replaces three screens in a row. Undo is on the Saved screen. "Fix a mistake" corrects the list without counting as a change.
2. **The change and the whole list, every time.** `/api/write` saves a `meds-state` note (change, day it took effect, full list after it), then the medicine row. It does this for the family's changes too. A retry never writes the note twice.
3. **Offline is safe.** Medicine changes are sent in the order he made them, and one waiting on the phone stays on his list after a reload. Before this, a waiting change vanished from the list until it had been sent.
4. **Changes and how I felt.** Changes and symptoms on one line of days. Each change opens to days noted before and after, how he said he felt, and his average home blood pressure. The window is up to 28 days and stops at the next or previous change.
5. **Easier to say how he feels.** Good, So-so or Not good, in one tap, on the Saved screen and in How I'm feeling. From 4 to 21 days after a change he is asked once how he has felt since.
6. **Shared.** The same counts go to Leffy, the family's "What Leffy knows" and the text for his doctor.

**Limits**

- The comparison counts what he logged. A quiet stretch can mean he felt well or did not write anything down, so it says "Nothing logged yet" and never that he was well.
- Close in time is not cause. The screen, the doctor text and Leffy's instructions all say so.
- Changes made before this have no saved list. They come from the last 100 rows of the change log, so older ones may be missing.

**Evidence**

- `npm test`: 249 of 249, with new tests in `test/med-log.test.js` and `test/med-feel.test.js`.
- `node scripts/simulate.mjs`: 34 of 34. The new step sends the same change twice and finds one note.
- End to end in a browser on the stand-in sheet (scratch script): 12 of 12, covering a change, undo, two changes offline with a reload between them, and adding a medicine.
- `node scripts/visual.mjs`: all 47 states at all 9 sizes, 0 problems (run per state, four at a time, light theme only). Six new states cover the medicine screens.
- The live sheet was not read or written.

**North Star check (2026-12-24):** aims at both lines. One-tap feelings and quicker medicine changes make it easier for him to add to his own record; the before and after counts give his doctor something specific to read. The weekly number was not measured in this session.
