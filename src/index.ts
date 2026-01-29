import { format } from "date-fns";
import {
  fetchFlashscoreMatches,
  fetchFlashscoreResults,
} from "./clients/flashscore";
import {
  fetchChampionsLeagueEvents,
  fetchChampionsLeagueResults,
} from "./clients/championsLeague";
import {
  fetchRfenMatches,
  fetchRfenResults,
  CompletedMatch,
} from "./clients/rfen";
import { fetchFlashscoreHeadToHeadScores } from "./clients/flashscoreHeadToHead";
import { leagues, quinipoloApiUrl } from "./config";
import { teamMap } from "./data/teamMap";
import { ChampionsLeagueEvent, Match, QuinipoloPayload } from "./types";
import {
  filterMatchesWithinWindow,
  pickMatchesWithWeekendBias,
  RankedMatch,
  RankingResult,
} from "./utils/matchSelector";
import { getWindowBounds, isWithinWindow } from "./utils/date";
import {
  getMatchDiagnostics,
  MatchCandidate,
  MatchResult,
} from "./utils/teamMatcher";
import {
  buildHeadToHeadIndex,
  buildTableStats,
  getHeadToHeadScore,
  getTableGap,
  HeadToHeadIndex,
  TableStats,
} from "./utils/headToHead";
import { buildQuinipoloPayload } from "./utils/quinipoloBuilder";

async function handleAllMatches(debugMode: boolean) {
  console.info("Fetching all matches (upcoming and completed)...");

  // Fetch both upcoming and completed matches
  const [flashMatches, rfenMatches, flashscoreResults, rfenResults] =
    await Promise.all([
      fetchFlashscoreMatches().catch((err) => {
        console.error("Flashscore matches fetch failed:", err.message);
        return [];
      }),
      fetchRfenMatches().catch((err) => {
        console.error("RFEN matches fetch failed:", err.message);
        return [];
      }),
      fetchFlashscoreResults().catch((err) => {
        console.error("Flashscore results fetch failed:", err.message);
        return [];
      }),
      fetchRfenResults().catch((err) => {
        console.error("RFEN results fetch failed:", err.message);
        return [];
      }),
    ]);

  console.info(
    `Fetched counts -> Upcoming: Flashscore ${flashMatches.length}, RFEN ${rfenMatches.length} | Completed: Flashscore ${flashscoreResults.length}, RFEN ${rfenResults.length}`
  );

  // Convert CompletedMatch[] to Match[] by adding leagueName
  const rfenResultsAsMatches: Match[] = rfenResults.map((result) => {
    const league = leagues.find((l) => l.id === result.leagueId);
    return {
      ...result,
      leagueName: league?.name ?? result.leagueId,
    };
  });

  // Combine all matches
  const allMatches: Match[] = [
    ...flashMatches,
    ...rfenMatches,
    ...flashscoreResults,
    ...rfenResultsAsMatches,
  ];

  // Create a map to deduplicate matches (prefer completed over upcoming)
  // Key: `${leagueId}:${homeTeam}:${awayTeam}:${startTime}`
  const matchMap = new Map<string, Match>();

  for (const match of allMatches) {
    const key = `${match.leagueId}:${match.homeTeam}:${match.awayTeam}:${match.startTime}`;
    const existing = matchMap.get(key);

    // Prefer completed matches (those with scores) over upcoming ones
    if (
      !existing ||
      (match.homeScore !== undefined && match.awayScore !== undefined)
    ) {
      matchMap.set(key, match);
    }
  }

  const uniqueMatches = Array.from(matchMap.values());
  console.info(
    ` -> ${uniqueMatches.length} unique matches after deduplication`
  );

  // Attach team IDs
  attachTeamIds(uniqueMatches, debugMode);

  // Group by league and sort by date
  const matchesByLeague: Record<string, Match[]> = {};
  for (const league of leagues) {
    const leagueMatches = uniqueMatches.filter((m) => m.leagueId === league.id);
    if (leagueMatches.length > 0) {
      matchesByLeague[league.id] = leagueMatches.sort(
        (a, b) =>
          new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      );
    }
  }

  // Print all matches table
  printAllMatchesTable(matchesByLeague, debugMode);
}

