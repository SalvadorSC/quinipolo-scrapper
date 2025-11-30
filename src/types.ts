export type LeagueId = "DHM" | "DHF" | "PDM" | "PDF" | "SDM" | "CL" | "CLF";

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
  homeScore?: number; // Final score (after penalties if applicable)
  awayScore?: number; // Final score (after penalties if applicable)
  homeRegulationScore?: number; // Regulation/extra time score (before penalties)
  awayRegulationScore?: number; // Regulation/extra time score (before penalties)
  status?: string; // e.g., "FT" for finished, "AET" for after extra time, "PEN" for penalties
  wentToPenalties?: boolean; // true if match went to penalty shootout (detected via "Tras pen." HTML indicator or penalty columns)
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
