# API contract

## App API (Vercel, same origin, cookie auth)

- `POST /api/login {code, persona?}` checks the passcode (`ACCESS_CODE`, case-insensitive) and sets
  `kimon_session` (HttpOnly, Secure, 1 year) with a role. Returns `{role, askWho}`; `askWho` means the phone
  should ask who is using it. `POST /api/login {persona: 'kimon'|'family'}` switches a logged-in phone.
  `DELETE /api/login` logs out.
- `GET /api/session` returns `{authed, role, sheetConfigured, ai, people}` or 401. `people` is the family
  list from Vercel env `PEOPLE` (also returned by login).
- `GET /api/canon` returns the whole sheet canon (shape below); chat notes come without their stored DATA.
- `POST /api/write {action, payload, by}` proxies one sheet write (actions below). A Kimon session is always
  written as "Kimon". Actions: `checkin`, `note`, `testResult`, `question`, `gap`, `profile`, `condition`,
  `medication`, `reading`.
- `POST /api/ask {message, thread[{role:'user'|'leffy', text}], threadId, rid, by, calls?, image?{data, type}}` streams
  NDJSON: `stage` progress, `delta` reply text as it is written (a `reset` withdraws a half-written reply when
  the care guide takes over), one `answer`, then `learned` when new facts were saved. `answer` = `{urgency, reply, doNow[], watchFor[], askTheDoctor[], evidence[{point, ref, title, url}],
  alsoKnow[{point, ref}], detail, usedFromRecord[], replies[], learned[{topic, fact, replaces}], results[], limits}`.
- `GET /api/answer?rid=` recovers a reply the phone missed.
- `POST /api/photo {image:{data, type}}` returns `{kind, summary, unreadable, results[{date, test, result, lab,
  notes, duplicate, dateGuessed}]}`, plus Leffy's read of it. Also takes a PDF. Saves nothing; the phone writes
  confirmed rows with `testResult`.
- `POST /api/think {whose?}` returns `{paras[], ask, urgency, source, top[]}`, the "Think it through" write-up.
  Saves nothing.
- `POST /api/transcribe {audio, mediaType}` returns `{text, model, via}`.
- `GET /api/version` returns `{ok, version}`, the live commit. No login.
- `POST /api/inbox {messageId, subject, receivedAt, files[{name, type, data}]}`: for the n8n workflow only, with
  the `X-Beside-Key` header equal to `INBOX_SECRET`. Up to 4 PDFs or photos, each held as an `inbox-pending` note
  until Kimon saves it.

A `medication` write may also carry `existing` (must already be on the list), `on` (the day it took effect,
`YYYY-MM-DD`), `listed` (taken for a while, only now on the list) and `fix` (correcting the list, not a change).
They never reach the sheet row. When the write changes something, `/api/write` first saves a `note` tagged
`meds-state`, with the opId plus `:state` so a retry never writes it twice:
`MEDICINE CHANGE: <change>, from <day>. List now: <list>\nDATA: {"name","on","fix?","changes":[{"what","field","from","to"}],
"state":[{"name","dose","when","status"}]}`.

How he feels is a `note` tagged `feeling`: `FEELING: good|so-so|not good\nDATA: {"feel":"good|ok|poor","meds"}`. Symptom,
check-up and feeling notes carry `meds: {"taking":[...], "lastChange":{"name","what","from","to","day","daysAgo"}}`.

Knowledge bank facts are `note` rows tagged `fact`: `FACT: <text>\nDATA: {"topic","from","replaces?"}`, and
`FACT REMOVED: <text>\nDATA: {"removes"}` when someone taps Forget.

## Sheet API (Apps Script, server-to-server only)

Base: `https://script.google.com/macros/s/AKfycbx2St8EsY9-VzrOldutPJnP-1lrxW7erN14cYzjhD91Yg0lgSGiyVgagFVdSVsLecXvtA/exec`
Auth: `secret` param (GET) or field (POST). Source of truth: `apps-script/Code.gs`.

- `GET ?secret=..&action=ping|read`
- `POST` (`Content-Type: text/plain`) `{secret, action, by, payload}`:
  `checkin {answers:{chest,breath,walking,energy,tablets,mood}, notes?}`,
  `note {text, tag?}`, `testResult {date, test, result, lab?, notes?}`,
  `question {id?, question?, askWhom?, priority?, status?, answer?}`,
  `gap {id?, gap?, whatAnswersIt?, stepToClose?, status?}`,
  `profile {key, value}`, `condition {name, ...}`, `medication {name, ...}`, `reading {...}` (home blood pressure)

Check-in enums: chest none|sometimes|often · breath none|on-exertion|at-rest ·
walking same|less|much-less · energy normal|lower|very-low ·
tablets yes|no|not-applicable · mood ok|low|very-low
