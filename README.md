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
