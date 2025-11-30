# Quinipolo Scraper

CLI utility that collects the next 7 days of Spanish water polo fixtures from Flashscore, RFEN and Champions League sources, prioritising weekend matches each Wednesday run.

## Usage

```bash
npm install
npm run scrape
# Get last week's completed matches with results
npm run scrape -- --last-week
# Preview Quinipolo payload (requires league UUID)
npm run scrape -- --quinipolo 3cc750df-b2ee-4a1f-92e4-cc743b9d01c4
# Preview + POST (token via flag or QUINIPOLO_TOKEN env)
QUINIPOLO_TOKEN=eyJhbGciOi... npm run scrape -- --quinipolo 3cc750df-b2ee-4a1f-92e4-cc743b9d01c4 --post-quinipolo
# or
npm run scrape -- --quinipolo 3cc750df-b2ee-4a1f-92e4-cc743b9d01c4 --post-quinipolo --quinipolo-token eyJhbGciOi...
```

> When running inside Cursor’s sandbox, add `required_permissions: ['network']` so HTTP requests to Flashscore/RFEN succeed. Without network access the scraper will exit early with a warning.

Results print in a console table with columns `Liga`, `Día/Hora`, `Local`, `Visitante` plus a short list of Champions League (men + women) suggestions sourced from Flashscore.

When `--last-week` is provided, the CLI fetches completed matches from the last 7 days with their results (scores). Output includes a table showing `Liga`, `Día/Hora`, `Local`, `Visitante`, `Resultado` (homeScore - awayScore), plus JSON output for programmatic consumption. This mode is useful for automating Quinipolo corrections in the frontend.

When `--quinipolo <league_uuid>` is provided, the CLI prints a JSON payload ready for `POST https://quinipolo.onrender.com/api/quinipolos`, using `creation_date = now()` and `end_date = first match kickoff`. Add `--post-quinipolo` plus either `--quinipolo-token <token>` or an environment variable `QUINIPOLO_TOKEN` to have the CLI submit the payload automatically (response body is logged to stdout). Without the token flag/env, the tool falls back to preview-only mode.

## Configuration

- League quotas and URLs live in `src/config.ts`.
- Time window (next 7 days) and weekend preference are handled in `src/utils/date.ts` and `src/utils/matchSelector.ts`.

## Development

- `npm run build` compiles TypeScript.
- Adjust selectors in `src/clients/*` if source HTML changes.