async function handleLastWeekResults(
  start: Date,
  end: Date,
  debugMode: boolean
) {
  console.info(
    `Fetching completed matches from last 7 days (${format(
      start,
      "dd/LL/yyyy"
    )} to ${format(end, "dd/LL/yyyy")})...`
  );

  // Fetch completed matches from Flashscore and Champions League results pages
  const [flashscoreResults, championsLeagueResults] = await Promise.all([
    fetchFlashscoreResults().catch((err) => {
      console.error("Flashscore results fetch failed:", err.message);
      return [];
    }),
    fetchChampionsLeagueResults().catch((err) => {
      console.error("Champions League results fetch failed:", err.message);
      return [];
    }),
  ]);

  console.info(
    `Fetched ${flashscoreResults.length} completed matches from Flashscore, ${championsLeagueResults.length} from Champions League`
  );

  // Combine all results
  const allResults = [...flashscoreResults, ...championsLeagueResults];

  // Filter to last 7 days window
  const matchesInWindow = allResults.filter((match) =>
    isWithinWindow(match.startTime, start, end)
  );

  console.info(
    ` -> ${matchesInWindow.length} matches within last 7-day window`
  );

  // Attach team IDs
  attachTeamIds(matchesInWindow, debugMode);

  // Group by league (including CL and CLF)
  const resultsByLeague: Record<string, Match[]> = {};

  // Add domestic leagues
  for (const league of leagues) {
    const leagueMatches = matchesInWindow.filter(
      (m) => m.leagueId === league.id
    );
    if (leagueMatches.length > 0) {
      resultsByLeague[league.id] = leagueMatches.sort(
        (a, b) =>
          new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
      );
    }
  }

  // Add Champions League (CL and CLF)
  const clMatches = matchesInWindow.filter((m) => m.leagueId === "CL");
  const clfMatches = matchesInWindow.filter((m) => m.leagueId === "CLF");
  if (clMatches.length > 0) {
    resultsByLeague["CL"] = clMatches.sort(
      (a, b) =>
        new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
  }
  if (clfMatches.length > 0) {
    resultsByLeague["CLF"] = clfMatches.sort(
      (a, b) =>
        new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
  }

  // Print results table
  printResultsTable(resultsByLeague, debugMode);

  // Print JSON output
  console.log("\nJSON output (for programmatic consumption):");
  const jsonOutput = Object.values(resultsByLeague)
    .flat()
    .map((match) => ({
      leagueId: match.leagueId,
      leagueName: match.leagueName,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      startTime: match.startTime,
      homeScore: match.homeScore,
      awayScore: match.awayScore,
      homeRegulationScore: match.homeRegulationScore,
      awayRegulationScore: match.awayRegulationScore,
      status: match.status,
      wentToPenalties: match.wentToPenalties,
      outcome: getMatchOutcome(match),
      sourceUrl: match.sourceUrl,
      source:
        match.leagueId === "CL" || match.leagueId === "CLF"
          ? "championsLeague"
          : "flashscore",
    }));
  console.log(JSON.stringify(jsonOutput, null, 2));
}

function printHelp() {
  console.log(`
Quinipolo Scraper - CLI utility for collecting water polo fixtures

Usage:
  npm run scrape [options]

Commands:
  --help, -h                    Show this help message
  --all                         Show all matches found (upcoming and completed)
  --last-week                   Fetch completed matches from last 7 days with results
  --with-discarded              Show discarded matches in addition to selected ones
  --debug                       Show extra matching details and team ID diagnostics
  --easy                        Enable easy mode (swaps one pick per league for a higher gap match)
  --quinipolo <league_id>       Preview Quinipolo payload for the specified league UUID
  --post-quinipolo              POST the Quinipolo payload to the API (requires --quinipolo)
  --quinipolo-token <token>     Authentication token for posting (or use QUINIPOLO_TOKEN env var)

Examples:
  npm run scrape                                    # Default: fetch and select matches for next 7 days
  npm run scrape -- --all                           # Show all matches (upcoming and completed)
  npm run scrape -- --last-week                     # Get last week's completed matches with results
  npm run scrape -- --debug                         # Show detailed matching information
  npm run scrape -- --with-discarded                # Show both selected and discarded matches
  npm run scrape -- --easy                          # Enable easy mode
  npm run scrape -- --quinipolo <uuid>              # Preview Quinipolo payload
  npm run scrape -- --quinipolo <uuid> --post-quinipolo --quinipolo-token <token>  # Preview and POST

Environment Variables:
  QUINIPOLO_TOKEN                Authentication token for posting Quinipolo payloads

For more information, see README.md
`);
}

async function main() {
  const args = process.argv.slice(2);

  // Check for help flag
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return;
  }

  const allMode = args.includes("--all");
  const lastWeekMode = args.includes("--last-week");
  const { start, end } = getWindowBounds(new Date(), lastWeekMode);
  const showDiscarded = args.includes("--with-discarded");
  const debugMode = args.includes("--debug");
  const easyMode = args.includes("--easy");
  const quinipoloLeagueId = getFlagValue(args, "--quinipolo");
  const postQuinipolo = args.includes("--post-quinipolo");
  const quinipoloToken =
    getFlagValue(args, "--quinipolo-token") ?? process.env.QUINIPOLO_TOKEN;

  if (allMode) {
    await handleAllMatches(debugMode);
    return;
  }

  if (lastWeekMode) {
    await handleLastWeekResults(start, end, debugMode);
    return;
  }
  const [flashMatches, rfenMatches, championsLeague, completedResults] =
    await Promise.all([
      fetchFlashscoreMatches().catch((err) => {
        console.error("Flashscore fetch failed:", err.message);
        return [];
      }),
      fetchRfenMatches().catch((err) => {
        console.error("RFEN fetch failed:", err.message);
        return [];
      }),
      fetchChampionsLeagueEvents().catch((err) => {
        console.error("Champions League fetch failed:", err.message);
        return [];
      }),
      fetchRfenResults().catch((err) => {
        console.error("RFEN results fetch failed:", err.message);
        return [];
      }),
    ]);

  console.info(
    `Fetched counts -> Flashscore: ${flashMatches.length}, RFEN: ${rfenMatches.length}, Champions League: ${championsLeague.length}`
  );
  const flashscoreWindowIds = flashMatches
    .filter(
      (match) =>
        match.flashscoreId && isWithinWindow(match.startTime, start, end)
    )
    .map((match) => match.flashscoreId!);
  const flashscoreH2hScores = await fetchFlashscoreHeadToHeadScores(
    flashscoreWindowIds
  );

  const combinedMatches: Match[] = [...flashMatches, ...rfenMatches];
  attachTeamIds(combinedMatches, debugMode);
  const headToHeadIndex = buildHeadToHeadIndex(completedResults);
  const tableStats = buildTableStats(completedResults);
  const selectedByLeague: Record<string, RankedMatch[]> = {};
  const discardedByLeague: Record<string, RankedMatch[]> = {};

  for (const league of leagues) {
    const leagueMatches = combinedMatches.filter(
      (m) => m.leagueId === league.id
    );
    console.info(
      `Found ${leagueMatches.length} raw matches for ${league.name}`
    );
    const inWindow = filterMatchesWithinWindow(leagueMatches, start, end);
    console.info(` -> ${inWindow.length} within 7-day window`);
    const ranking = pickMatchesWithWeekendBias(
      inWindow,
      league.quota,
      (match) =>
        computeClosenessScore(
          match,
          headToHeadIndex,
          tableStats,
          flashscoreH2hScores
        )
    );
    const adjustedRanking = easyMode
      ? applyEasyMode(ranking, league.name)
      : ranking;
    if (ranking.selected.length < league.quota) {
      console.warn(
        ` -> Selected ${ranking.selected.length}/${league.quota} matches for ${league.name}. Possible data shortage or selector issue.`
      );
    }
    selectedByLeague[league.id] = adjustedRanking.selected;
    discardedByLeague[league.id] = adjustedRanking.discarded;
  }

  if (easyMode) {
    console.log(
      "Easy mode enabled: each league swaps one pick for a higher gap match."
    );
  }
  printTable(selectedByLeague, "Selected matches", debugMode);
  printChampionsLeague(championsLeague, start, end);
  if (showDiscarded) {
    printTable(discardedByLeague, "Discarded matches", debugMode);
  } else {
    console.log(
      "If you want to see the discarded matches, run npm run scrape -- --with-discarded"
    );
    if (!debugMode) {
      console.log("For extra matching details, run npm run scrape -- --debug");
    }
  }

  if (quinipoloLeagueId) {
    console.info(
      `Quinipolo preview requested. Target league_id: ${quinipoloLeagueId}`
    );
    await buildAndHandleQuinipoloPayload(selectedByLeague, {
      leagueId: quinipoloLeagueId,
      post: postQuinipolo,
      token: quinipoloToken,
    });
  } else if (postQuinipolo) {
    console.warn(
      "Flag --post-quinipolo was provided without --quinipolo <league_id>; skipping upload."
    );
  }
}

function computeClosenessScore(
  match: Match,
  headToHeadIndex: HeadToHeadIndex,
  tableStats: TableStats,
  flashscoreH2hScores: Map<string, number>
) {
  if (match.flashscoreId) {
    const feedScore = flashscoreH2hScores.get(match.flashscoreId);
    if (feedScore !== undefined) {
      return feedScore;
    }
  }
  const h2hScore = getHeadToHeadScore(
    headToHeadIndex,
    match.leagueId,
    match.homeTeam,
    match.awayTeam
  );
  if (h2hScore !== undefined) {
    return h2hScore;
  }

  const tableGap = getTableGap(
    tableStats,
    match.leagueId,
    match.homeTeam,
    match.awayTeam
  );
  if (tableGap !== undefined) {
    return tableGap;
  }

  return Number.POSITIVE_INFINITY;
}

function printAllMatchesTable(
  matchesByLeague: Record<string, Match[]>,
  debugMode: boolean
) {
  const allMatches = Object.values(matchesByLeague).flat();
  if (allMatches.length === 0) {
    console.warn("No matches found.");
    return;
  }

  const rows = allMatches.map((match) => buildAllMatchesRow(match, debugMode));
  console.log("\nAll Matches (upcoming and completed):");
  console.table(rows);

  // Print summary by league
  console.log("\nSummary by league:");
  for (const league of leagues) {
    const leagueMatches = matchesByLeague[league.id] ?? [];
    if (leagueMatches.length > 0) {
      const completed = leagueMatches.filter(
        (m) => m.homeScore !== undefined && m.awayScore !== undefined
      ).length;
      const upcoming = leagueMatches.length - completed;
      console.log(
        `  ${league.name}: ${leagueMatches.length} match(es) (${completed} completed, ${upcoming} upcoming)`
      );
    }
  }
}

function buildAllMatchesRow(match: Match, debugMode: boolean) {
  const localDb = getTeamNameById(match.homeTeamId) ?? match.homeTeam;
  const visitorDb = getTeamNameById(match.awayTeamId) ?? match.awayTeam;
  const isCompleted =
    match.homeScore !== undefined && match.awayScore !== undefined;
  const score = isCompleted
    ? `${match.homeScore} - ${match.awayScore}`
    : "Upcoming";
  const status = isCompleted ? match.status || "FT" : "Scheduled";
  const penaltiesColumn =
    isCompleted && (match.wentToPenalties || match.status === "PEN")
      ? "Yes"
      : isCompleted
      ? "No"
      : "—";

  const row: Record<string, string> = {
    Liga: match.leagueId,
    "Día/Hora": format(new Date(match.startTime), "dd/LL HH:mm"),
    Local: localDb,
    Visitante: visitorDb,
    Resultado: score,
    Estado: status,
    Penalties: penaltiesColumn,
  };

  if (isCompleted) {
    row.Outcome = getMatchOutcome(match);
  }

  if (debugMode) {
    row["Local (Source)"] = match.homeTeam;
    row["Local ID"] = match.homeTeamId ?? "—";
    row["Visitante (Source)"] = match.awayTeam;
    row["Visitante ID"] = match.awayTeamId ?? "—";
  }

  return row;
}

function printResultsTable(
  resultsByLeague: Record<string, Match[]>,
  debugMode: boolean
) {
  const allMatches = Object.values(resultsByLeague).flat();
  if (allMatches.length === 0) {
    console.warn("No completed matches found in the last 7 days.");
    return;
  }

  const rows = allMatches.map((match) => buildResultsRow(match, debugMode));
  console.log("\nLast Week Results (completed matches):");
  console.table(rows);

  // Print summary by league
  console.log("\nSummary by league:");
  for (const league of leagues) {
    const leagueMatches = resultsByLeague[league.id] ?? [];
    if (leagueMatches.length > 0) {
      console.log(`  ${league.name}: ${leagueMatches.length} match(es)`);
    }
  }
  // Add Champions League summaries
  if (resultsByLeague["CL"]) {
    console.log(
      `  Champions League (Men): ${resultsByLeague["CL"].length} match(es)`
    );
  }
  if (resultsByLeague["CLF"]) {
    console.log(
      `  Champions League (Women): ${resultsByLeague["CLF"].length} match(es)`
    );
  }
}

/**
 * Determines the match outcome based on scores, status, and penalty indicators
 * Returns: "Tie" if scores are equal and match didn't go to penalties,
 *          "Tie (PEN)" if regulation scores were equal and match went to penalties,
 *          winner team name if home/away wins (including penalty shootouts),
 *          or "N/A" if scores are missing
 */
function getMatchOutcome(match: Match): string {
  if (match.homeScore === undefined || match.awayScore === undefined) {
    return "N/A";
  }

  const homeTeamName = getTeamNameById(match.homeTeamId) ?? match.homeTeam;
  const awayTeamName = getTeamNameById(match.awayTeamId) ?? match.awayTeam;

  // Check if match went to penalties (via HTML "Tras pen." indicator or status)
  const wentToPenalties = match.wentToPenalties || match.status === "PEN";

  // If match went to penalties, check regulation scores to determine if it was a tie
  if (
    wentToPenalties &&
    match.homeRegulationScore !== undefined &&
    match.awayRegulationScore !== undefined
  ) {
    // Regulation scores are available - use them to determine if it was a tie
    if (match.homeRegulationScore === match.awayRegulationScore) {
      return "Tie (PEN)";
    }
    // Regulation scores were not equal, so it wasn't a tie (unusual but possible)
    // The final score after penalties determines the winner
    return match.homeScore > match.awayScore ? homeTeamName : awayTeamName;
  }

  // No regulation scores available - use final scores
  // If scores are equal
  if (match.homeScore === match.awayScore) {
    // If match went to penalties, it was a tie in regulation/extra time
    if (wentToPenalties) {
      return "Tie (PEN)";
    }
    // Regular tie
    return "Tie";
  }

  // Scores are not equal - determine winner
  // If match went to penalties, the higher score won via penalty shootout
  // Otherwise, it's a regular win
  return match.homeScore > match.awayScore ? homeTeamName : awayTeamName;
}

function buildResultsRow(match: Match, debugMode: boolean) {
  const localDb = getTeamNameById(match.homeTeamId) ?? match.homeTeam;
  const visitorDb = getTeamNameById(match.awayTeamId) ?? match.awayTeam;
  const score =
    match.homeScore !== undefined && match.awayScore !== undefined
      ? `${match.homeScore} - ${match.awayScore}`
      : "N/A";

  // Determine if match went to penalties
  const wentToPenalties = match.wentToPenalties || match.status === "PEN";
  const penaltiesColumn = wentToPenalties ? "Yes" : "No";

  const row: Record<string, string> = {
    Liga: match.leagueId,
    "Día/Hora": format(new Date(match.startTime), "dd/LL HH:mm"),
    Local: localDb,
    Visitante: visitorDb,
    Resultado: score,
    Penalties: penaltiesColumn,
    Outcome: getMatchOutcome(match),
  };

  if (debugMode) {
    row["Local (RFEN)"] = match.homeTeam;
    row["Local ID"] = match.homeTeamId ?? "—";
    row["Visitante (RFEN)"] = match.awayTeam;
    row["Visitante ID"] = match.awayTeamId ?? "—";
  }

  return row;
}

function printTable(
  selected: Record<string, RankedMatch[]>,
  title: string,
  debugMode: boolean
) {
  const entries = Object.values(selected).flat();
  const orderedEntries = moveHardestToBottom(entries);
  const rows = orderedEntries.map(({ match, closeness }) =>
    buildRow(match, closeness, debugMode)
  );
  if (rows.length === 0) {
    console.warn(`No entries available for ${title}.`);
    return;
  }
  console.log(`\n${title}`);
  console.table(rows);
  printMedian(entries);
}

function buildRow(match: Match, closeness: number, debugMode: boolean) {
  const localDb = getTeamNameById(match.homeTeamId) ?? match.homeTeam;
  const visitorDb = getTeamNameById(match.awayTeamId) ?? match.awayTeam;
  const row: Record<string, string> = {
    Liga: match.leagueId,
    "Día/Hora": format(new Date(match.startTime), "dd/LL HH:mm"),
    Local: localDb,
  };
  if (debugMode) {
    row["Local (Flashscore)"] = match.homeTeam;
    row["Local ID"] = match.homeTeamId ?? "—";
  }
  row.Visitante = visitorDb;
  if (debugMode) {
    row["Visitante (Flashscore)"] = match.awayTeam;
    row["Visitante ID"] = match.awayTeamId ?? "—";
  }
  row["Closeness Score"] = formatCloseness(closeness);
  return row;
}

function applyEasyMode(
  ranking: RankingResult,
  leagueName: string
): RankingResult {
  if (ranking.selected.length === 0 || ranking.discarded.length === 0) {
    return ranking;
  }

  const poolSize = Math.min(3, ranking.discarded.length);
  const easyPool = ranking.discarded.slice(-poolSize);
  const easyPick =
    easyPool[Math.floor(Math.random() * easyPool.length)] ?? null;
  if (!easyPick) {
    return ranking;
  }

  const selectedIndex = Math.floor(Math.random() * ranking.selected.length);
  const replaced = ranking.selected[selectedIndex];
  if (!replaced) {
    return ranking;
  }

  const selected = ranking.selected.slice();
  selected[selectedIndex] = easyPick;

  const discarded = ranking.discarded
    .filter((entry) => entry !== easyPick)
    .concat(replaced);

  console.info(
    `[Easy mode] ${leagueName}: swapped ${describeMatch(
      replaced
    )} with ${describeMatch(easyPick)}`
  );

  return { selected, discarded };
}

function printChampionsLeague(
  events: ChampionsLeagueEvent[],
  start: Date,
  end: Date
) {
  const men = filterAndSort(
    events,
    start,
    end,
    (event) => !event.sourceUrl?.includes("women")
  );
  const women = filterAndSort(events, start, end, (event) =>
    event.sourceUrl?.includes("women")
  );

  console.log("\nChampions League suggestions:");
  printCategory("Men", men);
  printCategory("Women", women);
}

function filterAndSort(
  events: ChampionsLeagueEvent[],
  start: Date,
  end: Date,
  predicate: (event: ChampionsLeagueEvent) => boolean
) {
  return events
    .filter(
      (event) => predicate(event) && isWithinWindow(event.startTime, start, end)
    )
    .sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );
}

