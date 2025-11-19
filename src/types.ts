export type LeagueId = "DHM" | "DHF" | "PDM" | "PDF" | "SDM" | "CL";

export interface Match {
  leagueId: LeagueId;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string; // ISO string in Europe/Madrid tz
  sourceUrl: string;
  location?: string;
  flashscoreId?: string;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
}

export interface ChampionsLeagueEvent {
  title: string;
  stage: string;
  startTime: string;
  location?: string;
  sourceUrl: string;
}

export interface QuinipoloMatchPayload {
  gameType: "waterpolo";
  homeTeam: string;
  awayTeam: string;
  isGame15: boolean;
  date: string;
}

export interface QuinipoloPayload {
  league_id: string;
  creation_date: string;
  end_date: string;
  quinipolo: QuinipoloMatchPayload[];
}
