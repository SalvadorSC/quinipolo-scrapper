import { championsLeagueFlashscoreUrls } from '../config';
import { ChampionsLeagueEvent, Match } from '../types';
import { fetchHtml } from '../utils/http';
import { extractFlashscoreEvents } from '../utils/flashscoreData';

export async function fetchChampionsLeagueEvents(): Promise<ChampionsLeagueEvent[]> {
  const events: ChampionsLeagueEvent[] = [];

  for (const url of championsLeagueFlashscoreUrls) {
    try {
      const html = await fetchHtml(url);
      const parsed = extractFlashscoreEvents(html);
      parsed.forEach((event) => {
        events.push({
          title: `${event.home} vs ${event.away}`,
          stage: event.stage ?? 'Champions League',
          startTime: new Date(event.timestamp).toISOString(),
          sourceUrl: url,
        });
      });
    } catch (error) {
      console.error(
        `Failed to parse Champions League feed ${url}: ${(error as Error).message}`,
      );
    }
  }

  return events;
}

/**
 * Fetches completed Champions League matches with results from Flashscore results pages
 * Uses the /resultados/ URL suffix to get the "Últimos Resultados" section
 */
export async function fetchChampionsLeagueResults(): Promise<Match[]> {
  const matches: Match[] = [];

  for (const url of championsLeagueFlashscoreUrls) {
    // Determine if this is Women's Champions League
    const isWomen = url.includes('women');
    const leagueId: 'CL' | 'CLF' = isWomen ? 'CLF' : 'CL';
    const leagueName = isWomen ? 'Champions League (Women)' : 'Champions League (Men)';

    // Construct results URL by appending /resultados/ to the base URL
    const resultsUrl = url.endsWith('/')
      ? `${url}resultados/`
      : `${url}/resultados/`;

    try {
      const html = await fetchHtml(resultsUrl);
      const events = extractFlashscoreEvents(html);

      events.forEach((event) => {
        // Only include matches that have scores and are completed
        // Status "FT" = Finished, "AET" = After Extra Time, "PEN" = Penalties
        // Also include if scores exist even if status is missing (some pages don't include status)
        // Check if match is in the past (completed)
        const matchDate = new Date(event.timestamp);
        const isPastMatch = matchDate < new Date();

        const isCompleted =
          event.status === 'FT' ||
          event.status === 'AET' ||
          event.status === 'PEN' ||
          (event.homeScore !== undefined && event.awayScore !== undefined);

        // Include if it has scores and is either marked as finished or is a past match
        if (
          isCompleted &&
          event.homeScore !== undefined &&
          event.awayScore !== undefined
        ) {
          // Only include if it's a past match (completed) or explicitly marked as finished
          if (
            isPastMatch ||
            event.status === 'FT' ||
            event.status === 'AET' ||
            event.status === 'PEN'
          ) {
            const match: Match = {
              leagueId,
              leagueName,
              homeTeam: event.home,
              awayTeam: event.away,
              startTime: new Date(event.timestamp).toISOString(),
              sourceUrl: resultsUrl,
              flashscoreId: event.id,
              homeScore: event.homeScore,
              awayScore: event.awayScore,
            };
            if (event.status) {
              match.status = event.status;
            }
            if (event.wentToPenalties) {
              match.wentToPenalties = event.wentToPenalties;
            }
            if (event.homeRegulationScore !== undefined) {
              match.homeRegulationScore = event.homeRegulationScore;
            }
            if (event.awayRegulationScore !== undefined) {
              match.awayRegulationScore = event.awayRegulationScore;
            }
            matches.push(match);
          }
        }
      });
    } catch (error) {
      console.error(
        `Failed to parse Champions League results for ${leagueName}: ${
          (error as Error).message
        }`,
      );
    }
  }  return matches;
}