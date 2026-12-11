# Evenly Research Survey

A standalone, mobile-first research survey built with React, TypeScript and Vite.
It runs entirely in the browser. **Test mode only:** responses are saved to this browser's
`localStorage` and are not sent anywhere. Google Sheets is not connected yet.

## Run locally

Requires Node.js 18 or newer.

```bash
npm install
npm run dev        # opens at http://localhost:5173
```

Other commands:

```bash
npm test           # unit tests for the conditional logic and payload
npm run typecheck  # TypeScript check
npm run build      # production build into dist/
npm run preview    # serve the production build locally
```

## How it is organised

- `src/survey/spec.ts` – the whole survey (copy, questions, options, required flags, follow-up rules). Edit questions here.
- `src/survey/logic.ts` – visibility, validation, and removal of answers to follow-ups that no longer apply.
- `src/survey/payload.ts` – builds the structured response object (one key per field, `null` if not shown or blank).
- `src/survey/storage.ts` – test-mode localStorage (responses and an in-progress draft).
- `src/components/` – intro, question screen, review, thank-you, and test tools.

## Response payload

```json
{
  "schema_version": "1.0",
  "survey_id": "evenly-research-survey",
  "mode": "test",
  "response_id": "...",
  "started_at": "...",
  "submitted_at": "...",
  "answers": { "q1_frequency": "...", "q6_own_delay_reason": "...", "q7_perceived_delay_reason": "...", "...": null }
}
```

Q6 (own behaviour) and Q7 (perception of others) are separate keys. Multiple choice (Q9) is an array.

## Test mode tools

On the intro and thank-you screens you can view, download or clear the responses stored in this browser.
The review screen shows the exact payload before you submit.

## Stage 2: sending responses to Google Sheets

Configuration (Vite env vars; put real values in git-ignored `.env.*.local` files, see `.env.example`):

| Variable | Meaning |
| --- | --- |
| `VITE_SURVEY_MODE` | `test` (default) or `live`. Live must be set explicitly. |
| `VITE_SUBMIT_URL` | The Apps Script web-app URL (`https://script.google.com/macros/s/…/exec`). |
| `VITE_ALLOW_LIVE_IN_DEV` | Only to try live mode in `npm run dev`; otherwise live mode is refused there. |

| Mode / URL | Behaviour |
| --- | --- |
| test, no URL | Local-only (as before): answers stay in this browser, test panels visible. |
| test + URL | Sends to the **TEST** tabs. Test panels visible. |
| live + URL | Sends to the live tabs. No test banner, panels, payload preview or stored-response list. |
| live, no/invalid URL | The app shows "This survey isn't available right now" and collects nothing. |

How a submission works: the response is first written to a small on-device queue (`evenly.outbox.v1`),
then POSTed as `text/plain` (avoids a CORS preflight, which Apps Script cannot answer). The thank-you
screen appears **only** after the script replies `ok:true` with the same `response_id` and both rows
`written`/`duplicate`. Failures retry automatically (2s, 5s, 10s, 20s, 40s, with jitter), then offer
"Try again"; coming back online retries immediately. The response ID makes retries safe: the server
reports `duplicate` instead of writing a second row. On confirmation the queued copy is deleted.
Anything left over (tab closed while offline) is delivered silently on the next visit.

Shared devices (live mode): unfinished drafts live in `sessionStorage` (cleared when the tab closes,
2-hour limit); a returning visitor sees only "Continue my survey / Start a new survey", never the earlier
name or answers; nothing about a finished response stays in storage or on screen; autofill is off.

Tests: `npm test` (unit tests + Apps Script tests). Browser integration tests run the real `Code.gs`
against the fake Google services: `node apps-script/tests/mockServer.mjs 8799`, then point Playwright at
a dev server built with a fake `VITE_SUBMIT_URL` and route that URL to the mock.