function printCategory(label: string, events: ChampionsLeagueEvent[]) {
  console.log(` ${label}:`);
  if (events.length === 0) {
    console.log("  (no fixtures in the next 7 days)");
  } else {
    events.forEach((event) => {
      const formatted = format(new Date(event.startTime), "dd/LL HH:mm");
      console.log(
        `  - ${formatted} · ${event.title} (${
          event.stage ?? "Champions League"
        })`
      );
    });
  }
}

function formatCloseness(value: number) {
  if (!Number.isFinite(value)) {
    return "N/A";
  }
  return value.toFixed(2);
}

function describeMatch(entry: RankedMatch) {
  return `${entry.match.homeTeam} vs ${entry.match.awayTeam} (${formatCloseness(
    entry.closeness
  )})`;
}

function moveHardestToBottom(entries: RankedMatch[]) {
  if (entries.length <= 1) {
    return entries;
  }
  let hardestIndex = -1;
  let hardestScore = Number.POSITIVE_INFINITY;
  entries.forEach((entry, index) => {
    if (Number.isFinite(entry.closeness) && entry.closeness < hardestScore) {
      hardestScore = entry.closeness;
      hardestIndex = index;
    }
  });
  if (hardestIndex <= -1) {
    return entries;
  }
  const reordered = entries.slice();
  const [hardest] = reordered.splice(hardestIndex, 1);
  if (!hardest) {
    return entries;
  }
  reordered.push(hardest);
  return reordered;
}

