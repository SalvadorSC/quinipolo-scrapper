import { format } from "date-fns";
import { fetchFlashscoreMatches } from "./clients/flashscore";
import { fetchChampionsLeagueEvents } from "./clients/championsLeague";
import { fetchRfenMatches, fetchRfenResults } from "./clients/rfen";
import { fetchFlashscoreHeadToHeadScores } from "./clients/flashscoreHeadToHead";
import { leagues } from "./config";
import { ChampionsLeagueEvent, Match } from "./types";
import {
  filterMatchesWithinWindow,
  pickMatchesWithWeekendBias,
  RankedMatch,
} from "./utils/matchSelector";
import { getWindowBounds, isWithinWindow } from "./utils/date";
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
  const showDiscarded = process.argv.includes("--with-discarded");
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
    if (ranking.selected.length < league.quota) {
      console.warn(
        ` -> Selected ${ranking.selected.length}/${league.quota} matches for ${league.name}. Possible data shortage or selector issue.`
      );
    }
    selectedByLeague[league.id] = ranking.selected;
    discardedByLeague[league.id] = ranking.discarded;
  }

  printTable(selectedByLeague, "Selected matches");
  printChampionsLeague(championsLeague, start, end);
  if (showDiscarded) {
    printTable(discardedByLeague, "Discarded matches");
  } else {
    console.log(
      "If you want to see the discarded matches, run npm run scrape -- --with-discarded"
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

function printTable(selected: Record<string, RankedMatch[]>, title: string) {
  const rows = Object.values(selected)
    .flat()
    .map(({ match, closeness }) => ({
      Liga: match.leagueId,
      "Día/Hora": format(new Date(match.startTime), "dd/LL HH:mm"),
      Local: match.homeTeam,
      Visitante: match.awayTeam,
      "Closeness Score": formatCloseness(closeness),
    }));
  if (rows.length === 0) {
    console.warn(`No entries available for ${title}.`);
    return;
  }
  console.log(`\n${title}`);
  console.table(rows);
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

main().catch((err) => {
  console.error("Scraper failed", err);
  process.exitCode = 1;
});
