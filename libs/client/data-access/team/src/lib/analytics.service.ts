import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, catchError } from 'rxjs';
import { RuntimeConfigLoaderService } from 'runtime-config-loader';

export interface PlayerPerformanceMetrics {
  playerId: string;
  firstName: string;
  lastName: string;
  jerseyNumber?: number | null;
  preferredPosition: string | null;
  isGuest?: boolean;
  isActive?: boolean;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  gamesPlayed: number;
  blockedShots: number;
  blockedPenaltyKicks: number;
  kills?: number;
  aces?: number;
  blocks?: number;
  blockAssists?: number;
  digs?: number;
  serviceErrors?: number;
  hittingErrors?: number;
  hits?: number;
  serveAttempts?: number;
  blockTouches?: number;
  setAttempts?: number;
  setAssists?: number;
  setErrors?: number;
  passCount?: number;
  passScoreSum?: number;
  points?: number;
  reboundsOffensive?: number;
  reboundsDefensive?: number;
  reboundsTotal?: number;
  steals?: number;
  turnovers?: number;
  personalFouls?: number;
  fgMade?: number;
  fgAttempted?: number;
  fg3Made?: number;
  fg3Attempted?: number;
  ftMade?: number;
  ftAttempted?: number;
}

export interface PlayerPlaytime {
  playerId: string;
  totalSeconds: number;
  positionSeconds: Record<string, number>;
}

export interface ParticipationStats {
  playerId: string;
  firstName: string;
  lastName: string;
  jerseyNumber?: number;
  totalEvents: number;
  present: number;
  percentage: number;
  isGuest?: boolean;
  isActive?: boolean;
}

export interface PlayerHistoryEntry {
  eventId: string;
  eventName: string;
  eventType: 'game' | 'practice' | 'tryout';
  scheduledAt: Date;
  status: 'present' | 'absent' | 'tardy' | 'injured' | 'unknown';
  goals: number;
  assists: number;
  blockedShots: number;
  blockedPenaltyKicks: number;
  playingTimeSeconds: number;
  kills?: number;
  aces?: number;
  blocks?: number;
  blockAssists?: number;
  digs?: number;
  serviceErrors?: number;
  hittingErrors?: number;
  points?: number;
  reboundsOffensive?: number;
  reboundsDefensive?: number;
  reboundsTotal?: number;
  steals?: number;
  turnovers?: number;
  personalFouls?: number;
  fgMade?: number;
  fgAttempted?: number;
  fg3Made?: number;
  fg3Attempted?: number;
  ftMade?: number;
  ftAttempted?: number;
}

export interface PlayerProfileAnalytics {
  player: {
    id: string;
    firstName: string;
    lastName: string;
    jerseyNumber: number | null;
    preferredPosition: string | null;
    isActive?: boolean;
  };
  totalGamesPlayed: number;
  totalGoals: number;
  totalAssists: number;
  totalBlockedShots: number;
  totalBlockedPenaltyKicks: number;
  totalMinutes: number;
  positionDistribution: Record<string, number>;
  history: PlayerHistoryEntry[];
  totalKills?: number;
  totalAces?: number;
  totalBlocks?: number;
  totalBlockAssists?: number;
  totalDigs?: number;
  totalServiceErrors?: number;
  totalHittingErrors?: number;
  totalPoints?: number;
  totalReboundsOffensive?: number;
  totalReboundsDefensive?: number;
  totalReboundsTotal?: number;
  totalSteals?: number;
  totalTurnovers?: number;
  totalPersonalFouls?: number;
  totalFgMade?: number;
  totalFgAttempted?: number;
  totalFg3Made?: number;
  totalFg3Attempted?: number;
  totalFtMade?: number;
  totalFtAttempted?: number;
  ppg?: number;
  rpg?: number;
  apg?: number;
  spg?: number;
  bpg?: number;
  fgPct?: number;
  fg3Pct?: number;
  ftPct?: number;
}