function printMedian(entries: RankedMatch[]) {
  if (entries.length === 0) return;
  const sorted = entries
    .map((entry) => entry.closeness)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (sorted.length === 0) return;
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[mid - 1]! + sorted[mid]!) / 2
      : sorted[mid]!;
  console.log(`Median closeness: ${formatCloseness(median)}`);
}

function attachTeamIds(matches: Match[], debugMode: boolean) {
  const warned = new Set<string>();
  matches.forEach((match) => {
    const isChampionsLeague =
      match.leagueId === "CL" || match.leagueId === "CLF";
    if (!match.homeTeamId) {
      const thresholds = getConfidenceThresholds(
        match.homeTeam,
        isChampionsLeague
      );
      const homeId = findTeamId(
        match.homeTeam,
        `${match.leagueId}:home:${match.homeTeam}`,
        thresholds,
        warned,
        debugMode,
        isChampionsLeague
      );
      if (homeId !== undefined) {
        match.homeTeamId = homeId;
      }
    }
    if (!match.awayTeamId) {
      const thresholds = getConfidenceThresholds(
        match.awayTeam,
        isChampionsLeague
      );
      const awayId = findTeamId(
        match.awayTeam,
        `${match.leagueId}:away:${match.awayTeam}`,
        thresholds,
        warned,
        debugMode,
        isChampionsLeague
      );
      if (awayId !== undefined) {
        match.awayTeamId = awayId;
      }
    }
  });
}

