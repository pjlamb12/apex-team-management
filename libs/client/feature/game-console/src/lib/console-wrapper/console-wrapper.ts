import { Component, inject, signal, computed, OnInit, OnDestroy, effect, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, switchMap, filter, tap, firstValueFrom, forkJoin, EMPTY, shareReplay } from 'rxjs';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonIcon,
  IonContent,
  IonPopover,
  IonBackButton,
  IonItem,
  IonLabel,
  IonToggle,
  IonRange,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  AlertController,
  ModalController,
  ToastController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  playOutline,
  pauseOutline,
  arrowForwardOutline,
  flagOutline,
  settingsOutline,
  alertCircleOutline,
  footballOutline,
  refreshOutline,
  shirtOutline,
  swapHorizontalOutline,
  trophyOutline,
  stopCircleOutline,
  chevronDownOutline,
  chevronUpOutline,
  timeOutline,
  addCircleOutline,
  arrowUndoOutline,
  optionsOutline,
  closeOutline,
  peopleOutline,
} from 'ionicons/icons';
import { Haptics, NotificationType, ImpactStyle } from '@capacitor/haptics';
import { LiveClockService } from '../live-clock.service';
import { LiveGameStateService } from '../live-game-state.service';
import { RotationService } from '../rotation-engine/rotation.service';
import { PlaytimeService } from '../rotation-engine/playtime.service';
import { EventsService, EventEntity, PlayersService, AttendanceService, PlayerEntity } from '@apex-team/client/data-access/team';
import { ClockDisplayComponent } from '../clock-display/clock-display';
import { RuntimeConfigLoaderService } from 'runtime-config-loader';
import { BenchViewComponent } from '../bench-view/bench-view';
import { SoccerPitchViewComponent } from '../soccer-pitch-view/soccer-pitch-view';
import { VolleyballRotationStripComponent } from '../volleyball-rotation-strip/volleyball-rotation-strip';
import { VolleyballStatPadComponent, LockedPlayerStatSummary } from '../volleyball-stat-pad/volleyball-stat-pad';
import { VolleyballFocusModalComponent } from '../volleyball-focus-modal/volleyball-focus-modal';
import {
  VolleyballSetLineupModalComponent,
  VolleyballSetLineupResult,
} from '../volleyball-set-lineup-modal/volleyball-set-lineup-modal';
import {
  ALL_VOLLEYBALL_SECTIONS,
  DEFAULT_VOLLEYBALL_FOCUS,
  VOLLEYBALL_STAT_SECTION_OPTIONS,
  VolleyballFocusConfig,
  VolleyballStatSection,
} from '../volleyball-focus-modal/volleyball-focus.model';
import { BasketballCourtViewComponent, ShotLoggedPayload } from '../basketball-court-view/basketball-court-view';
import { ActivePlayerStripComponent } from '../active-player-strip/active-player-strip';
import { RapidActionKeypadComponent, KeypadActionPayload } from '../rapid-action-keypad/rapid-action-keypad';
import { PlayerActionMenuComponent } from '../player-action-menu/player-action-menu';
import { EventLogViewComponent } from '../event-log/event-log';
import { SubQueueComponent } from '../sub-queue/sub-queue';
import { EventSyncService } from '../event-sync.service';
import { ShootoutScorecardComponent } from '../shootout-scorecard/shootout-scorecard';
import { SocketService } from '@apex-team/client/data-access/socket';
import { Player, getPositionFromSlot, formatPlayerFullName } from '@apex-team/shared/util/models';
import { ThemeToggle } from '@apex-team/client/ui/theme-toggle';

@Component({
  selector: 'app-console-wrapper',
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonPopover,
    IonItem,
    IonLabel,
    IonToggle,
    IonRange,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    ClockDisplayComponent,
    BenchViewComponent,
    SoccerPitchViewComponent,
    VolleyballRotationStripComponent,
    VolleyballStatPadComponent,
    BasketballCourtViewComponent,
    ActivePlayerStripComponent,
    RapidActionKeypadComponent,
    PlayerActionMenuComponent,
    EventLogViewComponent,
    SubQueueComponent,
    ShootoutScorecardComponent,
    IonBackButton,
    ThemeToggle,
  ],
  templateUrl: './console-wrapper.html',
  styleUrls: ['./console-wrapper.scss'],
})
export class ConsoleWrapper implements OnInit, OnDestroy {
  rapidKeypad = viewChild<RapidActionKeypadComponent>('rapidKeypad');
  volleyballKeypad = viewChild<VolleyballStatPadComponent>('volleyballKeypad');
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private config = inject(RuntimeConfigLoaderService);
  protected clockService = inject(LiveClockService);
  protected stateService = inject(LiveGameStateService);
  protected rotationService = inject(RotationService);
  protected eventsService = inject(EventsService);
  protected syncService = inject(EventSyncService);
  protected playersService = inject(PlayersService);
  protected attendanceService = inject(AttendanceService);
  protected playtimeService = inject(PlaytimeService);
  private socketService = inject(SocketService);
  private alertCtrl = inject(AlertController);
  private modalCtrl = inject(ModalController);
  private toastCtrl = inject(ToastController);

  // Volleyball Focus Mode state (per-device, persisted per match)
  protected volleyballFocus = signal<VolleyballFocusConfig>(DEFAULT_VOLLEYBALL_FOCUS);
  protected newSetFocusBannerPeriod = signal<number | null>(null);

  protected volleyballRosterPlayers = computed<Player[]>(() => {
    const map = new Map<string, Player>();
    for (const p of this.stateService.players()) {
      map.set(p.id, p);
    }
    for (const entry of this.stateService.initialLineup()) {
      if (entry.player && !map.has(entry.player.id)) {
        map.set(entry.player.id, entry.player);
      }
    }
    return Array.from(map.values());
  });

  protected focusedVolleyballPlayer = computed<Player | null>(() => {
    const cfg = this.volleyballFocus();
    if (cfg.mode !== 'single-player' || !cfg.focusedPlayerId) return null;
    return this.volleyballRosterPlayers().find((p) => p.id === cfg.focusedPlayerId) || null;
  });

  protected focusedVolleyballPlayerStats = computed<LockedPlayerStatSummary | null>(() => {
    const player = this.focusedVolleyballPlayer();
    if (!player) return null;
    const stats = this.stateService.playerStats()[player.id] as any;
    const passCount = stats?.passCount || 0;
    const passScoreSum = stats?.passScoreSum || 0;
    return {
      kills: stats?.kills || 0,
      aces: stats?.aces || 0,
      blocks: stats?.blocks || 0,
      blockAssists: stats?.blockAssists || 0,
      digs: stats?.digs || 0,
      assists: stats?.assists || 0,
      passAvg: passCount > 0 ? (passScoreSum / passCount).toFixed(2) : '-',
    };
  });

  protected isVolleyballSinglePlayerFocus = computed(
    () =>
      this.stateService.sportName() === 'Volleyball' &&
      this.volleyballFocus().mode === 'single-player' &&
      !!this.focusedVolleyballPlayer()
  );

  protected isVolleyballStatFocus = computed(
    () => this.stateService.sportName() === 'Volleyball' && this.volleyballFocus().mode === 'stats'
  );

  protected isVolleyballFocusActive = computed(
    () => this.isVolleyballSinglePlayerFocus() || this.isVolleyballStatFocus()
  );

  protected volleyballVisibleSections = computed<VolleyballStatSection[]>(() => {
    const cfg = this.volleyballFocus();
    if (cfg.mode === 'full') return ALL_VOLLEYBALL_SECTIONS;
    return cfg.sections;
  });

  protected showVolleyballScoreCards = computed(() => {
    if (this.stateService.sportName() !== 'Volleyball') return false;
    const cfg = this.volleyballFocus();
    if (cfg.mode === 'full') return true;
    if (cfg.mode === 'single-player') return false;
    return cfg.sections.includes('match-controls');
  });

  protected showVolleyballCourtGrid = computed(() => {
    if (this.stateService.sportName() !== 'Volleyball') return false;
    return !this.isVolleyballSinglePlayerFocus();
  });

  protected showVolleyballBench = computed(() => {
    if (this.stateService.sportName() !== 'Volleyball') return true;
    return !this.isVolleyballSinglePlayerFocus();
  });

  protected showVolleyballSubQueueAndBoxScore = computed(() => {
    if (this.stateService.sportName() !== 'Volleyball') return true;
    const cfg = this.volleyballFocus();
    if (cfg.mode === 'full') return true;
    if (cfg.mode === 'single-player') return false;
    return cfg.sections.includes('match-controls');
  });

