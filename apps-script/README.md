# Evenly survey: Google Apps Script

Receives finished survey responses and writes them to one Google spreadsheet.

| Tab | Contents |
|---|---|
| `Survey Responses` / `TEST Survey Responses` | Research answers only. **No names or contact details.** |
| `Interview Contacts` / `TEST Interview Contacts` | `Respondent_Name`, interview consent, contact name, method and details. One row per response, linked by `response_id`. |
| `Codebook` | Every column: section, question text, type, options. |

Test submissions (`mode: "test"`) go to the `TEST` tabs; live ones (`mode: "live"`) to the others.
Multi-select answers are stored in one cell as `Option A | Option B`. Empty answers are blank cells.

## Files

- `Code.gs`: the web app (`doPost`, `doGet`) and the one-time `setup()`.
- `Schema.gs`: **generated**. Never edit it by hand. After any change to the survey run `npm run gen:script`, paste the new file into the Apps Script project, and run `setup()` again (it only adds missing columns at the end).
- `tests/`: automated tests that run the script against a fake spreadsheet (`npm test`).

## Setup (one time)

1. Create a new, **private** Google Sheet (for example "Evenly Research Survey").
2. **Extensions → Apps Script.** Replace the default code with `Code.gs`, and add a second file named `Schema.gs`.
3. Run `setup()` once and approve the permission prompt. It creates the five tabs, headers, plain-text formats and the Codebook, and sets:
   - `ACCEPTING_TEST = true`
   - `ACCEPTING_LIVE = false` (real collection stays **off** until you run `enableLiveCollection()`)
   - `RATE_LIMIT_PER_MIN = 30`, `DAILY_CAP = 1000` (change under Project Settings → Script properties)
4. **Deploy → New deployment → Web app.** Execute as **Me**; who has access: **Anyone**. Copy the `/exec` URL.
5. After editing the code later: **Deploy → Manage deployments → pencil → Version: New version**. This keeps the same URL.

## Admin functions (run from the editor)

`enableLiveCollection()`, `disableLiveCollection()`, `enableTestCollection()`, `disableTestCollection()`.
`disableLiveCollection()` is the kill switch: the survey then asks browsers to retry later and no live rows are written.

## What the script enforces

- Exact JSON shape; unknown or missing fields are rejected.
- Choice answers must match the survey's option text exactly; multi-select lists must be non-empty with no duplicates.
- Length limits: 200 (short text), 2000 (long text), 100 (name). These match the form.
- Contact details are rejected unless the respondent answered **Yes** to the interview question.
- Duplicate `response_id`s are not written twice. A retry after a partial failure completes the missing tab.
- Text starting with `=`, `+`, `-` or `@` gets a leading `'` and is stored as plain text, so it can never run as a formula (including after a CSV export). Analysis code can strip a leading apostrophe.
- Control characters and text-direction overrides are removed.
- Limits: 30 new responses per minute and 1,000 per day, counted separately for test and live.
- Logs never contain names or answers.
- `quality_flags`: `fast_submit` (under 45 s), `clock_skew`, `bad_duration`. Flagged rows are kept.

## Known limits

The endpoint URL is public, there is no shared secret, and `mode`/timestamps come from the browser.
Anyone who finds the URL can send well-formed fake responses within the limits above.
The rate limits are global, so a determined attacker could use up the quota and temporarily block real respondents.
