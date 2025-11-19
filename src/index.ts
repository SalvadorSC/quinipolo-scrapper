import { format } from "date-fns";
import { fetchFlashscoreMatches } from "./clients/flashscore";
import { fetchChampionsLeagueEvents } from "./clients/championsLeague";
import { fetchRfenMatches, fetchRfenResults } from "./clients/rfen";
import { fetchFlashscoreHeadToHeadScores } from "./clients/flashscoreHeadToHead";
import { leagues } from "./config";
import { teamMap } from "./data/teamMap";
import { ChampionsLeagueEvent, Match } from "./types";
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

async function main() {
  const { start, end } = getWindowBounds();
  const args = process.argv.slice(2);
  const showDiscarded = args.includes("--with-discarded");
  const debugMode = args.includes("--debug");
  const easyMode = args.includes("--easy");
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
      console.log(
        "For extra matching details, run npm run scrape -- --debug"
      );
    }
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
    if (!match.homeTeamId) {
      const thresholds = getConfidenceThresholds(match.homeTeam);
      const homeId = findTeamId(
        match.homeTeam,
        `${match.leagueId}:home:${match.homeTeam}`,
        thresholds,
        warned,
        debugMode
      );
      if (homeId !== undefined) {
        match.homeTeamId = homeId;
      }
    }
    if (!match.awayTeamId) {
      const thresholds = getConfidenceThresholds(match.awayTeam);
      const awayId = findTeamId(
        match.awayTeam,
        `${match.leagueId}:away:${match.awayTeam}`,
        thresholds,
        warned,
        debugMode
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
  debugMode: boolean
): string | null | undefined {
  const diagnostics = getMatchDiagnostics(name);
  const result = diagnostics?.best;

  if (!result) {
    logOnce(warned, `${key}:missing`, debugMode, () => {
      console.warn(
        `No Supabase team candidates for "${name}". Consider adding an alias.`
      );
    });
    return undefined;
  }

  if (result.confidence >= thresholds.confident) {
    return result.id;
  }

  logOnce(warned, `${key}:low`, debugMode, () => {
    console.warn(
      `Low-confidence match for "${name}" -> ${describeCandidate(
        result
      )}. Suggestions: ${describeSuggestions(result.suggestions)}`
    );
  });

  if (result.confidence >= thresholds.low) {
    return result.id;
  }

  logOnce(warned, `${key}:reject`, debugMode, () => {
    console.warn(
      `No ID assigned for "${name}". Closest candidate: ${describeCandidate(
        result
      )}. Suggestions: ${describeSuggestions(result.suggestions)}`
    );
  });

  return null;
}

function getConfidenceThresholds(name: string) {
  const length = name.replace(/[^a-z0-9]/gi, "").length;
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

function describeCandidate(
  candidate: MatchCandidate | MatchResult
) {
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

main().catch((err) => {
  console.error("Scraper failed", err);
  process.exitCode = 1;
});
