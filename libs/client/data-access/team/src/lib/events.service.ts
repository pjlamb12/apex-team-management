import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpResponse } from '@angular/common/http';
import { Observable, from, tap, map, catchError } from 'rxjs';
import { RuntimeConfigLoaderService } from 'runtime-config-loader';
import { Season, League, Opponent, MatchRecapOptions, MatchRecapResponse, LineupEntry } from '@apex-team/shared/util/models';
import { OfflineStorageService, NetworkStatusService } from '@apex-team/client/data-access/offline';

export interface LocationEntity {
  id: string;
  name: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  lat?: number;
  lon?: number;
}

export interface EventEntity {
  id: string;
  virtualId?: string;
  type: 'game' | 'practice' | 'tryout';
  seasonId: string;
  leagueId?: string | null;
  league?: League | null;
  opponent?: string;
  opponentId?: string | null;
  opponentRef?: Opponent | null;
  scheduledAt: string;
  location: string | null;
  locationId?: string | null;
  locationRef?: LocationEntity | null;
  uniformColor: string | null;
  isHomeGame: boolean;
  status: 'scheduled' | 'in_progress' | 'completed' | 'abandoned_weather';
  durationMinutes?: number;
  notes?: string;
  goalsFor?: number | null;
  goalsAgainst?: number | null;
  goalEventCount?: number;
  periodCount?: number | null;
  periodLengthMinutes?: number | null;
  playersOnField?: number | null;
  foulLimit?: number | null;
  bonusThreshold?: number | null;
  bestOfSets?: number | null;
  setScoreGoal?: number | null;
  winByTwo?: boolean | null;
  pointCap?: number | null;
  decidingSetScoreGoal?: number | null;
  decidingSetPointCap?: number | null;
  currentPeriod?: number;
  clockStartTime?: string | null;
  clockAccumulatedMs?: number;
  recurrenceRule?: string | null;
  parentEventId?: string | null;
  ignorePlayingTime?: boolean;
  weatherData?: {
    temp_f: number;
    condition: string;
    icon: string;
    chance_of_rain: number;
  } | null;
  season?: (Season & {
    team?: {
      id: string;
      name: string;
    };
  }) | null;
}

export interface CreateEventDto {
  type?: 'game' | 'practice' | 'tryout';
  leagueId?: string;
  opponent?: string;
  opponentId?: string;
  scheduledAt?: string;
  location?: string;
  locationId?: string;
  uniformColor?: string;
  isHomeGame?: boolean;
  durationMinutes?: number;
  notes?: string;
  goalsFor?: number | null;
  goalsAgainst?: number | null;
  periodCount?: number;
  periodLengthMinutes?: number;
  playersOnField?: number;
  bestOfSets?: number | null;
  setScoreGoal?: number | null;
  winByTwo?: boolean | null;
  pointCap?: number | null;
  decidingSetScoreGoal?: number | null;
  decidingSetPointCap?: number | null;
  recurrenceRule?: string;
}

export interface CreateBulkEventsDto {
  events: CreateEventDto[];
  leagueId?: string;
  seasonId?: string;
}

export interface UpdateEventDto {
  type?: 'game' | 'practice' | 'tryout';
  leagueId?: string;
  opponent?: string;
  opponentId?: string;
  scheduledAt?: string;
  location?: string;
  locationId?: string;
  uniformColor?: string;
  isHomeGame?: boolean;
  durationMinutes?: number;
  notes?: string;
  goalsFor?: number | null;
  goalsAgainst?: number | null;
  periodCount?: number;
  periodLengthMinutes?: number;
  playersOnField?: number;
  bestOfSets?: number | null;
  setScoreGoal?: number | null;
  winByTwo?: boolean | null;
  pointCap?: number | null;
  decidingSetScoreGoal?: number | null;
  decidingSetPointCap?: number | null;
  currentPeriod?: number;
  status?: 'scheduled' | 'in_progress' | 'completed' | 'abandoned_weather';
  clockStartTime?: string | null;
  clockAccumulatedMs?: number;
  recurrenceRule?: string;
  ignorePlayingTime?: boolean;
}

export type { LineupEntry };

export interface SaveLineupEntryDto {
  playerId: string;
  positionName?: string;
  slotIndex?: number;
  status: 'starting' | 'bench';
}

export interface SaveLineupDto {
  entries: SaveLineupEntryDto[];
}

export interface PlayingTimeSuggestedCorrection {
  gameEventId: string;
  field: 'outPlayerId';
  currentPlayerId: string;
  correctedPlayerId: string;
  reason: string;
}

export interface PlayingTimeValidationReport {
  eventId: string;
  isValid: boolean;
  violations: unknown[];
  suggestedCorrections: PlayingTimeSuggestedCorrection[];
}