function findTeamId(
  name: string,
  key: string,
  thresholds: { confident: number; low: number },
  warned: Set<string>,
  debugMode: boolean,
  isChampionsLeague = false
): string | null | undefined {
  const diagnostics = getMatchDiagnostics(name);
  const result = diagnostics?.best;

  if (!result) {
    logOnce(warned, `${key}:missing`, debugMode, () => {
      const context = isChampionsLeague ? " (Champions League)" : "";
      console.warn(
        `No Supabase team candidates for "${name}"${context}. Consider adding an alias.`
      );
    });
    return undefined;
  }

  if (result.confidence >= thresholds.confident) {
    return result.id;
  }

  logOnce(warned, `${key}:low`, debugMode, () => {
    const context = isChampionsLeague ? " (Champions League)" : "";
    console.warn(
      `Low-confidence match${context} for "${name}" -> ${describeCandidate(
        result
      )}. Suggestions: ${describeSuggestions(result.suggestions)}`
    );
  });

  if (result.confidence >= thresholds.low) {
    return result.id;
  }

  logOnce(warned, `${key}:reject`, debugMode, () => {
    const context = isChampionsLeague ? " (Champions League)" : "";
    console.warn(
      `No ID assigned${context} for "${name}". Closest candidate: ${describeCandidate(
        result
      )}. Suggestions: ${describeSuggestions(result.suggestions)}`
    );
  });

  return null;
}

