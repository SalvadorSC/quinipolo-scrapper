import { championsLeagueFlashscoreUrls } from '../config';
import { ChampionsLeagueEvent } from '../types';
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

