# Last Week Results Feature - Implementation Summary

## Overview
Added functionality to scrape last week's completed matches with results, enabling future automation of Quinipolo corrections in the frontend.

## Implementation Date
2025-01-XX

## Changes Made

### 1. Type Updates (`src/types.ts`)
- Extended `Match` interface to include optional `homeScore` and `awayScore` fields
- This allows matches to carry result information when available

### 2. Date Utilities (`src/utils/date.ts`)
- Modified `getWindowBounds()` to accept a `lookBackward` parameter
- When `lookBackward = true`, calculates window as last 7 days (backward-looking)
- Updated `isWithinWindow()` to properly handle boundary dates for backward-looking windows

### 3. Main CLI (`src/index.ts`)
- Added `--last-week` flag parsing
- Created `handleLastWeekResults()` function that:
  - Fetches completed matches from RFEN using existing `fetchRfenResults()`
  - Filters matches to last 7 days window
  - Converts `CompletedMatch` objects to `Match` objects with scores
  - Attaches team IDs using existing `attachTeamIds()` function
  - Groups results by league
  - Prints formatted table and JSON output
- Created `printResultsTable()` function for displaying results
- Created `buildResultsRow()` helper for formatting table rows

### 4. Documentation
- Updated `README.md` with `--last-week` usage examples
- Updated `plan.txt` with implementation details and status

## Usage

```bash
# Fetch last week's completed matches with results
npm run scrape -- --last-week

# With debug mode to see team matching details
npm run scrape -- --last-week --debug
```

## Output Format

### Console Table
Shows columns:
- Liga (league ID)
- Día/Hora (date/time)
- Local (home team)
- Visitante (away team)
- Resultado (score: homeScore - awayScore)
- (Debug mode adds: Local (RFEN), Local ID, Visitante (RFEN), Visitante ID)

### JSON Output
Programmatic format with fields:
- `leagueId`, `leagueName`
- `homeTeam`, `awayTeam`
- `homeTeamId`, `awayTeamId` (may be null if team name doesn't match)
- `startTime` (ISO string)
- `homeScore`, `awayScore`
- `sourceUrl`

## Technical Details

### Data Source
- Uses Flashscore results endpoint only
- Flashscore: Uses `fetchFlashscoreResults()` which fetches from `/resultados/` pages (Últimos Resultados section)
- Flashscore provides comprehensive coverage (typically 200+ completed matches)
- RFEN results are not used as they duplicate Flashscore data

### Date Window
- Last 7 days from current date (backward-looking)
- Uses same date utilities as forward-looking mode but with `lookBackward = true`

### Team Matching
- Uses existing `attachTeamIds()` function
- Leverages fuzzy matching with Levenshtein distance
- Some teams may not match due to name variations (shown as `null` in JSON)

## Testing

Tested successfully:
- ✅ Fetches completed matches from RFEN
- ✅ Filters to last 7 days correctly
- ✅ Displays formatted table with scores
- ✅ Outputs JSON for programmatic consumption
- ✅ Team ID mapping works (with some expected nulls)
- ✅ Debug mode shows team matching details

## Future Enhancements

1. ✅ **Flashscore Completed Matches**: Completed - Now fetches from `/resultados/` pages
2. **Date Range Selection**: Allow custom date ranges (e.g., `--from-date` and `--to-date`)
3. **Export Formats**: Add CSV export option
4. **Quinipolo Correction**: Integrate with frontend to automatically correct Quinipolo answers based on results
5. **Deduplication Improvement**: Enhance duplicate detection to handle team name variations better

## Files Modified

- `src/types.ts` - Added score fields to Match interface
- `src/utils/date.ts` - Added backward-looking window support
- `src/index.ts` - Added last-week mode handling and results display
- `README.md` - Updated usage documentation
- `plan.txt` - Added implementation section

