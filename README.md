# DienstBeleg

A works council approves the duty roster for a month. The hours actually worked often look different. DienstBeleg compares the two versions and writes each difference, with name, day and time, into a numbered list for the next meeting.

![Result for the built-in example](docs/screenshot.png)

The interface is in German. **This is a test version: please use invented data only, never a real roster with names.**

## Try it

Download `release/DienstBeleg.html`, open it in a browser and choose "Erfundenes Beispiel laden". It is one file. It makes no network requests; a content security policy blocks them.

## What it reads

- A grid pasted from a spreadsheet: names down, days across, with shift codes or times.
- For the worked hours also a list with name, date, start and end.

Meanings of shift codes are only suggested: there is no report until each one is confirmed, and new input asks again. The days in the header must be complete, otherwise the page stops. Names that appear in only one version can be matched by hand. Days it could not compare are listed as not compared, so an empty result is not mistaken for a clean one.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Engine and table reading, including 200 invented months with known changes |
| `npm run test:browser` | Built file in Microsoft Edge, desktop and phone size, offline. Needs `playwright-core` |

## Limits

- It states differences. It does not judge whether one was allowed, and it knows no collective agreements or emergencies.
- Two rosters do not show who wanted a change or when it was announced.
- People with the same name need a column with a personnel number. In a list without one they are treated as one person.
- Breaks, on-call duty and weekly hours are not calculated.
- Rest times that cross the edge of the table are not seen.
- Clock changes follow the EU rule.
- It reads pasted tables and CSV, not Excel files.
- Tested with invented rosters only, in Microsoft Edge only. No works council has used it.

## Made with AI assistance

Code, tests and texts were written with AI assistants (Claude and Codex). One wrote, the other reviewed; the review findings became tests.

## License

No license has been chosen yet, so the usual copyright applies.
