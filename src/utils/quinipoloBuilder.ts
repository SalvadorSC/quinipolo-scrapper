import { RankedMatch } from "./matchSelector";
import { QuinipoloPayload } from "../types";

export interface QuinipoloBuilderOptions {
  leagueId: string;
  creationDate?: string;
  endDate?: string;
  getTeamNameById?: (id: string | null | undefined) => string | undefined;
}

export function buildQuinipoloPayload(
  matches: RankedMatch[],
  options: QuinipoloBuilderOptions
): QuinipoloPayload {
  if (!matches.length) {
    throw new Error("Cannot build a Quinipolo payload without matches.");
  }

  const ordered = [...matches].sort(
    (a, b) =>
      new Date(a.match.startTime).getTime() -
      new Date(b.match.startTime).getTime()
  );

  const creationDate = options.creationDate ?? new Date().toISOString();
  const endDate =
    options.endDate ?? ordered[0]?.match.startTime ?? creationDate;

  const getTeamName = options.getTeamNameById;

  const quinipolo = ordered.map((entry, index) => {
    const homeTeamName =
      getTeamName && entry.match.homeTeamId
        ? getTeamName(entry.match.homeTeamId) ?? entry.match.homeTeam
        : entry.match.homeTeam;
    const awayTeamName =
      getTeamName && entry.match.awayTeamId
        ? getTeamName(entry.match.awayTeamId) ?? entry.match.awayTeam
        : entry.match.awayTeam;

    return {
      gameType: "waterpolo" as const,
      homeTeam: homeTeamName,
      awayTeam: awayTeamName,
      isGame15: false,
      date: entry.match.startTime,
    };
  });

  const game15Index =
    quinipolo.length > 0 ? Math.max(0, quinipolo.length - 1) : -1;
  if (game15Index >= 0) {
    quinipolo[game15Index]!.isGame15 = true;
  }

  return {
    league_id: options.leagueId,
    creation_date: creationDate,
    end_date: endDate,
    quinipolo,
  };
}
