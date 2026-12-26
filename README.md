# Daily Bible Reading Plans

Automatically updates the Italian and English Craft reading plan documents. Each page has one centered, yellow callout that the workflow updates in place:

- Italian: `Oggi, 21 dicembre, leggiamo:`
- English: `Today, December 21, we're reading:`

On Sundays, the callout shows `Oggi, DD mese: Tempo di adorare!` / `Today, Month DD: Time to Worship!`, regardless of calendar entries. Missing calendar entries display “Nessuna lettura prevista” / “No reading scheduled.”

## Automation

GitHub Actions runs on hosted runners, so your computer does not need to be on. The schedule runs at 22:05 UTC during daylight saving time or 23:05 UTC during standard time, corresponding to approximately 12:05 AM Europe/Rome. If GitHub delays a scheduled run, it still updates the current Rome date instead of skipping it.

The workflow runs tests, previews the changes, updates Craft, and verifies the result. It stores pre-update backups as workflow artifacts for 30 days.

## Calendar

Add readings to `calendar/readings.json` using ISO dates and both language fields:

```json
[
  { "date": "2027-01-01", "it": "Salmi 1–2", "en": "Psalms 1–2" }
]
```

Dates may be omitted; the fallback message is used until a reading is added. Sunday entries are ignored; Sundays always use the worship message.

Special non-Sunday calendar entries can set `kind` to `review`, `reflection`, or `sharing` to use an activity-specific heading. Review entries contain only the passages in their text; reflection entries give a meditation prompt; sharing entries keep the date-only heading. Ordinary entries do not need a `kind`.

## Setup

1. Add the `CRAFT_API_KEY` repository secret in **Settings → Secrets and variables → Actions**. The key needs read and write access to both Craft documents.
2. Confirm the document IDs and API URL in `config.json`.
3. Keep the workflow enabled on the repository’s default branch.

Commit calendar changes to the default branch. The next scheduled run will use them.

## Local commands

Requires Node.js 20 or later.

```bash
npm test
npm run plan -- --date 2027-01-01
npm run craft:plan -- --date 2027-01-01
npm run craft:write -- --date 2027-01-01
```

`craft:plan` and `craft:write` run in read-only preview mode by default. To write from a local machine, use `npm run craft:write -- --date YYYY-MM-DD --apply --yes`.

To run the workflow manually, open **Actions → Daily Bible reading update → Run workflow** and optionally provide a date.
