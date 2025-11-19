import { LeagueId } from "./types";

export interface LeagueConfig {
  id: LeagueId;
  name: string;
  quota: number;
  primarySource: "flashscore" | "rfen";
  flashscoreUrl?: string;
  rfenCompetitionId?: number;
}

export const leagues: LeagueConfig[] = [
  {
    id: "DHM",
    name: "División de Honor Masculina",
    quota: 4,
    primarySource: "flashscore",
    flashscoreUrl:
      "https://www.flashscore.es/waterpolo/espana/division-de-honor/",
    rfenCompetitionId: 1510,
  },
  {
    id: "DHF",
    name: "División de Honor Femenina",
    quota: 4,
    primarySource: "flashscore",
    flashscoreUrl:
      "https://www.flashscore.es/waterpolo/espana/division-de-honor-femenina/",
    rfenCompetitionId: 1511,
  },
  {
    id: "PDM",
    name: "Primera División Masculina",
    quota: 3,
    primarySource: "flashscore",
    flashscoreUrl:
      "https://www.flashscore.es/waterpolo/espana/primera-division/",
    rfenCompetitionId: 1512,
  },
  {
    id: "PDF",
    name: "Primera División Femenina",
    quota: 3,
    primarySource: "flashscore",
    flashscoreUrl:
      "https://www.flashscore.es/waterpolo/espana/primera-division-femenina/",
    rfenCompetitionId: 1513,
  },
  {
    id: "SDM",
    name: "Segunda División Masculina",
    quota: 1,
    primarySource: "flashscore",
    flashscoreUrl:
      "https://www.flashscore.es/waterpolo/espana/segunda-division/",
    rfenCompetitionId: 1514,
  },
];

export const championsLeagueUrl =
  "https://championsleague.europeanaquatics.org/calendar/";
export const championsLeagueFlashscoreUrls = [
  "https://www.flashscore.es/waterpolo/europa/champions-league/",
  "https://www.flashscore.es/waterpolo/europa/champions-league-women/",
];
export const rfenBaseResultsUrl =
  "https://rfen.es/especialidades/waterpolo/competicion";
export const quinipoloApiUrl = "https://quinipolo.onrender.com/api/quinipolos";