export interface EventNote {
  id: string;
  eventId: string;
  userId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  user?: {
    id: string;
    displayName: string;
    email: string;
  };
}


@Injectable({
  providedIn: 'root',
})
export class EventsService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RuntimeConfigLoaderService);
  private readonly offlineStorage = inject(OfflineStorageService);
  private readonly network = inject(NetworkStatusService);

  private get apiUrl(): string {
    return (this.config.getConfigObjectKey('apiBaseUrl') as string) || 'http://localhost:3000/api';
  }

  getEvents(teamId: string, scope: 'upcoming' | 'past' = 'upcoming', seasonId?: string): Observable<EventEntity[]> {
    if (!this.network.isOnline()) {
      return from(this.offlineStorage.getAll<EventEntity>(this.offlineStorage.STORES.EVENTS)).pipe(
        map((events) =>
          events.filter((e) => {
            if ((e as any).teamId && (e as any).teamId !== teamId) return false;
            if (seasonId && e.seasonId && e.seasonId !== seasonId) return false;
            return true;
          })
        )
      );
    }

    const params: any = { scope };
    if (seasonId) {
      params.seasonId = seasonId;
    }
    return this.http.get<EventEntity[]>(`${this.apiUrl}/teams/${teamId}/events`, {
      params
    }).pipe(
      tap((events) => {
        if (events && events.length > 0) {
          const eventsWithTeam = events.map((e) => ({ ...e, teamId: (e as any).teamId || teamId }));
          this.offlineStorage.saveAll(this.offlineStorage.STORES.EVENTS, eventsWithTeam);
        }
      }),
      catchError(() => {
        return from(this.offlineStorage.getAll<EventEntity>(this.offlineStorage.STORES.EVENTS)).pipe(
          map((events) =>
            events.filter((e) => {
              if ((e as any).teamId && (e as any).teamId !== teamId) return false;
              if (seasonId && e.seasonId && e.seasonId !== seasonId) return false;
              return true;
            })
          )
        );
      })
    );
  }

  getActiveSeason(teamId: string): Observable<Season> {
    return this.http.get<Season>(`${this.apiUrl}/teams/${teamId}/seasons/active`);
  }

  createEvent(teamId: string, data: CreateEventDto): Observable<EventEntity> {
    return this.http.post<EventEntity>(`${this.apiUrl}/teams/${teamId}/events`, data).pipe(
      tap((created) => {
        this.offlineStorage.save(this.offlineStorage.STORES.EVENTS, created);
      })
    );
  }

  bulkCreateEvents(teamId: string, data: CreateBulkEventsDto): Observable<EventEntity[]> {
    return this.http.post<EventEntity[]>(`${this.apiUrl}/teams/${teamId}/events/bulk`, data).pipe(
      tap((created) => {
        this.offlineStorage.saveAll(this.offlineStorage.STORES.EVENTS, created);
      })
    );
  }

  getEvent(teamId: string, eventId: string): Observable<EventEntity> {
    if (!this.network.isOnline()) {
      return from(this.offlineStorage.getById<EventEntity>(this.offlineStorage.STORES.EVENTS, eventId)).pipe(
        map((event) => {
          if (!event) throw new Error('Event not found offline');
          return event;
        })
      );
    }

    return this.http.get<EventEntity>(`${this.apiUrl}/teams/${teamId}/events/${eventId}`).pipe(
      tap((event) => {
        this.offlineStorage.save(this.offlineStorage.STORES.EVENTS, event);
      }),
      catchError(() => {
        return from(this.offlineStorage.getById<EventEntity>(this.offlineStorage.STORES.EVENTS, eventId)).pipe(
          map((event) => {
            if (!event) throw new Error('Event not found offline');
            return event;
          })
        );
      })
    );
  }

  updateEvent(teamId: string, eventId: string, data: UpdateEventDto): Observable<EventEntity> {
    return this.http.patch<EventEntity>(`${this.apiUrl}/teams/${teamId}/events/${eventId}`, data).pipe(
      tap((updated) => {
        this.offlineStorage.save(this.offlineStorage.STORES.EVENTS, updated);
      })
    );
  }

  deleteEvent(teamId: string, eventId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/teams/${teamId}/events/${eventId}`).pipe(
      tap(() => {
        this.offlineStorage.remove(this.offlineStorage.STORES.EVENTS, eventId);
      })
    );
  }

  getGameEvents(teamId: string, eventId: string): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/game-events`);
  }

  logGameEvent(teamId: string, eventId: string, data: { eventType: string; minuteOccurred?: number; payload?: any }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/game-events`, data);
  }

  deleteGameEvent(teamId: string, eventId: string, gameEventId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/game-events/${gameEventId}`);
  }

  updateGameEvent(teamId: string, eventId: string, gameEventId: string, data: { eventType?: string; minuteOccurred?: number; payload?: any }): Observable<any> {
    return this.http.patch<any>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/game-events/${gameEventId}`, data);
  }

  getLineup(teamId: string, eventId: string): Observable<LineupEntry[]> {
    if (!this.network.isOnline()) {
      return from(
        this.offlineStorage.getById<{ id: string; lineup: LineupEntry[] }>(
          this.offlineStorage.STORES.KEY_VALUE,
          `lineup_${eventId}`
        )
      ).pipe(map((item) => item?.lineup || []));
    }

    return this.http.get<LineupEntry[]>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/lineup`).pipe(
      tap((lineup) => {
        if (lineup) {
          void this.offlineStorage.save(this.offlineStorage.STORES.KEY_VALUE, {
            id: `lineup_${eventId}`,
            lineup,
          });
        }
      }),
      catchError(() =>
        from(
          this.offlineStorage.getById<{ id: string; lineup: LineupEntry[] }>(
            this.offlineStorage.STORES.KEY_VALUE,
            `lineup_${eventId}`
          )
        ).pipe(map((item) => item?.lineup || []))
      )
    );
  }

  saveLineup(teamId: string, eventId: string, data: SaveLineupDto): Observable<LineupEntry[]> {
    return this.http.post<LineupEntry[]>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/lineup`, data).pipe(
      tap((savedLineup) => {
        if (savedLineup) {
          void this.offlineStorage.save(this.offlineStorage.STORES.KEY_VALUE, {
            id: `lineup_${eventId}`,
            lineup: savedLineup,
          });
        }
      })
    );
  }

  getPlayingTime(teamId: string, eventId: string): Observable<Record<string, any>> {
    return this.http.get<Record<string, any>>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/analytics/playing-time`);
  }

  validatePlayingTime(teamId: string, eventId: string): Observable<PlayingTimeValidationReport> {
    return this.http.get<PlayingTimeValidationReport>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/playing-time/validate`);
  }

  applyPlayingTimeCorrections(
    teamId: string,
    eventId: string,
    corrections: PlayingTimeSuggestedCorrection[],
  ): Observable<{ appliedCorrections: any[]; report: PlayingTimeValidationReport }> {
    return this.http.post<{ appliedCorrections: any[]; report: PlayingTimeValidationReport }>(
      `${this.apiUrl}/teams/${teamId}/events/${eventId}/playing-time/apply-corrections`,
      {
        corrections: corrections.map(({ gameEventId, field, currentPlayerId, correctedPlayerId }) => ({
          gameEventId,
          field,
          currentPlayerId,
          correctedPlayerId,
        })),
      },
    );
  }

  refreshWeather(teamId: string, eventId: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/weather/refresh`, {});
  }

  getEventNotes(teamId: string, eventId: string): Observable<EventNote[]> {
    return this.http.get<EventNote[]>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/notes`);
  }

  createEventNote(teamId: string, eventId: string, content: string): Observable<EventNote> {
    return this.http.post<EventNote>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/notes`, { content });
  }

  updateEventNote(teamId: string, eventId: string, noteId: string, content: string): Observable<EventNote> {
    return this.http.patch<EventNote>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/notes/${noteId}`, { content });
  }

  deleteEventNote(teamId: string, eventId: string, noteId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/teams/${teamId}/events/${eventId}/notes/${noteId}`);
  }

  generateMatchRecap(
    teamId: string,
    eventId: string,
    options?: MatchRecapOptions,
  ): Observable<MatchRecapResponse> {
    return this.http.post<MatchRecapResponse>(
      `${this.apiUrl}/teams/${teamId}/events/${eventId}/recap/generate`,
      options || {},
    );
  }

  getMatchRecapPrompt(
    teamId: string,
    eventId: string,
    options?: MatchRecapOptions,
  ): Observable<{ prompt: string; systemInstruction: string; context: any }> {
    const params: Record<string, string> = {};
    if (options?.tone) params['tone'] = options.tone;
    if (options?.format) params['format'] = options.format;
    return this.http.get<{ prompt: string; systemInstruction: string; context: any }>(
      `${this.apiUrl}/teams/${teamId}/events/${eventId}/recap/prompt`,
      { params },
    );
  }

  exportMatchForVideo(teamId: string, eventId: string): Observable<HttpResponse<Blob>> {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const params: Record<string, string> = tz ? { tz } : {};
    return this.http.get(`${this.apiUrl}/teams/${teamId}/events/${eventId}/video-export`, {
      params,
      responseType: 'blob',
      observe: 'response',
    });
  }
}