function getConfidenceThresholds(name: string, isChampionsLeague = false) {
  const length = name.replace(/[^a-z0-9]/gi, "").length;

  // For Champions League matches, use more lenient thresholds (~12-15% reduction)
  // This helps match international teams that may have different naming conventions
  if (isChampionsLeague) {
    if (length >= 12) {
      return { confident: 0.8, low: 0.65 };
    }
    if (length >= 9) {
      return { confident: 0.76, low: 0.62 };
    }
    if (length >= 6) {
      return { confident: 0.72, low: 0.58 };
    }
    return { confident: 0.68, low: 0.52 };
  }

  // Original thresholds for domestic matches
  if (length >= 12) {
    return { confident: 0.92, low: 0.75 };
  }
  if (length >= 9) {
    return { confident: 0.88, low: 0.72 };
  }
  if (length >= 6) {
    return { confident: 0.83, low: 0.68 };
  }
  return { confident: 0.78, low: 0.6 };
}

const TEAM_NAME_BY_ID = new Map(teamMap.map(({ id, name }) => [id, name]));

function getTeamNameById(id: string | null | undefined) {
  if (!id) return undefined;
  return TEAM_NAME_BY_ID.get(id);
}

function describeCandidate(candidate: MatchCandidate | MatchResult) {
  return `${candidate.name} (${(candidate.confidence * 100).toFixed(1)}%)`;
}