  protected volleyballFocusSummary = computed<string>(() => {
    const cfg = this.volleyballFocus();
    if (cfg.mode === 'full') return 'Full Console';
    if (cfg.mode === 'single-player') {
      const p = this.focusedVolleyballPlayer();
      if (!p) return 'Single Player';
      const num = p.jerseyNumber !== null && p.jerseyNumber !== undefined ? `#${p.jerseyNumber} ` : '';
      return `${num}${formatPlayerFullName(p)}`;
    }
    if (cfg.sections.length === 1 && cfg.sections[0] === 'match-controls') {
      return 'Score Only';
    }
    const labels = cfg.sections
      .map((id) => VOLLEYBALL_STAT_SECTION_OPTIONS.find((opt) => opt.id === id)?.shortLabel)
      .filter((l): l is string => !!l);
    if (labels.length <= 2) {
      return labels.join(' & ') || 'Stat Focus';
    }
    return `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`;
  });

  private get apiUrl(): string {
    return this.config.getConfigObjectKey('apiBaseUrl') as string;
  }

  protected eventId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('eventId')))
  );

  protected teamId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('id')))
  );

  protected team = toSignal(
    this.route.paramMap.pipe(
      map((params) => params.get('id')),
      filter((id): id is string => !!id),
      switchMap((id) => {
        const url = this.apiUrl;
        if (!url) return [];
        return this.http.get<any>(`${url}/teams/${id}`);
      })
    )
  );

  private combinedData$ = this.route.paramMap.pipe(
    map((params) => ({
      teamId: params.get('id'),
      eventId: params.get('eventId')
    })),
    filter((p): p is { teamId: string; eventId: string } => !!p.teamId && !!p.eventId),
    tap(({ eventId }) => {
      this.socketService.joinEvent(eventId);
      this.socketService.onEvent('gameEventLogged', (event) => {
        this.stateService.handleRemoteEvent(event);
      });
      this.socketService.onEvent('gameEventRemoved', (data: any) => {
        this.stateService.handleRemoteDeletion(data);
      });
      this.socketService.onEvent('gameStatusUpdated', (event) => {
        this.stateService.handleRemoteStatusUpdate(event);
      });
      this.socketService.onEvent('eventUpdated', (updatedEvent: any) => {
        if (updatedEvent.id === eventId) {
          this.clockService.syncFromRemote(
            updatedEvent.clockStartTime,
            updatedEvent.clockAccumulatedMs || 0
          );
          this.stateService.handleRemoteStatusUpdate(updatedEvent);
        }
      });
      this.socketService.onEvent('lineupUpdated', (data: any) => {
        if (data?.lineup) {
          this.stateService.updateInitialLineup(data.lineup);
        } else {
          const tId = this.teamId();
          const eId = this.eventId();
          if (tId && eId) {
            void firstValueFrom(this.eventsService.getLineup(tId, eId)).then((lineup) => {
              if (lineup) {
                this.stateService.updateInitialLineup(lineup);
              }
            });
          }
        }
      });
    }),
    switchMap(({ teamId, eventId }) => {
      const url = this.apiUrl;
      if (!url) return EMPTY;
      
      return forkJoin({
        event: this.http.get<EventEntity>(`${url}/teams/${teamId}/events/${eventId}`),
        lineup: this.eventsService.getLineup(teamId, eventId),
        team: this.http.get<any>(`${url}/teams/${teamId}`)
      }).pipe(
        tap(async ({ event, lineup, team }) => {
          // If the event is already completed or abandoned due to weather, redirect and do not initialize the console
          if (event?.status === 'completed' || event?.status === 'abandoned_weather') {
            void this.router.navigate(['/teams', teamId, 'events', eventId, 'summary'], { replaceUrl: true });
            return;
          }

          if (eventId && teamId) {
            this.stateService.initialize(
              eventId,
              lineup,
              teamId,
              event?.playersOnField || undefined,
              event?.season?.team?.name || team?.name,
              team?.sport?.name,
              {
                bestOfSets: event?.bestOfSets ?? event?.league?.bestOfSets,
                setScoreGoal: event?.setScoreGoal ?? event?.league?.setScoreGoal,
                winByTwo: event?.winByTwo ?? event?.league?.winByTwo,
                pointCap: event?.pointCap !== undefined && event?.pointCap !== null ? event.pointCap : event?.league?.pointCap,
                decidingSetScoreGoal: event?.decidingSetScoreGoal ?? event?.league?.decidingSetScoreGoal,
                decidingSetPointCap:
                  event?.decidingSetPointCap !== undefined && event?.decidingSetPointCap !== null
                    ? event.decidingSetPointCap
                    : event?.league?.decidingSetPointCap,
                periodCount:
                  event?.bestOfSets ||
                  event?.periodCount ||
                  event?.league?.bestOfSets ||
                  event?.league?.periodCount ||
                  (team?.sport?.name === 'Basketball' ? 4 : team?.sport?.name === 'Volleyball' ? 3 : 2),
                periodLengthMinutes: event?.periodLengthMinutes || event?.league?.periodLengthMinutes || (team?.sport?.name === 'Basketball' ? 8 : 45),
              },
              event?.opponent || undefined
            );
            this.clockService.initialize(
              eventId,
              event?.clockStartTime,
              event?.clockAccumulatedMs || 0
            );

            // If no events in local state, fetch from backend to restore logs
            try {
              const backendEvents = await firstValueFrom(this.eventsService.getGameEvents(teamId, eventId));
              if (backendEvents && backendEvents.length > 0) {
                // Map backend events to frontend GameEvent format
                const mappedEvents = backendEvents.map(be => ({
                  id: be.id,
                  type: be.eventType,
                  minuteOccurred: be.minuteOccurred,
                  timestamp: be.payload?.timestamp || Date.now(),
                  createdAt: be.createdAt,
                  synced: true,
                  status: 'active' as const,
                  payload: be.payload,
                  ...be.payload
                }));
                // Sort by timestamp to ensure they are in correct chronological order
                mappedEvents.sort((a, b) => {
                  const timeA = a.timestamp;
                  const timeB = b.timestamp;
                  if (Math.abs(timeA - timeB) > 10) {
                    return timeA - timeB;
                  }
                  if (
                    a.type === 'POSITION_SWAP' &&
                    b.type === 'POSITION_SWAP' &&
                    a['gameTimeMs'] === b['gameTimeMs']
                  ) {
                    return (a['slotIndexA'] ?? 0) - (b['slotIndexA'] ?? 0);
                  }
                  const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                  const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                  return dateA - dateB;
                });
                this.stateService.setEvents(mappedEvents);
              }
            } catch (err) {
              console.error('Failed to restore event logs from backend', err);
            }
          }
        }),
        map(({ event, lineup }) => ({ event, lineup }))
      );
    }),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  protected event = toSignal(this.combinedData$.pipe(map(d => d.event)));
  protected lineup = toSignal(this.combinedData$.pipe(map(d => d.lineup)));

  protected isRunning = this.clockService.isRunning;
  protected isTransitioningPeriod = signal(false);

  protected isShootoutActive = signal(false);
  protected rotationAlertVisible = signal(false);
  protected selectedPlayerId = signal<string | null>(null);
  protected actionPlayer = signal<Player | null>(null);
  protected isBoxScoreExpanded = signal<boolean>(true);
  protected popoverEvent = signal<Event | null>(null);

  private reconnectedSub?: import('rxjs').Subscription;

  protected stagedInIds = computed(() => {
    return new Set(this.stateService.stagedSubs().map(s => s.inPlayerId));
  });

  protected selectedActivePlayer = computed(() => {
    const selId = this.selectedPlayerId();
    if (!selId) return null;
    return this.stateService.activePlayers().find(p => p.id === selId) || null;
  });

  protected volleyballLiberoPlayer = computed<Player | null>(() => {
    const liberoId = this.stateService.liberoId();
    if (!liberoId) return null;
    const lineup = this.stateService.initialLineup();
    return lineup.find((e) => e.playerId === liberoId)?.player || null;
  });

  protected isVolleyballLiberoOnCourt = computed<boolean>(() => {
    const liberoId = this.stateService.liberoId();
    if (!liberoId) return false;
    return this.stateService.activePlayers().some((p) => p.id === liberoId);
  });

  protected volleyballReplacedPlayer = computed<Player | null>(() => {
    const replacedId = this.stateService.liberoDesignation()?.replacedId;
    if (!replacedId) return null;
    return this.stateService.players().find((p) => p.id === replacedId) || null;
  });

  protected selectedAnyPlayer = computed<Player | null>(() => {
    const selId = this.selectedPlayerId();
    if (!selId) return null;
    return this.stateService.players().find((p) => p.id === selId) || null;
  });

  protected isBasketball = computed(() => this.stateService.sportName() === 'Basketball');

  protected isRegulationEnd = computed(() => {
    if (!this.isBasketball()) return false;
    return this.stateService.currentPeriod() === this.stateService.regulationPeriodCount();
  });

  protected isOvertime = computed(() => {
    if (!this.isBasketball()) return false;
    return this.stateService.currentPeriod() > this.stateService.regulationPeriodCount();
  });

  protected isGameTied = computed(() => {
    const score = this.stateService.score();
    return score.team === score.opponent;
  });

  protected canAddBasketballOvertime = computed(() => {
    return (this.isRegulationEnd() || this.isOvertime()) && this.isGameTied();
  });

  protected basketballPeriodActionLabel = computed(() => {
    const currentPeriod = this.stateService.currentPeriod();
    const regCount = this.stateService.regulationPeriodCount();
    const isTied = this.isGameTied();

    if (currentPeriod < regCount) {
      return regCount === 2 ? 'Next Half' : 'Next Quarter';
    }
    if (currentPeriod === regCount) {
      return isTied ? 'Add Overtime' : 'End Game';
    }
    // Overtime
    const otNum = currentPeriod - regCount;
    return isTied ? `Add OT ${otNum + 1}` : 'End Game';
  });

  constructor() {
    addIcons({
      chevronBackOutline,
      playOutline,
      pauseOutline,
      arrowForwardOutline,
      flagOutline,
      settingsOutline,
      alertCircleOutline,
      footballOutline,
      refreshOutline,
      shirtOutline,
      swapHorizontalOutline,
      trophyOutline,
      stopCircleOutline,
      chevronDownOutline,
      chevronUpOutline,
      timeOutline,
      addCircleOutline,
      arrowUndoOutline,
      optionsOutline,
      closeOutline,
      peopleOutline,
    });

    // Restore saved Volleyball Focus Mode for the current event
    effect(() => {
      const eId = this.eventId();
      if (!eId) return;
      this.loadVolleyballFocus(eId);
    });

    // Auto-stop countdown clock when period length is reached in Basketball
    effect(() => {
      if (!this.isBasketball() || !this.isRunning()) return;
      const elapsedMs = this.clockService.elapsedMs();
      const periodLengthMs = (this.stateService.periodLengthMinutes() || 8) * 60 * 1000;
      if (periodLengthMs > 0 && elapsedMs >= periodLengthMs) {
        void this.clockService.stop();
        void Haptics.notification({ type: NotificationType.Warning }).catch(() => {
          /* ignore haptics error */
        });
      }
    });

    effect(() => {
      const elapsedMs = this.clockService.elapsedMs();
      const config = this.stateService.rotationConfig();

      if (!config.enabled || elapsedMs === 0) return;

      const intervalMs = config.intervalMinutes * 60000;
      const currentInterval = Math.floor(elapsedMs / intervalMs);

      if (currentInterval > this.stateService.lastIntervalTriggered()) {
        this.stateService.setLastIntervalTriggered(currentInterval);

        // Skip alert if subs are already staged
        if (this.stateService.stagedSubs().length > 0) {
          return;
        }

        this.rotationAlertVisible.set(true);
        this.triggerRotationAlert();
      }
    });

    effect(() => {
      const currentServiceEventId = this.stateService.eventId();
      const eventId = this.eventId();
      const teamId = this.teamId();
      const status = this.stateService.status();

      // Only navigate if stateService has been initialized specifically for THIS event
      if (
        currentServiceEventId &&
        currentServiceEventId === eventId &&
        (status === 'completed' || status === 'abandoned_weather')
      ) {
        if (teamId && eventId) {
          this.clockService.stop();
          void this.router.navigate(['/teams', teamId, 'events', eventId, 'summary'], { replaceUrl: true });
        }
      }
    });

    effect(() => {
      const currentServiceEventId = this.stateService.eventId();
      const eventId = this.eventId();
      const matchRes = this.stateService.matchResult();
      const status = this.stateService.status();

      // Only auto-end if stateService has been initialized specifically for THIS event
      if (
        currentServiceEventId &&
        currentServiceEventId === eventId &&
        matchRes &&
        status !== 'completed' &&
        status !== 'abandoned_weather'
      ) {
        void this.autoEndGame();
      }
    });
  }

  ngOnInit(): void {
    this.reconnectedSub = this.socketService.reconnected$.subscribe(() => {
      void this.refreshState();
    });
  }

  ngOnDestroy(): void {
    this.reconnectedSub?.unsubscribe();
    const eventId = this.eventId();
    if (eventId) {
      this.socketService.offEvent('gameEventLogged');
      this.socketService.offEvent('gameEventRemoved');
      this.socketService.offEvent('gameStatusUpdated');
      this.socketService.offEvent('eventUpdated');
      this.socketService.offEvent('lineupUpdated');
      this.socketService.leaveEvent(eventId);
    }
    this.stateService.reset();
  }

  public async refreshState(): Promise<void> {
    const teamId = this.teamId();
    const eventId = this.eventId();
    if (!teamId || !eventId) return;

    try {
      const [event, backendEvents, lineup] = await Promise.all([
        firstValueFrom(this.http.get<EventEntity>(`${this.apiUrl}/teams/${teamId}/events/${eventId}`)),
        firstValueFrom(this.eventsService.getGameEvents(teamId, eventId)),
        firstValueFrom(this.eventsService.getLineup(teamId, eventId)),
      ]);

      if (event?.status === 'completed' || event?.status === 'abandoned_weather') {
        void this.router.navigate(['/teams', teamId, 'events', eventId, 'summary'], { replaceUrl: true });
        return;
      }

      if (event) {
        this.clockService.syncFromRemote(
          event.clockStartTime,
          event.clockAccumulatedMs || 0
        );
        this.stateService.handleRemoteStatusUpdate(event);
      }

      if (backendEvents) {
        this.stateService.reconcileBackendEvents(backendEvents);
      }

      if (lineup) {
        this.stateService.updateInitialLineup(lineup);
      }

      this.syncService.processNext();
    } catch (err) {
      console.error('Failed to refresh state after reconnect/resume', err);
    }
  }

  protected startClock(): void {
    const wasRunning = this.clockService.isRunning();
    const currentPeriod = this.stateService.currentPeriod();
    const minuteOccurred = this.clockService.currentMinute();
    const gameTimeMs = this.clockService.elapsedMs();
    const now = Date.now();

    void this.clockService.start();

    if (!wasRunning) {
      const hasPeriodStart = this.stateService
        .events()
        .some(
          (e) =>
            e.status !== 'deleted' &&
            e.type === 'PERIOD_START' &&
            (e['period'] ?? 1) === currentPeriod
        );

      this.stateService.pushEvent({
        type: hasPeriodStart ? 'CLOCK_START' : 'PERIOD_START',
        timestamp: now,
        minuteOccurred,
        gameTimeMs,
        period: currentPeriod,
      });
    }

    const teamId = this.teamId();
    const eventId = this.eventId();
    if (teamId && eventId) {
      void firstValueFrom(
        this.eventsService.updateEvent(teamId, eventId, {
          status: 'in_progress',
          clockStartTime: new Date(now).toISOString(),
        })
      );
    }
  }

  protected stopClock(): void {
    const wasRunning = this.clockService.isRunning();
    const currentPeriod = this.stateService.currentPeriod();
    const minuteOccurred = this.clockService.currentMinute();
    const gameTimeMs = this.clockService.elapsedMs();

    void this.clockService.stop();

    if (wasRunning) {
      this.stateService.pushEvent({
        type: 'CLOCK_STOP',
        timestamp: Date.now(),
        minuteOccurred,
        gameTimeMs,
        period: currentPeriod,
      });
    }

    const teamId = this.teamId();
    const eventId = this.eventId();
    if (teamId && eventId) {
      void firstValueFrom(
        this.eventsService.updateEvent(teamId, eventId, {
          clockStartTime: null,
          clockAccumulatedMs: this.clockService.elapsedMs(),
        })
      );
    }
  }

  protected startShootout(): void {
    void this.clockService.stop();
    this.isShootoutActive.set(true);
    const teamId = this.teamId();
    const eventId = this.eventId();
    if (teamId && eventId) {
      void firstValueFrom(
        this.eventsService.updateEvent(teamId, eventId, {
          clockStartTime: null,
          clockAccumulatedMs: this.clockService.elapsedMs(),
        })
      );
    }
  }

  protected addOpponentGoal(): void {
    this.stateService.addOpponentGoal(this.clockService.currentMinute(), this.clockService.elapsedMs());
  }

  protected addOpponentOwnGoal(): void {
    this.stateService.addOpponentOwnGoal(this.clockService.currentMinute(), this.clockService.elapsedMs());
  }

  protected addTeamShot(): void {
    this.stateService.pushEvent({
      type: 'SHOT',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected addTeamCorner(): void {
    this.stateService.pushEvent({
      type: 'CORNER_KICK',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected addOpponentShot(): void {
    this.stateService.pushEvent({
      type: 'OPPONENT_SHOT',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected addOpponentCorner(): void {
    this.stateService.pushEvent({
      type: 'OPPONENT_CORNER_KICK',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected addOpponentPoint(): void {
    this.stateService.pushEvent({
      type: 'POINT_LOST',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected addTeamPoint(): void {
    this.stateService.pushEvent({
      type: 'POINT_WON',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }



  protected addTeamBlock(): void {
    this.stateService.pushEvent({
      type: 'BLOCK',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected addTeamDig(): void {
    this.stateService.pushEvent({
      type: 'DIG',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected rotateActivePlayers(): void {
    const timestamp = Date.now();
    const currentMinute = this.clockService.currentMinute();
    const gameTimeMs = this.clockService.elapsedMs();
    const activePlayers = this.stateService.activePlayers();

    const getPlayerIdAtSlot = (slot: number) => activePlayers.find(p => (p as any).slotIndex === slot)?.id || '';

    const isSetComplete = !!this.stateService.currentSetResult();
    const basePayload = isSetComplete ? { hideFromLog: true } : {};

    const swaps = [
      { 
        type: 'POSITION_SWAP', 
        slotIndexA: 0, 
        slotIndexB: 1, 
        playerIdA: getPlayerIdAtSlot(0), 
        playerIdB: getPlayerIdAtSlot(1), 
        timestamp, 
        minuteOccurred: currentMinute, 
        gameTimeMs, 
        payload: { ...basePayload, slotIndexA: 0, slotIndexB: 1, playerIdA: getPlayerIdAtSlot(0), playerIdB: getPlayerIdAtSlot(1) } 
      },
      { 
        type: 'POSITION_SWAP', 
        slotIndexA: 1, 
        slotIndexB: 2, 
        playerIdA: getPlayerIdAtSlot(1), 
        playerIdB: getPlayerIdAtSlot(2), 
        timestamp: timestamp + 1, 
        minuteOccurred: currentMinute, 
        gameTimeMs, 
        payload: { ...basePayload, slotIndexA: 1, slotIndexB: 2, playerIdA: getPlayerIdAtSlot(1), playerIdB: getPlayerIdAtSlot(2) } 
      },
      { 
        type: 'POSITION_SWAP', 
        slotIndexA: 2, 
        slotIndexB: 3, 
        playerIdA: getPlayerIdAtSlot(2), 
        playerIdB: getPlayerIdAtSlot(3), 
        timestamp: timestamp + 2, 
        minuteOccurred: currentMinute, 
        gameTimeMs, 
        payload: { ...basePayload, slotIndexA: 2, slotIndexB: 3, playerIdA: getPlayerIdAtSlot(2), playerIdB: getPlayerIdAtSlot(3) } 
      },
      { 
        type: 'POSITION_SWAP', 
        slotIndexA: 3, 
        slotIndexB: 4, 
        playerIdA: getPlayerIdAtSlot(3), 
        playerIdB: getPlayerIdAtSlot(4), 
        timestamp: timestamp + 3, 
        minuteOccurred: currentMinute, 
        gameTimeMs, 
        payload: { ...basePayload, slotIndexA: 3, slotIndexB: 4, playerIdA: getPlayerIdAtSlot(3), playerIdB: getPlayerIdAtSlot(4) } 
      },
      { 
        type: 'POSITION_SWAP', 
        slotIndexA: 4, 
        slotIndexB: 5, 
        playerIdA: getPlayerIdAtSlot(4), 
        playerIdB: getPlayerIdAtSlot(5), 
        timestamp: timestamp + 4, 
        minuteOccurred: currentMinute, 
        gameTimeMs, 
        payload: { ...basePayload, slotIndexA: 4, slotIndexB: 5, playerIdA: getPlayerIdAtSlot(4), playerIdB: getPlayerIdAtSlot(5) } 
      }
    ];
    this.stateService.pushEvents(swaps);
  }


  protected async confirmEndSetEarly(): Promise<void> {
    const score = this.stateService.score();
    const alert = await this.alertCtrl.create({
      header: 'End Set Early?',
      message: `Are you sure you want to end Set ${this.stateService.currentPeriod()} early? The team with the higher score (${score.team} - ${score.opponent}) will win the set.`,
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'End Set',
          handler: () => {
            this.stateService.forceSetCompleted(true);
          }
        }
      ]
    });
    await alert.present();
  }

  protected async promptAddOvertime(): Promise<void> {
    const currentPeriod = this.stateService.currentPeriod();
    const regCount = this.stateService.regulationPeriodCount();
    const nextOtNum = Math.max(1, currentPeriod - regCount + 1);
    const score = this.stateService.score();
    const defaultMinutes = this.stateService.overtimePeriodLengthMinutes() || 4;

    const alert = await this.alertCtrl.create({
      header: nextOtNum > 1 ? `Start Overtime ${nextOtNum}` : 'Start Overtime',
      subHeader: `Score is tied (${score.team} - ${score.opponent})`,
      message: `Set the duration in minutes for Overtime ${nextOtNum}:`,
      inputs: [
        {
          name: 'overtimeMinutes',
          type: 'number',
          min: 1,
          max: 30,
          value: defaultMinutes,
          placeholder: 'Minutes (e.g. 4)',
        },
      ],
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel',
        },
        {
          text: 'Start Overtime',
          role: 'confirm',
          handler: (data) => {
            const minutes = parseInt(data.overtimeMinutes, 10);
            const validMinutes = isNaN(minutes) || minutes <= 0 ? defaultMinutes : minutes;
            void this.executeStartOvertime(validMinutes);
          },
        },
      ],
    });
    await alert.present();
  }

  protected async executeStartOvertime(minutes: number): Promise<void> {
    if (this.isTransitioningPeriod()) return;
    this.isTransitioningPeriod.set(true);

    try {
      const currentPeriod = this.stateService.currentPeriod();
      const nextPeriod = currentPeriod + 1;
      const gameTimeMs = this.clockService.elapsedMs();

      // 1. End current period
      this.stateService.pushEvent({
        type: 'PERIOD_END',
        timestamp: Date.now(),
        minuteOccurred: this.clockService.currentMinute(),
        gameTimeMs,
      });

      // 2. Set overtime length for next period
      this.stateService.setOvertimeLength(minutes, nextPeriod);

      // 3. Log OVERTIME_START event
      this.stateService.pushEvent({
        type: 'OVERTIME_START',
        timestamp: Date.now() + 1,
        minuteOccurred: 1,
        gameTimeMs: 0,
        period: nextPeriod,
        overtimeMinutes: minutes,
      });

      // 4. Reset clock for fresh countdown
      await this.clockService.stop();
      await this.clockService.reset();
      this.stateService.setLastIntervalTriggered(0);

      // 5. Sync to backend
      const teamId = this.teamId();
      const eventId = this.eventId();
      if (teamId && eventId) {
        await firstValueFrom(
          this.eventsService.updateEvent(teamId, eventId, {
            currentPeriod: this.stateService.currentPeriod(),
            clockStartTime: null,
            clockAccumulatedMs: 0,
          })
        );
      }

      const toast = await this.toastCtrl.create({
        message: `Overtime ${nextPeriod - this.stateService.regulationPeriodCount()} started (${minutes} min)`,
        duration: 2500,
        color: 'warning',
        position: 'top',
      });
      await toast.present();
    } finally {
      this.isTransitioningPeriod.set(false);
    }
  }

  protected async nextPeriod(): Promise<void> {
    if (this.isBasketball()) {
      if (this.canAddBasketballOvertime()) {
        await this.promptAddOvertime();
        return;
      }
      if (this.isRegulationEnd() || this.isOvertime()) {
        // One team is winning!
        const score = this.stateService.score();
        const winningTeam =
          score.team > score.opponent
            ? (this.team()?.name ?? 'Our Team')
            : (this.event()?.opponent ?? 'Opponent');
        const alert = await this.alertCtrl.create({
          header: this.isOvertime() ? 'Overtime Finished' : 'End of Regulation',
          message: `${winningTeam} is winning (${score.team} - ${score.opponent}). Would you like to complete the game as Final?`,
          buttons: [
            {
              text: 'Cancel',
              role: 'cancel',
            },
            {
              text: 'Complete Game',
              role: 'confirm',
              handler: () => {
                void this.performEndGame('completed');
              },
            },
          ],
        });
        await alert.present();
        return;
      }
      await this.executeNextPeriod();
      return;
    }

    const isVolleyball = this.stateService.sportName() === 'Volleyball';
    const setResult = this.stateService.currentSetResult();
    const score = this.stateService.score();

    // Check if score doesn't match expected winning rules (i.e. setResult is null or it was forced)
    const isUnexpected = isVolleyball && (!setResult || (setResult as any).forced);

    if (isUnexpected) {
      const alert = await this.alertCtrl.create({
        header: 'Proceed to Next Set?',
        message: `The current score (${score.team} - ${score.opponent}) does not match the expected winning rules. Are you sure you want to proceed?`,
        buttons: [
          {
            text: 'Cancel',
            role: 'cancel'
          },
          {
            text: 'Proceed',
            handler: () => {
              this.executeNextPeriod();
            }
          }
        ]
      });
      await alert.present();
    } else {
      await this.executeNextPeriod();
    }
  }

  private async executeNextPeriod(): Promise<void> {
    if (this.isTransitioningPeriod()) return;
    this.isTransitioningPeriod.set(true);

    try {
      this.stateService.clearForceCompleted();

      const gameTimeMs = this.clockService.elapsedMs();
      const now = Date.now();
      this.stateService.pushEvent({
        type: 'PERIOD_END',
        timestamp: now,
        minuteOccurred: this.clockService.currentMinute(),
        gameTimeMs,
      });

      // Volleyball has no running clock, so mark the new set start right away.
      // Clocked sports log PERIOD_START when the coach starts the clock for the new period.
      if (this.stateService.sportName() === 'Volleyball') {
        this.stateService.pushEvent({
          type: 'PERIOD_START',
          timestamp: now + 1,
          minuteOccurred: 0,
          gameTimeMs: 0,
          period: this.stateService.currentPeriod(),
        });
        this.newSetFocusBannerPeriod.set(this.stateService.currentPeriod());
      }

      await this.clockService.stop();
      await this.clockService.reset();
      this.stateService.setLastIntervalTriggered(0);
      
      // Sync currentPeriod and reset clock to backend
      const teamId = this.teamId();
      const eventId = this.eventId();
      if (teamId && eventId) {
        await firstValueFrom(this.eventsService.updateEvent(teamId, eventId, {
          currentPeriod: this.stateService.currentPeriod(),
          clockStartTime: null,
          clockAccumulatedMs: 0
        }));
      }
    } finally {
      this.isTransitioningPeriod.set(false);
    }
  }

  private async triggerRotationAlert(): Promise<void> {
    // 1. Haptic alert
    try {
      await Haptics.notification({ type: NotificationType.Success });
    } catch (e) {
      // Ignore if not supported
    }
  }

  protected handleApplySuggestions(): void {
    const config = this.stateService.rotationConfig();
    const suggestions = this.rotationService.generateSuggestions(config);
    suggestions.forEach((s) => {
      this.stateService.stageSub(s.inPlayerId, s.outPlayerId);
    });
    this.rotationAlertVisible.set(false);
  }

  protected handleDismissAlert(): void {
    this.rotationAlertVisible.set(false);
  }

  protected async endGame(): Promise<void> {
    if (this.canAddBasketballOvertime()) {
      const score = this.stateService.score();
      const alert = await this.alertCtrl.create({
        header: 'Game Tied',
        message: `The game is currently tied (${score.team} - ${score.opponent}). Basketball games typically decide a winner with Overtime. Would you like to add Overtime or conclude the match?`,
        buttons: [
          {
            text: 'Cancel',
            role: 'cancel',
          },
          {
            text: 'Add Overtime',
            handler: () => {
              void this.promptAddOvertime();
            },
          },
          {
            text: 'Call Game (Weather Stoppage)',
            handler: () => {
              void this.performEndGame('abandoned_weather');
            },
          },
          {
            text: 'Complete Game (Final as Tie)',
            role: 'confirm',
            handler: () => {
              void this.performEndGame('completed');
            },
          },
        ],
      });
      await alert.present();
      return;
    }

    const alert = await this.alertCtrl.create({
      header: 'End Game',
      message: 'Choose how you would like to end this match:',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel'
        },
        {
          text: 'Call Game (Weather Stoppage)',
          handler: () => {
            void this.performEndGame('abandoned_weather');
          }
        },
        {
          text: 'Complete Game (Final)',
          role: 'confirm',
          handler: () => {
            void this.performEndGame('completed');
          }
        }
      ]
    });
    await alert.present();
  }

  private async performEndGame(finalStatus: 'completed' | 'abandoned_weather' = 'completed'): Promise<void> {
    const elapsedMs = this.clockService.elapsedMs();
    const currentMinute = this.clockService.currentMinute();

    // 1. Log a final PERIOD_END event so all active player stints are closed at the correct timestamp (if not already logged)
    const activeEvents = this.stateService.events().filter((e) => e.status !== 'deleted');
    const lastEvent = activeEvents[activeEvents.length - 1];
    if (!lastEvent || lastEvent.type !== 'PERIOD_END') {
      this.stateService.pushEvent({
        type: 'PERIOD_END',
        timestamp: Date.now(),
        minuteOccurred: currentMinute,
        gameTimeMs: elapsedMs,
      });
    }

    await this.clockService.stop();
    this.stateService.endGame(finalStatus);

    // 2. Sync final status, score, and actual elapsed duration to the database
    const teamId = this.teamId();
    const eventId = this.eventId();
    if (teamId && eventId) {
      const isVolleyball = this.stateService.sportName() === 'Volleyball';
      const score = this.stateService.score();
      const sets = this.stateService.setsWon();
      const goalsFor = isVolleyball ? sets.team : score.team;
      const goalsAgainst = isVolleyball ? sets.opponent : score.opponent;
      const actualDuration = elapsedMs > 0 ? Math.ceil(elapsedMs / 60000) : undefined;

      await firstValueFrom(this.eventsService.updateEvent(teamId, eventId, {
        status: finalStatus,
        goalsFor,
        goalsAgainst,
        ...(actualDuration ? { durationMinutes: actualDuration } : {})
      }));
      
      // Navigate to summary
      void this.router.navigate(['/teams', teamId, 'events', eventId, 'summary']);
    }
  }

  private async autoEndGame(): Promise<void> {
    const elapsedMs = this.clockService.elapsedMs();
    const currentMinute = this.clockService.currentMinute();

    // Log a final PERIOD_END event so all active player stints are closed at the correct timestamp (if not already logged)
    const activeEvents = this.stateService.events().filter((e) => e.status !== 'deleted');
    const lastEvent = activeEvents[activeEvents.length - 1];
    if (!lastEvent || lastEvent.type !== 'PERIOD_END') {
      this.stateService.pushEvent({
        type: 'PERIOD_END',
        timestamp: Date.now(),
        minuteOccurred: currentMinute,
        gameTimeMs: elapsedMs,
      });
    }

    await this.clockService.stop();
    this.stateService.endGame();

    const teamId = this.teamId();
    const eventId = this.eventId();
    if (teamId && eventId) {
      const sets = this.stateService.setsWon();
      const goalsFor = sets.team;
      const goalsAgainst = sets.opponent;
      const actualDuration = elapsedMs > 0 ? Math.ceil(elapsedMs / 60000) : undefined;

      await firstValueFrom(this.eventsService.updateEvent(teamId, eventId, {
        status: 'completed',
        goalsFor,
        goalsAgainst,
        ...(actualDuration ? { durationMinutes: actualDuration } : {})
      }));
    }
  }

  protected handlePlayerSelection(data: { player: Player; event: Event }): void {
    const { player, event } = data;
    const currentSelectionId = this.selectedPlayerId();
    const isVolleyball = this.stateService.sportName() === 'Volleyball';
    const isBasketball = this.stateService.sportName() === 'Basketball';
    
    // Check if one is bench and one is pitch
    const benchPlayers = this.stateService.benchPlayers();
    const activePlayers = this.stateService.activePlayers();

    const tappedActive = activePlayers.find(p => p.id === player.id);
    const tappedOnBench = !tappedActive && benchPlayers.some(p => p.id === player.id);

    // If no selection, select this player
    if (!currentSelectionId) {
      this.selectedPlayerId.set(player.id);
      
      if (tappedActive && isVolleyball) {
        // In volleyball, context menu shows on first click of an active player
        this.actionPlayer.set(player);
        this.popoverEvent.set(event);
      }
      return;
    }

    // If tapping same player a second time: unselect if on bench or basketball court
    if (currentSelectionId === player.id) {
      if (tappedOnBench || isBasketball) {
        this.selectedPlayerId.set(null);
        this.actionPlayer.set(null);
        return;
      }

      if (tappedActive) {
        this.actionPlayer.set(player);
        this.popoverEvent.set(event);
      }
      return;
    }

    const selectedActive = activePlayers.find(p => (p as any).id === currentSelectionId);
    const selectedOnBench = !selectedActive && benchPlayers.some(p => p.id === currentSelectionId);
    
    // 1. Position Swap: Both are active
    if (selectedActive && tappedActive) {
      if (!isVolleyball) {
        const playerA = selectedActive as any;
        const playerB = tappedActive as any;

        if (playerA.slotIndex !== undefined && playerB.slotIndex !== undefined) {
          const sportName = this.team()?.sport?.name;
          const posA = getPositionFromSlot(playerA.slotIndex, sportName);
          const posB = getPositionFromSlot(playerB.slotIndex, sportName);

          this.stateService.pushEvent({
            type: 'POSITION_SWAP',
            slotIndexA: playerA.slotIndex,
            slotIndexB: playerB.slotIndex,
            playerIdA: playerA.id,
            playerIdB: playerB.id,
            positionNameA: posB,
            positionNameB: posA,
            timestamp: Date.now(),
            minuteOccurred: this.clockService.currentMinute(),
            gameTimeMs: this.clockService.elapsedMs(),
          });
        }
      } else {
        // In volleyball, two players on the court will never swap positions.
        // Selecting another active player just switches selection/opens context menu for them
        this.selectedPlayerId.set(player.id);
        this.actionPlayer.set(player);
        this.popoverEvent.set(event);
        return;
      }
      this.selectedPlayerId.set(null);
      this.actionPlayer.set(null);
    }
    // 2. Tactical Substitution Staging: One active, one bench
    else if ((selectedOnBench && tappedActive) || (selectedActive && tappedOnBench)) {
      const inPlayerId = selectedOnBench ? currentSelectionId : player.id;
      const outPlayerId = selectedActive ? currentSelectionId : player.id;

      this.stateService.stageSub(inPlayerId, outPlayerId);
      
      this.selectedPlayerId.set(null);
      this.actionPlayer.set(null);
    } else {
      // Just change selection to the new player
      this.selectedPlayerId.set(player.id);
      this.actionPlayer.set(null);
      if (tappedActive && isVolleyball) {
        this.actionPlayer.set(player);
        this.popoverEvent.set(event);
      }
    }
  }

  protected handleMoveActiveToBench(): void {
    const selId = this.selectedPlayerId();
    if (!selId) return;
    const activePlayer = this.stateService.activePlayers().find(p => p.id === selId);
    if (!activePlayer) return;

    this.stateService.pushEvent({
      type: 'SUB',
      playerIdOut: selId,
      slotIndex: (activePlayer as any).slotIndex,
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
    this.selectedPlayerId.set(null);
    this.actionPlayer.set(null);
  }

  protected handleEmptySlotSelection(slotIndex: number): void {
    const currentSelectionId = this.selectedPlayerId();
    if (!currentSelectionId) return;

    const activePlayers = this.stateService.activePlayers();
    const selectedActive = activePlayers.find(p => p.id === currentSelectionId) as any;

    if (selectedActive && selectedActive.slotIndex !== undefined) {
      const sportName = this.team()?.sport?.name;
      const posB = getPositionFromSlot(slotIndex, sportName);

      // Move active player to new slot
      this.stateService.pushEvent({
        type: 'POSITION_SWAP',
        slotIndexA: selectedActive.slotIndex,
        slotIndexB: slotIndex,
        playerIdA: selectedActive.id,
        positionNameA: posB,
        timestamp: Date.now(),
        minuteOccurred: this.clockService.currentMinute(),
        gameTimeMs: this.clockService.elapsedMs(),
      });
    } else {
      const benchPlayers = this.stateService.benchPlayers();
      const selectedBench = benchPlayers.find(p => p.id === currentSelectionId);

      if (selectedBench) {
        const maxOnField = this.stateService.playersOnField();
        if (activePlayers.length >= maxOnField) {
          this.selectedPlayerId.set(null);
          return;
        }

        const sportName = this.team()?.sport?.name;
        const pos = getPositionFromSlot(slotIndex, sportName);

        // Sub bench player directly into this empty slot
        this.stateService.pushEvent({
          type: 'SUB',
          playerIdIn: selectedBench.id,
          slotIndex,
          positionName: pos,
          timestamp: Date.now(),
          minuteOccurred: this.clockService.currentMinute(),
          gameTimeMs: this.clockService.elapsedMs(),
        });
      }
    }

    this.selectedPlayerId.set(null);
  }

  protected handleApplySubs(): void {
    const staged = this.stateService.stagedSubs();
    if (staged.length === 0) return;

    const currentMinute = this.clockService.currentMinute();
    const gameTimeMs = this.clockService.elapsedMs();
    const timestamp = Date.now();
    const activePlayers = this.stateService.activePlayers();

    // Filter out staged subs that are no longer valid (e.g. due to remote updates)
    const validStaged = staged.filter(sub => {
      const isOutActive = activePlayers.some(p => p.id === sub.outPlayerId);
      const isInActive = activePlayers.some(p => p.id === sub.inPlayerId);
      return isOutActive && !isInActive;
    });

    if (validStaged.length === 0) {
      this.stateService.clearStagedSubs();
      return;
    }

    const events = validStaged.map(sub => {
      const outgoingActive = activePlayers.find(p => (p as any).id === sub.outPlayerId) as any;
      
      return {
        type: 'SUB',
        playerIdIn: sub.inPlayerId,
        playerIdOut: sub.outPlayerId,
        slotIndex: outgoingActive?.slotIndex ?? 0,
        positionName: outgoingActive?.preferredPosition ?? 'Unknown',
        timestamp,
        minuteOccurred: currentMinute,
        gameTimeMs,
      };
    });

    this.stateService.pushEvents(events);
    this.stateService.clearStagedSubs();
  }

  protected handleUnstageSub(playerId: string): void {
    this.stateService.unstageSub(playerId);
  }

  protected handleLiberoChange(event: any): void {
    const value = event.detail.value;
    this.stateService.pushEvent({
      type: 'LIBERO_CHANGED',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
      liberoId: value || '',
      payload: { liberoId: value || '' }
    });
    this.stateService.setLiberoId(value || null);
  }

  protected handleClearSubs(): void {
    this.stateService.clearStagedSubs();
  }

  protected handleAction(action: { type: string; playerId: string; payload?: any }): void {
    if (action.type === 'MOVE_TO_BENCH') {
      const activePlayer = this.stateService.activePlayers().find(p => p.id === action.playerId);
      this.stateService.pushEvent({
        type: 'SUB',
        playerIdOut: action.playerId,
        slotIndex: (activePlayer as any)?.slotIndex,
        timestamp: Date.now(),
        minuteOccurred: this.clockService.currentMinute(),
        gameTimeMs: this.clockService.elapsedMs(),
      });
      this.selectedPlayerId.set(null);
      this.actionPlayer.set(null);
      return;
    }

    const baseEvent = {
      type: action.type,
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    };

    let eventPayload: Record<string, any>;
    if (action.type === 'GOAL') {
      eventPayload = { scorerId: action.playerId };
    } else if (action.type === 'ASSIST') {
      eventPayload = { assistorId: action.playerId };
    } else if (action.type === 'KILL' || action.type === 'ACE') {
      eventPayload = { scorerId: action.playerId };
    } else {
      // YELLOW_CARD, RED_CARD, and any other player-centric events
      eventPayload = { playerId: action.playerId };
    }

    if (action.payload) {
      eventPayload = { ...eventPayload, ...action.payload };
    }

    this.stateService.pushEvent({ ...baseEvent, ...eventPayload });
    this.selectedPlayerId.set(null);
    this.actionPlayer.set(null);
  }

  protected handleBasketballShot(shot: ShotLoggedPayload): void {
    this.stateService.pushEvent({
      type: shot.type,
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
      playerId: shot.playerId,
      x: shot.x,
      y: shot.y,
      distanceFeet: shot.distanceFeet,
      assistorId: shot.assistorId,
    });
    this.selectedPlayerId.set(null);
    this.actionPlayer.set(null);
  }

  protected handleKeypadAction(action: KeypadActionPayload): void {
    const isScorerEvent = action.type === 'KILL' || action.type === 'ACE' || action.type === 'GOAL';
    this.stateService.pushEvent({
      type: action.type,
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
      playerId: action.playerId,
      ...(isScorerEvent ? { scorerId: action.playerId } : {}),
      ...(action.payload || {}),
    });
    this.selectedPlayerId.set(null);
    this.actionPlayer.set(null);
  }

  protected async openVolleyballFocusModal(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: VolleyballFocusModalComponent,
      componentProps: {
        currentConfig: this.volleyballFocus(),
        players: this.volleyballRosterPlayers(),
        currentSetNumber: this.stateService.currentPeriod(),
      },
    });

    await modal.present();
    const { data, role } = await modal.onDidDismiss<VolleyballFocusConfig>();
    if (role === 'confirm' && data) {
      this.setVolleyballFocus(data);
    }
  }

  protected async openVolleyballSetLineupModal(
    mode: 'next-set' | 'edit-current' = 'edit-current'
  ): Promise<void> {
    const targetSetNumber =
      mode === 'next-set'
        ? this.stateService.currentPeriod() + 1
        : this.stateService.currentPeriod();

    const modal = await this.modalCtrl.create({
      component: VolleyballSetLineupModalComponent,
      cssClass: 'vb-set-lineup-modal',
      componentProps: {
        setNumber: targetSetNumber,
        mode,
        rosterPlayers: this.volleyballRosterPlayers(),
        currentActivePlayers: this.stateService.activePlayers(),
        initialLineup: this.stateService.initialLineup(),
        currentLiberoId: this.stateService.liberoId(),
        positionTypes: this.team()?.sport?.positionTypes ?? [],
      },
    });

    await modal.present();
    const { data, role } = await modal.onDidDismiss<VolleyballSetLineupResult>();
    if (role !== 'confirm' || !data || !data.slots || data.slots.length === 0) {
      return;
    }

    if (mode === 'next-set') {
      await this.executeNextPeriod();
    }

    const now = Date.now() + 2;
    this.stateService.pushEvent({
      type: 'SET_LINEUP',
      timestamp: now,
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
      period: this.stateService.currentPeriod(),
      slots: data.slots,
      liberoId: data.liberoId,
      payload: {
        slots: data.slots,
        liberoId: data.liberoId,
      },
    });

    this.stateService.clearStagedSubs();
    this.selectedPlayerId.set(null);
    this.actionPlayer.set(null);
  }

  protected setVolleyballFocus(config: VolleyballFocusConfig): void {
    this.volleyballFocus.set(config);
    this.newSetFocusBannerPeriod.set(null);
    this.selectedPlayerId.set(null);
    this.actionPlayer.set(null);
    this.volleyballKeypad()?.clearArmedStat();

    const eId = this.eventId();
    if (eId && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`apex_vb_focus_${eId}`, JSON.stringify(config));
      } catch {
        // Ignore storage errors (e.g. private browsing)
      }
    }
  }

  protected dismissNewSetFocusBanner(): void {
    this.newSetFocusBannerPeriod.set(null);
  }

  private loadVolleyballFocus(eventId: string): void {
    if (typeof localStorage === 'undefined') {
      this.volleyballFocus.set(DEFAULT_VOLLEYBALL_FOCUS);
      return;
    }
    try {
      const raw = localStorage.getItem(`apex_vb_focus_${eventId}`);
      if (!raw) {
        this.volleyballFocus.set(DEFAULT_VOLLEYBALL_FOCUS);
        return;
      }
      const parsed = JSON.parse(raw) as Partial<VolleyballFocusConfig>;
      if (parsed && (parsed.mode === 'full' || parsed.mode === 'stats' || parsed.mode === 'single-player')) {
        this.volleyballFocus.set({
          mode: parsed.mode,
          sections: Array.isArray(parsed.sections) && parsed.sections.length > 0
            ? parsed.sections
            : [...ALL_VOLLEYBALL_SECTIONS],
          focusedPlayerId: typeof parsed.focusedPlayerId === 'string' ? parsed.focusedPlayerId : null,
        });
      } else {
        this.volleyballFocus.set(DEFAULT_VOLLEYBALL_FOCUS);
      }
    } catch {
      this.volleyballFocus.set(DEFAULT_VOLLEYBALL_FOCUS);
    }
  }

  protected handleVolleyballPlayerSelected(player: Player): void {
    const fulfilled = this.volleyballKeypad()?.fulfillArmedStat(player);
    if (!fulfilled) {
      if (this.selectedPlayerId() === player.id) {
        this.selectedPlayerId.set(null);
        this.actionPlayer.set(null);
      } else {
        this.selectedPlayerId.set(player.id);
        this.actionPlayer.set(null);
      }
    }
  }

  protected handleQuickLiberoSwap(swapData?: { backRowPlayerId?: string }): void {
    const targetPlayerId = swapData?.backRowPlayerId;
    const success = this.stateService.quickLiberoSwap(targetPlayerId);
    if (success) {
      this.selectedPlayerId.set(null);
      this.actionPlayer.set(null);
      void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {
        /* ignore haptics error */
      });
    }
  }

  protected handleBasketballPlayerSelected(player: Player): void {
    const fulfilled = this.rapidKeypad()?.fulfillArmedStat(player);
    if (!fulfilled) {
      if (this.selectedPlayerId() === player.id) {
        this.selectedPlayerId.set(null);
        this.actionPlayer.set(null);
      } else {
        this.selectedPlayerId.set(player.id);
      }
    }
  }

  protected async handleBasketballEmptySlotClicked(slotIndex: number): Promise<void> {
    const selId = this.selectedPlayerId();
    const benchPlayers = this.stateService.benchPlayers();
    const selectedBench = benchPlayers.find((p) => p.id === selId);

    // If coach already selected a bench player, sub them into this slot immediately
    if (selectedBench) {
      const sportName = this.team()?.sport?.name || 'Basketball';
      const posName = getPositionFromSlot(slotIndex, sportName);

      this.stateService.pushEvent({
        type: 'SUB',
        playerIdIn: selectedBench.id,
        slotIndex,
        position: posName,
        timestamp: Date.now(),
        minuteOccurred: this.clockService.currentMinute(),
        gameTimeMs: this.clockService.elapsedMs(),
      });
      this.selectedPlayerId.set(null);
      this.actionPlayer.set(null);
      return;
    }

    // Otherwise, present quick picker of available bench players
    if (benchPlayers.length === 0) {
      const alert = await this.alertCtrl.create({
        header: 'No Bench Players',
        message: 'No bench players are available to sub into the game.',
        buttons: ['OK'],
      });
      await alert.present();
      return;
    }

    const alert = await this.alertCtrl.create({
      header: 'Sub Player In',
      subHeader: 'Select a bench player for open spot',
      inputs: benchPlayers.map((p) => ({
        type: 'radio',
        label: `#${p.jerseyNumber ?? ''} ${formatPlayerFullName(p)} (${p.preferredPosition || 'Player'})`,
        value: p.id,
      })),
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Sub In',
          handler: (inPlayerId) => {
            if (inPlayerId) {
              const sportName = this.team()?.sport?.name || 'Basketball';
              const posName = getPositionFromSlot(slotIndex, sportName);

              this.stateService.pushEvent({
                type: 'SUB',
                playerIdIn: inPlayerId,
                slotIndex,
                position: posName,
                timestamp: Date.now(),
                minuteOccurred: this.clockService.currentMinute(),
                gameTimeMs: this.clockService.elapsedMs(),
              });
              this.selectedPlayerId.set(null);
              this.actionPlayer.set(null);
            }
          },
        },
      ],
    });
    await alert.present();
  }

  protected handleUndoAction(): void {
    this.stateService.undoLastEvent();
    void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {
      /* ignore haptics error */
    });
  }

  protected addOpponentBasketballScore(points: number): void {
    this.stateService.pushEvent({
      type: 'OPPONENT_SCORE',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
      points,
    });
  }

  protected addOpponentBasketballFoul(): void {
    this.stateService.pushEvent({
      type: 'OPPONENT_FOUL',
      timestamp: Date.now(),
      minuteOccurred: this.clockService.currentMinute(),
      gameTimeMs: this.clockService.elapsedMs(),
    });
  }

  protected callTeamBasketballTimeout(): void {
    this.stateService.callTeamTimeout(
      this.clockService.currentMinute(),
      this.clockService.elapsedMs()
    );
  }

  protected addOpponentBasketballTimeout(): void {
    this.stateService.callOpponentTimeout(
      this.clockService.currentMinute(),
      this.clockService.elapsedMs()
    );
  }

  protected toggleBoxScore(): void {
    this.isBoxScoreExpanded.update((v) => !v);
  }

  protected getPlayerMinutes(playerId: string): string {
    const totalSecs = this.playtimeService.playtimeMap()[playerId] || 0;
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  protected getHittingPct(kills = 0, hittingErrors = 0, hits = 0): string {
    const total = kills + hittingErrors + hits;
    if (total === 0) return '.000';
    const pct = (kills - hittingErrors) / total;
    if (pct < 0) {
      return pct.toFixed(3);
    }
    const fixed = pct.toFixed(3);
    return fixed.startsWith('0') ? fixed.substring(1) : fixed;
  }

  protected getPlayerShortName(player?: Player | null): string {
    if (!player) return '';
    const jersey = player.jerseyNumber !== null && player.jerseyNumber !== undefined ? `#${player.jerseyNumber} ` : '';
    if (player.lastName) {
      const firstInitial = player.firstName ? `, ${player.firstName.charAt(0)}.` : '';
      return `${jersey}${player.lastName}${firstInitial}`;
    }
    return `${jersey}${player.firstName}`;
  }

  protected getPassAverage(passCount = 0, passScoreSum = 0): string {
    if (passCount === 0) return '-';
    return (passScoreSum / passCount).toFixed(2);
  }

  protected async handleAddGuestPlayer(): Promise<void> {
    const tId = this.teamId();
    const eId = this.eventId();
    if (!tId || !eId) return;

    try {
      const currentLineup = await firstValueFrom(this.eventsService.getLineup(tId, eId));
      const currentIds = new Set(currentLineup.map((l) => l.playerId));

      const ev = this.event();
      const guestPromises: Promise<PlayerEntity[]>[] = [
        firstValueFrom(this.playersService.getGuestPlayers(tId)).catch(() => []),
      ];
      if (ev?.leagueId) {
        guestPromises.push(
          firstValueFrom(this.playersService.getGuestPlayersForLeague(tId, ev.leagueId)).catch(() => [])
        );
      }
      if (ev?.seasonId) {
        guestPromises.push(
          firstValueFrom(this.playersService.getGuestPlayersForSeason(tId, ev.seasonId)).catch(() => [])
        );
      }
      const guestResults = await Promise.all(guestPromises);
      const guestMap = new Map<string, PlayerEntity>();
      guestResults.flat().forEach((gp) => {
        if (gp && gp.isActive !== false) guestMap.set(gp.id, gp);
      });
      const allGuests = Array.from(guestMap.values());
      const selectableGuests = allGuests.filter((g) => !currentIds.has(g.id));

      if (selectableGuests.length > 0) {
        const alert = await this.alertCtrl.create({
          header: 'Add Guest Player',
          message: 'Select an existing guest player or create a new one:',
          inputs: [
            ...selectableGuests.map((g, index) => ({
              type: 'radio' as const,
              label: `${formatPlayerFullName(g)} (#${g.jerseyNumber ?? '?'})`,
              value: g.id,
              checked: index === 0,
            })),
          ],
          buttons: [
            { text: 'Cancel', role: 'cancel' },
            {
              text: 'New Guest Player',
              handler: () => {
                void this.promptCreateNewGuestPlayer(currentLineup);
              },
            },
            {
              text: 'Add Selected',
              handler: (selectedId) => {
                if (!selectedId) return false;
                const chosen = selectableGuests.find((g) => g.id === selectedId);
                if (chosen) {
                  void this.addGuestToLineup(chosen.id, currentLineup);
                }
                return true;
              },
            },
          ],
        });
        await alert.present();
      } else if (allGuests.length > 0) {
        const alert = await this.alertCtrl.create({
          header: 'Add Guest Player',
          message: 'All existing guest players are already in this game. Would you like to create a new guest player?',
          buttons: [
            { text: 'Cancel', role: 'cancel' },
            {
              text: 'New Guest Player',
              handler: () => {
                void this.promptCreateNewGuestPlayer(currentLineup);
              },
            },
          ],
        });
        await alert.present();
      } else {
        await this.promptCreateNewGuestPlayer(currentLineup);
      }
    } catch (err) {
      console.error('Failed to load guest options', err);
      await this.promptCreateNewGuestPlayer([]);
    }
  }

  private async promptCreateNewGuestPlayer(currentLineup: any[]): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Create New Guest Player',
      inputs: [
        { name: 'firstName', type: 'text', placeholder: 'First Name' },
        { name: 'lastName', type: 'text', placeholder: 'Last Name (optional)' },
        { name: 'jerseyNumber', type: 'number', placeholder: 'Jersey Number' }
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Add',
          handler: (data) => {
            if (!data.firstName?.trim() || !data.jerseyNumber) {
              return false;
            }
            void this.addGuestPlayer(data.firstName.trim(), (data.lastName || '').trim(), +data.jerseyNumber, currentLineup);
            return true;
          }
        }
      ]
    });
    await alert.present();
  }

  private async addGuestToLineup(guestId: string, currentLineup: any[]): Promise<void> {
    const tId = this.teamId();
    const eId = this.eventId();
    if (!tId || !eId) return;

    try {
      const newEntries = currentLineup.map((entry) => ({
        playerId: entry.playerId,
        positionName: entry.positionName || undefined,
        slotIndex: entry.slotIndex !== null ? entry.slotIndex : undefined,
        status: entry.status,
      }));

      newEntries.push({
        playerId: guestId,
        positionName: undefined,
        slotIndex: undefined,
        status: 'bench',
      });

      const updatedLineup = await firstValueFrom(
        this.eventsService.saveLineup(tId, eId, { entries: newEntries })
      );

      this.stateService.updateInitialLineup(updatedLineup as any);
    } catch (err) {
      console.error('Failed to add guest to lineup:', err);
    }
  }

  private async addGuestPlayer(firstName: string, lastName: string, jerseyNumber: number, currentLineup: any[]): Promise<void> {
    const tId = this.teamId();
    const eId = this.eventId();
    if (!tId || !eId) return;

    try {
      const guest = await firstValueFrom(
        this.playersService.addPlayer(tId, {
          firstName,
          lastName,
          jerseyNumber,
          isGuest: true,
        } as any)
      );

      await this.addGuestToLineup(guest.id, currentLineup);
    } catch (err) {
      console.error('Failed to add guest player:', err);
    }
  }

  protected async handleRemoveGuestPlayer(player: Player): Promise<void> {
    const tId = this.teamId();
    const eId = this.eventId();
    if (!tId || !eId) return;

    const alert = await this.alertCtrl.create({
      header: 'Remove Guest Player',
      message: `Remove guest player ${formatPlayerFullName(player)} (#${player.jerseyNumber ?? '?'}) completely from this game?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Remove',
          role: 'destructive',
          handler: async () => {
            if (this.selectedPlayerId() === player.id) {
              this.selectedPlayerId.set(null);
            }
            await firstValueFrom(
              this.attendanceService.removePlayerFromAttendance(tId, eId, player.id)
            ).catch(() => {
              /* ignore error */
            });
            const updatedLineup = await firstValueFrom(
              this.eventsService.getLineup(tId, eId)
            ).catch(() => []);
            this.stateService.updateInitialLineup(updatedLineup as any);
          },
        },
      ],
    });
    await alert.present();
  }
}

