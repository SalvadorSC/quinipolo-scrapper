# Quinipolo Scraper

CLI utility that collects the next 7 days of Spanish water polo fixtures from Flashscore, RFEN and Champions League sources, prioritising weekend matches each Wednesday run.

## Usage

```bash
npm install
npm run scrape
```

> When running inside Cursor’s sandbox, add `required_permissions: ['network']` so HTTP requests to Flashscore/RFEN succeed. Without network access the scraper will exit early with a warning.

Results print in a console table with columns `Liga`, `Día/Hora`, `Local`, `Visitante` plus a short list of Champions League (men + women) suggestions sourced from Flashscore.

## Configuration

- League quotas and URLs live in `src/config.ts`.
- Time window (next 7 days) and weekend preference are handled in `src/utils/date.ts` and `src/utils/matchSelector.ts`.

## Development

- `npm run build` compiles TypeScript.
- Adjust selectors in `src/clients/*` if source HTML changes.

