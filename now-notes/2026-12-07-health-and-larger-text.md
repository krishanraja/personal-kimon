# 2026-12-07: Health tab, Add a document, smaller nav labels, larger text

Status: merged to main and live on 7 Dec (pull request #25), with `BESIDE_INBOX_ADDRESS` set on production at Krish's yes. A What's new card ("Add a letter or result") followed on the session branch; its Show me opens Add a document. It carries the 6 Dec note correction (the app shell is merged and live) as Krish asked ("fold it into the next change").

What changed, at Krish's word:
- "the text size of the labels in the bottom nav bar are too large by 20%". They rendered at 17px, because a font:inherit rule beat the 13/14px token. They are now 13.6px on the bottom bar and the sideways rail in both apps; the desktop sidebar is unchanged.
- Health tab: "Your picture" and "For my doctor" are one screen, For my doctor. It shows what his record adds up to, then his numbers, then the questions to ask; "Think it through" is a soft pill under the picture. "Add a document" is the third row; "Photo of a result" is gone.
  - Add a document takes a photo, a screenshot or a PDF through the phone's own picker. The server already read PDFs; only the picker was limited to images.
  - The same screen shows where to forward emails, with a Copy button.
  - The address is a server setting, `BESIDE_INBOX_ADDRESS`, read by api/session.js and given only to Kimon's login. It is not written in this public repository. With the setting empty, the email panel does not show.
  - The forwarding workflow ("Beside: documents Kimon forwards") has been on since 23 Nov. It accepts only mail from Kimon's own address.
- Larger text (Krish asked whether another app's issue applies here: checks only at normal text size, and no rule for text spilling past a card's edge). It did apply:
  - The render check now also runs at 300x649 and 260x563 (a 390x844 phone at 130% and 150% of Android's font size, which Chrome applies as page zoom), and has a `--text 1.3` mode for browsers that scale only the text.
  - Its spill rule now covers text running past the edge of any card or button, not only the older card types.
  - Before the fixes: 3 problems at 130%, 43 at 150%, 47 with text-only scaling.
  - A real bug found on the way: Kimon's app never re-fitted a screen after a size change (turning the phone, or a text size change). It now does, like the family app.

Checks: see the commit message.

Next:
- Krish sets `BESIDE_INBOX_ADDRESS` on the production project (his approval is needed for that change), then merges.
- The first forwarded email is the live check of the forwarding path.

North Star check (2026-12-07): holds. Kimon can now add any letter or result in two taps, or by forwarding an email, which is the record growing without the family having to file it.

Later on 7 Dec: Krish's phone in dark theme showed dark text on a dark card on For my doctor ("We should never have these text contrast glitches").
- Cause: the older stylesheets still switched their cards to dark colours, while the approved shell keeps dark ink.
- Fix: both pages declare the one light design (`data-theme="light"`, `color-scheme: only light`, a light browser bar).
- Check: the render check gained a WCAG AA contrast rule (4.5:1, or 3:1 for large text, against the real background) and a `--dark` run.
- Proof: before the fix, the dark run found the failures on that screen; after it, 0 problems across every screen.

Later on 7 Dec: Krish asked "is there any way to force refresh on the users end?"
- Opening the app already loads the latest version: there is no service worker, and every file is served with must-revalidate.
- The gap was an app already open: a phone brings it back from memory without loading it again.
- Fix: `api/version.js` reports the live commit. `public/js/fresh.js` compares it with the loaded version when the app comes back to the foreground and every 5 minutes. When a newer version is live it reloads at a safe moment only:
  - Kimon's app: on a main tab, nothing typed, no sheet.
  - Family app: on His record or Monitor home.
  - Never mid check-in, chat or form.
- Proof: `node scripts/fresh-check.mjs`, 6 of 6.
