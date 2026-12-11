# Build notes: decisions the approved mocks did not cover (5 Dec 2026)

SYSTEM.md is the approved system and is unchanged. Bringing every screen of both apps into it ("Get 100% of this app to 100% of matching UI, predictability, stability, and completion", Krish, 5 Dec 2026) needed these calls. Krish approved all of them on 5 Dec (ruling at the end).

1. **Panels.** Words and lists that are not a number (a write-up, the medicine list, questions, letters, history) sit on one surface panel: the tile's radius and padding on the surface colour, borderless. Panels and tiles are the only content blocks.
2. **One pager, everywhere.** Every list that does not fit pages through the shell's segmented control under the title; no screen draws its own Back, Next or "1 to 3 of 12". Up to five pages show as numbers. More show Back, a window of three numbers, and Next, so the control keeps its size and place.
3. **Ask Dad** (the call check-in): Next is the screen's one action, Back sits in the bar, and the questions are the pager. A locked question keeps Next greyed until it is answered.
4. **Family bar.** The bar holds the title, chip and one settings button, which carries the sync state as a badge. On sideways phones and desktop, settings sits at the foot of the rail or sidebar. "Share a summary for his doctor" moved from the bar to the Cardiologist screen, beside "Add a question".
5. **Family "Think it through"** is now a screen like Kimon's, not a sheet.
6. **Names.** "For the cardiologist" is now "Cardiologist", the same word as its tile on His record.
7. **Kimon's Ask Leffy** hides the family settings button (his own app has none) and uses his 48px tap floor.
8. **Sheets** (pick a stage, add a question, a task, a nudge, What's new) stay as sheets over the screen. They use the shell's radius and pills.

The render check (`node scripts/visual.mjs`) enforces the anatomy on every screen at every size:
- one bar title;
- back only in the bar, nothing overlapping the title;
- at most one green action, in the action slot;
- only the shell's pager;
- the right section lit;
- palette colours, the approved radii and the one font;
- the title, back, action, navigation and pager in the same place on every screen of an app at each size.

Ruling (Krish, 2026-12-05): "Approved". All eight decisions above stand as part of the system.

## Later decisions (7 Dec 2026)

9. **Bottom bar labels** are 13.6px in both apps (Krish: "too large by 20%"); the desktop sidebar is unchanged.
10. **Larger text.** At Android's larger font sizes:
    - words wrap instead of running out (figures, pills, actions);
    - Ask Dad's answers stack, and its question text is smaller below 360px;
    - below 300px the title may take two lines from a fixed top, and the nav labels are 12px;
    - sideways phones show the pager under the bar, as upright phones do.
11. **Health.** For my doctor holds the picture, the numbers and the questions in one deck. Think it through is a soft pill in its own row under the picture. Add a document is the third Health row.
