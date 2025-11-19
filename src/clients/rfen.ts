import { Cheerio, load } from 'cheerio';
import type { AnyNode } from 'domhandler';
import { leagues, rfenBaseResultsUrl } from '../config';
import { LeagueId, Match } from '../types';
import { fetchHtml } from '../utils/http';
import { toIsoFromText, toIsoFromDateTime } from '../utils/date';

const leagueMap: Record<string, LeagueId> = leagues.reduce((acc, league) => {
  acc[league.id] = league.id;
  return acc;
}, {} as Record<string, LeagueId>);

export async function fetchRfenMatches(): Promise<Match[]> {
  // RFEN markup changed recently; until we re-implement their fixture parsing this function
  // simply returns an empty array. Flashscore remains the primary source.
  return [];
}

export interface CompletedMatch {
  leagueId: LeagueId;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  startTime: string;
  sourceUrl: string;
}

export async function fetchRfenResults(): Promise<CompletedMatch[]> {
  const results: CompletedMatch[] = [];

  for (const league of leagues) {
    if (!league.rfenCompetitionId) continue;

    const url = `${rfenBaseResultsUrl}/${league.rfenCompetitionId}/resultados/`;
    try {
      const html = await fetchHtml(url);
      const $ = load(html);
      $('.RFEN_MatchRowContainer').each((_, container) => {
        const status = $(container).find('.RFEN_MatchRowStatusContainer').text().trim();
        if (status.toLowerCase() !== 'finalizado') {
          return;
        }

        const timeText = $(container).find('.RFEN_MatchRowTimeContainer_hour span').text().trim();
        const isoTime = toIsoFromDateTime(timeText);
        if (!isoTime) return;

        const teamContainers = $(container).find('.RFEN_MatchRowTeamContainer');
        if (teamContainers.length < 2) return;

        const home = extractTeam(teamContainers.eq(0));
        const away = extractTeam(teamContainers.eq(1));
        if (!home || !away) return;

        results.push({
          leagueId: league.id,
          homeTeam: home.name,
          awayTeam: away.name,
          homeScore: home.score,
          awayScore: away.score,
          startTime: isoTime,
          sourceUrl: url,
        });
      });
    } catch (error) {
      console.error(`Failed to fetch RFEN results for ${league.name}: ${(error as Error).message}`);
    }
  }

  return results;
}

function extractTeam(teamContainer: Cheerio<AnyNode>): { name: string; score: number } | null {
  const name = teamContainer.find('.RFEN_Rp_TeamFullName').text().trim();
  const scoreText = teamContainer.find('.RFEN_MatchRowResultFinal').first().text().trim();
  const score = Number(scoreText);
  if (!name || Number.isNaN(score)) {
    return null;
  }
  return { name, score };
}

