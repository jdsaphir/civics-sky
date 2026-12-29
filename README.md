# Civics Sky

A game for learning the 128 civics questions of the U.S. naturalization test (2025 version). It installs on a phone, works offline, and has no account, ads or tracking. Progress stays in the browser.

This project is not made or approved by USCIS.

## Run it

```
npm install
npm run dev            # work on it
npm test               # all tests
npm run browser-check  # builds, then plays the app in Chrome (needs Chrome)
npm run verify-data    # compares every question with the official PDF, using Poppler's pdftotext
npm run update-data    # reads all sources and writes public/data/civics.json
npm run checker-report # borderline answers and how the checker treats them
```

## How updates work

`.github/workflows/publish.yml` runs every day. It reads the sources, merges them into `public/data/civics.json`, checks the file and publishes the app. The app downloads that file when it opens and when the phone comes back online. A copy ships with the app, so it always works offline. A broken or older download never replaces a good one.

- **Officials** change only when two sources agree. Until then the last confirmed name stays, the app says "Being checked", and an issue opens. Someone elected but not yet in office is never shown.
- **Terms have end dates.** When a term ends, the app marks the answer as "Being checked" by itself, even offline, until two sources confirm who holds the office.
- **Question text** changes only if the new PDF passes every check: count, numbering, answers, sections and the passing rules.
- **A new test version** never replaces this one. An issue opens instead.

## Sources

| What | Where |
| --- | --- |
| Questions and answers | USCIS PDF of the 128 questions (form M-1778) |
| Test rules, test versions | USCIS civics test pages |
| President, vice president | USCIS test updates, congress-legislators, whitehouse.gov |
| Speaker | USCIS test updates, speaker.gov, house.gov, congress-legislators |
| Chief justice | USCIS test updates, supremecourt.gov |
| Senators | congress-legislators, senate.gov |
| Representatives, districts | congress-legislators, clerk.house.gov |
| Governors | National Governors Association, Wikipedia, usa.gov |

The addresses are in `scripts/sources.ts`.

## When an issue opens

Issues close by themselves once the problem is gone. Many need nothing from you.

| Issue | What to do |
| --- | --- |
| A seat is waiting for two sources | Wait a few days. This is normal after an election or a resignation. If it stays, look at the sources named in the issue. |
| Many seats at once | Normal in the first days of January after an election. |
| A source keeps failing | Open its address. If it moved, change it in `scripts/sources.ts`. If the page looks different, fix its reader in the same file. |
| The question file was not accepted | Compare the PDF with the reasons in the issue. If USCIS changed the layout, fix `scripts/parse-pdf.ts`, then run `npm run verify-data`. |
| A new test version | Find out which version applies to you. Switching is a decision for a person. |
| New data was not published | Open the log. Usually a new name or wording needs a line in `data/checker.txt`. |

## Where things are

- `public/data/civics.json`: official questions, answers and officials. Written by the update, never by hand.
- `data/checker.txt`: other ways to say an answer that the app accepts. Not from USCIS, and the app says so.
- `data/tips.json`: memory tips. Not from USCIS, and the app says so.
- `src/core`: answer checker, game rules, stats. `src/app`: screens.
- `scripts/merge.ts`: the two-source rule.

If GitHub pauses the daily run (it does so after 60 days without activity in the repository), start it again under Actions.