function describeSuggestions(suggestions: MatchCandidate[]) {
  if (!suggestions.length) {
    return "no other candidates";
  }
  return suggestions
    .map((candidate) => describeCandidate(candidate))
    .join(", ");
}

function logOnce(
  warned: Set<string>,
  key: string,
  debugMode: boolean,
  cb: () => void
) {
  if (warned.has(key) || !debugMode) {
    return;
  }
  warned.add(key);
  cb();
}

function getFlagValue(args: string[], flag: string) {
  const directIndex = args.findIndex((arg) => arg === flag);
  if (directIndex >= 0) {
    const next = args[directIndex + 1];
    if (next && !next.startsWith("--")) {
      return next;
    }
    return undefined;
  }
  const prefix = `${flag}=`;
  const withValue = args.find((arg) => arg.startsWith(prefix));
  if (withValue) {
    return withValue.slice(prefix.length);
  }
  return undefined;
}

interface QuinipoloHandlerOptions {
  leagueId: string;
  post: boolean;
  token?: string | undefined;
}

async function buildAndHandleQuinipoloPayload(
  selections: Record<string, RankedMatch[]>,
  options: QuinipoloHandlerOptions
) {
  const orderedMatches = leagues.flatMap((league) => {
    const picks = selections[league.id] ?? [];
    if (picks.length > 0) {
      console.info(
        ` - ${picks.length} match(es) selected for ${league.name} (${league.id})`
      );
    }
    return picks;
  });

  if (!orderedMatches.length) {
    console.warn(
      "Quinipolo payload requested but there are no selected matches to include."
    );
    return;
  }

  let payload: QuinipoloPayload;
  try {
    payload = buildQuinipoloPayload(orderedMatches, {
      leagueId: options.leagueId,
      getTeamNameById,
    });
  } catch (error) {
    console.error("Failed to build Quinipolo payload:", error);
    return;
  }

  console.info(
    `Built Quinipolo payload with ${payload.quinipolo.length} matches. creation_date=${payload.creation_date}, end_date=${payload.end_date}`
  );
  console.log("\nQuinipolo payload (preview):");
  console.log(JSON.stringify(payload, null, 2));

  if (options.post) {
    if (!options.token) {
      console.warn(
        "Skipping POST: provide --quinipolo-token <token> or set QUINIPOLO_TOKEN env var."
      );
      return;
    }
    await postQuinipoloPayload(payload, options.token);
  }
}

async function postQuinipoloPayload(payload: QuinipoloPayload, token: string) {
  console.info(`Posting Quinipolo payload to ${quinipoloApiUrl} ...`);
  try {
    const response = await fetch(quinipoloApiUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const responseText = await response.text();
    if (!response.ok) {
      console.error(
        `Quinipolo POST failed (status ${response.status}): ${responseText}`
      );
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      parsed = responseText;
    }
    console.info("Quinipolo POST succeeded:");
    console.log(parsed);
  } catch (error) {
    console.error("Failed to POST Quinipolo payload:", error);
  }
}

main().catch((err) => {
  console.error("Scraper failed", err);
  process.exitCode = 1;
});
