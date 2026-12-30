# The university exam in the app — the contract the builder builds against

Decisions in this document are the owner's, made on 30 Dec 2026. They are not open questions.
Anything marked OPEN is waiting on him and does not block the build.

## The rule

The web keeps requiring the browser extension: no extension, no exam. The app locks itself instead: no
screenshots, no copy, leaving the app ends the attempt and submits what is answered — an empty paper
included — with a warning before the start.

## One identity, one exam system

An exam user is a signed-in site account with a verified email on it. There is no separate exam password
and no separate exam session. A doctor is an account whose role is doctor, set by the owner.

## The gate: the app signs with its own key

The app does not get a "trust me, I am the app" marker. It holds a P-256 key in the Android keystore,
generated on first use and never leaving the device, and it signs the same single-use nonce the extension
signs. The server pins the app's public key to the account, in its own slot, so a signature copied from
another student is useless and a student who sat with the extension and later moves to the app is not
refused by the extension's pin.

What the app must implement, exactly:

1. `GET /api/exam/gate/challenge?quiz=<quizId>` with the session token. The answer is
   `{nonce, expires}` — single use, two minutes, bound to this account and this quiz.
2. Sign the UTF-8 string `"<nonce>:<quizId>:<player>"` with the keystore key, ECDSA P-256, SHA-256.
   Send the signature and the public key with the start:
   `POST /api/exam/quizzes/<quizId>/start` body `{password, gate: {nonce, sig, pub}, client: {tz, lang}}`.
   `pub` is the SPKI DER, base64url. `sig` is the raw signature, base64url.
3. Every heartbeat: a fresh challenge with `?attempt=<attemptId>`, then sign
   `"<nonce>:beat:<attemptId>:<player>"` and post
   `POST /api/exam/attempts/<attemptId>/beat` body `{gate: {nonce, sig, pub}, events, answers}`.
4. The app sends `X-Client: android` on every exam request. That is how the server knows which door the
   request came through; the attempt records it and the doctor sees it.

A `403 {"error":"gate_required","reason":...}` means the signature did not check out — `nonce` (expired,
already used, or not this attempt), `key` (a different key is already pinned in this slot), `sig` (wrong
signature), `missing`. The app should treat it as fatal for that attempt and show the reason.

## The clock, the leaving, and the paper

- The clock is the server's. The app shows a countdown from `seconds` returned by `/start`, but the paper
  closes on the server even if the app is closed, and closing the app buys no time.
- Leaving the app ends the attempt immediately, with no grace period. The app posts the submit as it goes,
  from the lifecycle callback it has, before the process can be killed.
- After a submit-on-leave the paper is final: reopening shows it as submitted, with no resume. Another
  attempt exists only if the doctor reopens the round.
- An empty paper is a submitted paper. The app must not block a submit because nothing was answered.
- Away time already has a server budget (default 20 seconds per quiz, set by the doctor). When it is
  exceeded in enforce mode the server closes the attempt, keeps the answers as of that moment, and records
  `away_budget` as the reason. The app does not need to police this; it needs to keep sending beats so the
  server can measure it.
- Screenshots are blocked with the window flag, copy with the selection controls. Both are per screen and
  all-or-nothing. Neither stops a second phone photographing the screen, and the warning screen must not
  claim it does: it says the easy path is closed, in his words, no more.

A phone call ends the attempt like any other exit. No exception. Because that is harsh if it is a surprise,
the pre-start warning says so, in the same list as the rest, one line, in his voice:

  "شغّل عدم الإزعاج أو وضع الطيران قبل ما تبدأ، لأن أي مكالمة هتخلص الامتحان."

The warning screen is a short list, not a lecture: leaving the app ends the attempt and submits what is
answered, an empty paper included; a call ends it the same way; screenshots and copy are blocked.

## What already exists on the server, unchanged

`GET /me`, `GET /quizzes`, `POST /quizzes` (doctor), `GET /quizzes/:id`, `POST /quizzes/:id/question`,
`POST /quizzes/:id/question/:index/remove|approve`, `POST /quizzes/:id/publish`, `POST /quizzes/:id/state`,
`GET /quizzes/:id/results`, `POST /quizzes/:id/start`, `GET /gate/challenge`, `POST /attempts/:id/beat`,
`POST /attempts/:id/submit`.

The questions leave the server without the right answers, in a shuffled order with shuffled options, so the
answer key is not in the payload. A doctor sees each student's email with the score and can export.

## The screens the app needs

1. A list of open quizzes: title, length, and whether this account has already taken it.
2. The entry password field for the chosen quiz.
3. The warning screen before the start: the short list above, ending with the Do Not Disturb line.
4. The paper: one question at a time, a visible countdown from the server, answers kept as they are chosen
   so a beat or a submit carries them.
5. A submitted screen: score if the doctor allows it, otherwise only that it was submitted.
