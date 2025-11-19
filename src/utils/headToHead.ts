import { CompletedMatch } from '../clients/rfen';
import { LeagueId } from '../types';
import { normalizeTeamName } from './teamNames';

const DEFAULT_POINTS = 0;

type PairKey = string;

export interface HeadToHeadIndex {
  matchesByPair: Map<PairKey, CompletedMatch[]>;
}

export interface TableStats {
  pointsByLeague: Map<LeagueId, Map<string, number>>;
}

export function buildHeadToHeadIndex(matches: CompletedMatch[]): HeadToHeadIndex {
  const matchesByPair = new Map<PairKey, CompletedMatch[]>();

  matches.forEach((match) => {
    const key = makePairKey(match.leagueId, match.homeTeam, match.awayTeam);
    if (!key) return;
    if (!matchesByPair.has(key)) {
      matchesByPair.set(key, []);
    }
    matchesByPair.get(key)!.push(match);
  });

  return { matchesByPair };
}

export function buildTableStats(matches: CompletedMatch[]): TableStats {
  const pointsByLeague = new Map<LeagueId, Map<string, number>>();

  matches.forEach((match) => {
    const leagueStats =
      pointsByLeague.get(match.leagueId) ?? new Map<string, number>();
    if (!pointsByLeague.has(match.leagueId)) {
      pointsByLeague.set(match.leagueId, leagueStats);
    }

    const homeKey = normalizeTeamName(match.homeTeam);
    const awayKey = normalizeTeamName(match.awayTeam);

    const homeScore = match.homeScore;
    const awayScore = match.awayScore;

    if (Number.isNaN(homeScore) || Number.isNaN(awayScore)) {
      return;
    }

    if (homeScore > awayScore) {
      leagueStats.set(homeKey, (leagueStats.get(homeKey) ?? DEFAULT_POINTS) + 3);
      leagueStats.set(awayKey, leagueStats.get(awayKey) ?? DEFAULT_POINTS);
    } else if (homeScore < awayScore) {
      leagueStats.set(homeKey, leagueStats.get(homeKey) ?? DEFAULT_POINTS);
      leagueStats.set(awayKey, (leagueStats.get(awayKey) ?? DEFAULT_POINTS) + 3);
    } else {
      leagueStats.set(homeKey, (leagueStats.get(homeKey) ?? DEFAULT_POINTS) + 1);
      leagueStats.set(awayKey, (leagueStats.get(awayKey) ?? DEFAULT_POINTS) + 1);
    }
  });

  return { pointsByLeague };
}

export function getHeadToHeadScore(
  index: HeadToHeadIndex,
  leagueId: LeagueId,
  homeTeam: string,
  awayTeam: string,
): number | undefined {
  const key = makePairKey(leagueId, homeTeam, awayTeam);
  if (!key) return undefined;
  const matches = index.matchesByPair.get(key);
  if (!matches || matches.length === 0) return undefined;

  const diffs = matches
    .map((match) => Math.abs(match.homeScore - match.awayScore))
    .filter((diff) => Number.isFinite(diff));

  if (diffs.length === 0) return undefined;
  const average = diffs.reduce((sum, value) => sum + value, 0) / diffs.length;
  return average;
}

export function getTableGap(
  stats: TableStats,
  leagueId: LeagueId,
  homeTeam: string,
  awayTeam: string,
): number | undefined {
  const leagueStats = stats.pointsByLeague.get(leagueId);
  if (!leagueStats) return undefined;
  const homeKey = normalizeTeamName(homeTeam);
  const awayKey = normalizeTeamName(awayTeam);
  const homePoints = leagueStats.get(homeKey);
  const awayPoints = leagueStats.get(awayKey);
  if (homePoints === undefined || awayPoints === undefined) return undefined;
  return Math.abs(homePoints - awayPoints);
}

function makePairKey(
  leagueId: LeagueId,
  homeTeam: string,
  awayTeam: string,
): PairKey | null {
  if (!homeTeam || !awayTeam) return null;
  const normalizedHome = normalizeTeamName(homeTeam);
  const normalizedAway = normalizeTeamName(awayTeam);
  if (!normalizedHome || !normalizedAway) return null;
  const [first, second] = [normalizedHome, normalizedAway].sort();
  return `${leagueId}:${first}|${second}`;
}