@Injectable({
  providedIn: 'root',
})
export class AnalyticsService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RuntimeConfigLoaderService);

  private get apiUrl(): string {
    return (this.config.getConfigObjectKey('apiBaseUrl') as string) || 'http://localhost:3000/api';
  }

  getPerformanceMetrics(teamId: string, seasonId?: string, leagueId?: string, eventType?: 'game' | 'practice' | 'all'): Observable<PlayerPerformanceMetrics[]> {
    const params: any = {};
    if (seasonId) params.seasonId = seasonId;
    if (leagueId) params.leagueId = leagueId;
    if (eventType) params.eventType = eventType;
    return this.http.get<PlayerPerformanceMetrics[]>(`${this.apiUrl}/teams/${teamId}/analytics/performance`, { params }).pipe(
      catchError(() => of([]))
    );
  }

  getTeamPlayingTime(teamId: string, seasonId?: string, leagueId?: string): Observable<Record<string, PlayerPlaytime>> {
    const params: any = {};
    if (seasonId) params.seasonId = seasonId;
    if (leagueId) params.leagueId = leagueId;
    return this.http.get<Record<string, PlayerPlaytime>>(`${this.apiUrl}/teams/${teamId}/analytics/playing-time`, { params }).pipe(
      catchError(() => of({}))
    );
  }

  getParticipationStats(teamId: string, seasonId?: string, leagueId?: string, eventType?: 'game' | 'practice' | 'all'): Observable<ParticipationStats[]> {
    const params: any = {};
    if (seasonId) params.seasonId = seasonId;
    if (leagueId) params.leagueId = leagueId;
    if (eventType) params.eventType = eventType;
    return this.http.get<ParticipationStats[]>(`${this.apiUrl}/teams/${teamId}/participation`, { params }).pipe(
      catchError(() => of([]))
    );
  }

  getPlayerProfile(teamId: string, playerId: string, seasonId?: string): Observable<PlayerProfileAnalytics> {
    const params: any = {};
    if (seasonId) params.seasonId = seasonId;
    return this.http.get<PlayerProfileAnalytics>(`${this.apiUrl}/teams/${teamId}/players/${playerId}/analytics`, { params });
  }

  exportData(teamId: string, options: any): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/teams/${teamId}/analytics/export/${options.format}`, {
      params: options,
      responseType: 'blob'
    });
  }

  getLlmPrompt(teamId: string, options: LlmExportOptions): Observable<LlmPromptResponse> {
    const params: any = { format: 'json' };
    if (options.template) params.template = options.template;
    if (options.seasonId) params.seasonId = options.seasonId;
    if (options.leagueId) params.leagueId = options.leagueId;
    if (options.playerId) params.playerId = options.playerId;
    if (options.limitGames !== undefined && options.limitGames !== null && !isNaN(Number(options.limitGames)) && Number(options.limitGames) > 0) {
      params.limitGames = options.limitGames.toString();
    }
    if (options.opponent) params.opponent = options.opponent;
    if (options.customInstructions) params.customInstructions = options.customInstructions;

    return this.http.get<LlmPromptResponse>(`${this.apiUrl}/teams/${teamId}/analytics/export/llm`, { params });
  }

  downloadLlmMarkdown(teamId: string, options: LlmExportOptions): Observable<Blob> {
    const params: any = { format: 'markdown' };
    if (options.template) params.template = options.template;
    if (options.seasonId) params.seasonId = options.seasonId;
    if (options.leagueId) params.leagueId = options.leagueId;
    if (options.playerId) params.playerId = options.playerId;
    if (options.limitGames !== undefined && options.limitGames !== null && !isNaN(Number(options.limitGames)) && Number(options.limitGames) > 0) {
      params.limitGames = options.limitGames.toString();
    }
    if (options.opponent) params.opponent = options.opponent;
    if (options.customInstructions) params.customInstructions = options.customInstructions;

    return this.http.get(`${this.apiUrl}/teams/${teamId}/analytics/export/llm`, {
      params,
      responseType: 'blob',
    });
  }
}

export type LlmPromptTemplate =
  | 'practice-plan'
  | 'game-strategy'
  | 'season-debrief'
  | 'player-eval'
  | 'drill-recommender'
  | 'opponent-scouting'
  | 'custom';

export interface LlmExportOptions {
  template?: LlmPromptTemplate;
  format?: 'json' | 'markdown';
  seasonId?: string;
  leagueId?: string;
  playerId?: string;
  limitGames?: number;
  opponent?: string;
  customInstructions?: string;
}

export interface LlmPromptResponse {
  prompt: string;
  title: string;
  template: LlmPromptTemplate;
  metadata: {
    teamName: string;
    sport: string;
    seasonName?: string;
    leagueName?: string;
    gameCount: number;
    practiceCount: number;
    playerCount: number;
    generatedAt: string;
  };
}

