import {
  Component,
  inject,
  signal,
  computed,
  OnInit,
  OnDestroy,
  Input,
  ViewChild,
  AfterViewInit,
  ElementRef,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonButton,
  IonIcon,
  ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  handRightOutline,
  starOutline,
  closeCircleOutline,
  flashOutline,
  arrowForwardOutline,
  alertCircleOutline,
  trashOutline,
  checkmarkCircleOutline,
  closeOutline,
  informationCircleOutline,
  optionsOutline,
} from 'ionicons/icons';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import {
  EventsService,
  PlayersService,
  PlayerEntity,
} from '@apex-team/client/data-access/team';
import { SocketService } from '@apex-team/client/data-access/socket';
import { Player, formatPlayerFullName } from '@apex-team/shared/util/models';
import {
  VolleyballStatPadComponent,
  KeypadActionPayload,
  LockedPlayerStatSummary,
  VolleyballFocusModalComponent,
  VolleyballFocusConfig,
  VolleyballStatSection,
  PLAYER_VOLLEYBALL_SECTIONS,
  VOLLEYBALL_STAT_SECTION_OPTIONS,
} from '@apex-team/client/feature/game-console';
import { firstValueFrom } from 'rxjs';

const DEFAULT_PRACTICE_FOCUS: VolleyballFocusConfig = {
  mode: 'full',
  sections: [...PLAYER_VOLLEYBALL_SECTIONS],
  focusedPlayerId: null,
};

@Component({
  selector: 'app-practice-stats-tab',
  standalone: true,
  imports: [CommonModule, IonButton, IonIcon, VolleyballStatPadComponent],
  templateUrl: './practice-stats-tab.html',
  styleUrl: './practice-stats-tab.scss',
})
export class PracticeStatsTab implements OnInit, OnDestroy, AfterViewInit {
  @Input({ required: true }) teamId!: string;
  @Input({ required: true }) eventId!: string;

  @ViewChild('toastContainer') toastContainerEl?: ElementRef<HTMLDivElement>;
  protected volleyballKeypad = viewChild<VolleyballStatPadComponent>('volleyballKeypad');

  private readonly eventsService = inject(EventsService);
  private readonly playersService = inject(PlayersService);
  private readonly socketService = inject(SocketService);
  private readonly modalCtrl = inject(ModalController);

  protected players = signal<PlayerEntity[]>([]);
  protected selectedPlayerId = signal<string | null>(null);
  protected events = signal<any[]>([]);
  protected focusConfig = signal<VolleyballFocusConfig>(DEFAULT_PRACTICE_FOCUS);
  protected toasts = signal<{
    id: string;
    message: string;
    subMessage?: string;
    category: 'success' | 'error' | 'attempt' | 'info' | 'delete';
    type: string;
    isLeaving?: boolean;
  }[]>([]);

  protected selectedPlayer = computed<Player | null>(() => {
    const id = this.selectedPlayerId();
    if (!id) return null;
    return this.players().find((p) => p.id === id) || null;
  });

  protected focusedPlayer = computed<Player | null>(() => {
    const cfg = this.focusConfig();
    if (cfg.mode !== 'single-player' || !cfg.focusedPlayerId) return null;
    return this.players().find((p) => p.id === cfg.focusedPlayerId) || null;
  });

  protected isSinglePlayerFocus = computed(
    () => this.focusConfig().mode === 'single-player' && !!this.focusedPlayer()
  );

  protected isStatFocus = computed(() => this.focusConfig().mode === 'stats');

  protected isFocusActive = computed(() => this.isSinglePlayerFocus() || this.isStatFocus());

  protected visibleSections = computed<VolleyballStatSection[]>(() => {
    const cfg = this.focusConfig();
    if (cfg.mode === 'full') return PLAYER_VOLLEYBALL_SECTIONS;
    return cfg.sections.filter((s) => s !== 'match-controls');
  });

  protected focusSummary = computed<string>(() => {
    const cfg = this.focusConfig();
    if (cfg.mode === 'full') return 'Full Console';
    if (cfg.mode === 'single-player') {
      const p = this.focusedPlayer();
      if (!p) return 'Single Player';
      const num = p.jerseyNumber !== null && p.jerseyNumber !== undefined ? `#${p.jerseyNumber} ` : '';
      return `${num}${formatPlayerFullName(p)}`;
    }
    const labels = cfg.sections
      .filter((s) => s !== 'match-controls')
      .map((id) => VOLLEYBALL_STAT_SECTION_OPTIONS.find((opt) => opt.id === id)?.shortLabel)
      .filter((l): l is string => !!l);
    if (labels.length <= 2) {
      return labels.join(' & ') || 'Stat Focus';
    }
    return `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`;
  });

  // Computed sorted list of active events (newest first)
  protected sortedEvents = computed(() => {
    return [...this.events()]
      .filter((e) => e.status !== 'deleted')
      .sort((a, b) => {
        const timeA = new Date(a.createdAt || a.timestamp || 0).getTime();
        const timeB = new Date(b.createdAt || b.timestamp || 0).getTime();
        return timeB - timeA;
      });
  });

  // Calculate box score statistics for each player
  protected playerStats = computed(() => {
    const rawEvents = this.events().filter((e) => e.status !== 'deleted');
    const stats: Record<
      string,
      {
        kills: number;
        hits: number;
        hittingErrors: number;
        setAttempts: number;
        setAssists: number;
        setErrors: number;
        passCount: number;
        passScoreSum: number;
        overpasses: number;
        aces: number;
        serviceErrors: number;
        serveAttempts: number;
        blocks: number;
        blockAssists: number;
        blockTouches: number;
        digs: number;
      }
    > = {};

    rawEvents.forEach((e) => {
      const payload = e.payload || {};
      const pid =
        e.playerId ||
        payload.playerId ||
        payload.scorerId ||
        payload.assistorId ||
        e.scorerId ||
        e.assistorId;
      if (!pid) return;

      if (!stats[pid]) {
        stats[pid] = {
          kills: 0,
          hits: 0,
          hittingErrors: 0,
          setAttempts: 0,
          setAssists: 0,
          setErrors: 0,
          passCount: 0,
          passScoreSum: 0,
          overpasses: 0,
          aces: 0,
          serviceErrors: 0,
          serveAttempts: 0,
          blocks: 0,
          blockAssists: 0,
          blockTouches: 0,
          digs: 0,
        };
      }

      const type = e.eventType || e.type;
      if (type === 'KILL') {
        stats[pid].kills++;
      } else if (type === 'HITTING_ERROR') {
        stats[pid].hittingErrors++;
      } else if (type === 'HIT') {
        stats[pid].hits++;
      } else if (type === 'SET_ATTEMPT') {
        stats[pid].setAttempts++;
      } else if (type === 'SET_ASSIST') {
        stats[pid].setAssists++;
      } else if (type === 'SET_ERROR') {
        stats[pid].setErrors++;
      } else if (type === 'SERVE_RECEIVE') {
        stats[pid].passCount++;
        const score = payload.score ?? e.score ?? 0;
        stats[pid].passScoreSum += score;
        if (payload.isOverpass || e.isOverpass) {
          stats[pid].overpasses++;
        }
      } else if (type === 'SERVE_ATTEMPT') {
        stats[pid].serveAttempts++;
      } else if (type === 'ACE') {
        stats[pid].aces++;
      } else if (type === 'SERVICE_ERROR') {
        stats[pid].serviceErrors++;
      } else if (type === 'BLOCK') {
        stats[pid].blocks++;
      } else if (type === 'BLOCK_ASSIST') {
        stats[pid].blockAssists++;
      } else if (type === 'BLOCK_TOUCH') {
        stats[pid].blockTouches++;
      } else if (type === 'DIG') {
        stats[pid].digs++;
      }
    });

    return stats;
  });

  protected focusedPlayerStats = computed<LockedPlayerStatSummary | null>(() => {
    const player = this.focusedPlayer();
    if (!player) return null;
    const ps = this.playerStats()[player.id];
    const passCount = ps?.passCount || 0;
    const passScoreSum = ps?.passScoreSum || 0;
    return {
      kills: ps?.kills || 0,
      aces: ps?.aces || 0,
      blocks: ps?.blocks || 0,
      blockAssists: ps?.blockAssists || 0,
      digs: ps?.digs || 0,
      assists: ps?.setAssists || 0,
      passAvg: passCount > 0 ? (passScoreSum / passCount).toFixed(2) : '-',
    };
  });

  constructor() {
    addIcons({
      handRightOutline,
      starOutline,
      closeCircleOutline,
      flashOutline,
      arrowForwardOutline,
      alertCircleOutline,
      trashOutline,
      checkmarkCircleOutline,
      closeOutline,
      informationCircleOutline,
      optionsOutline,
    });
  }

  ngAfterViewInit() {
    if (this.toastContainerEl) {
      const ionApp = document.querySelector('ion-app') || document.body;
      ionApp.appendChild(this.toastContainerEl.nativeElement);
    }
  }

  ngOnInit() {
    this.loadSavedFocus();
    this.loadPlayers();
    this.loadEvents();

    const addRemoteEvent = (gameEvent: any) => {
      if (gameEvent?.eventId === this.eventId) {
        this.events.update((list) =>
          list.some((e) => e.id === gameEvent.id) ? list : [...list, gameEvent]
        );
      }
    };

    const removeRemoteEvent = (data: any) => {
      if (data?.eventId === this.eventId) {
        this.events.update((list) =>
          list.filter((e) => e.id !== data.id && e.id !== data.gameEventId)
        );
      }
    };

    this.socketService.onEvent('gameEventCreated', addRemoteEvent);
    this.socketService.onEvent('gameEventLogged', addRemoteEvent);
    this.socketService.onEvent('gameEventDeleted', removeRemoteEvent);
    this.socketService.onEvent('gameEventRemoved', removeRemoteEvent);
  }

  ngOnDestroy() {
    this.socketService.offEvent('gameEventCreated');
    this.socketService.offEvent('gameEventLogged');
    this.socketService.offEvent('gameEventDeleted');
    this.socketService.offEvent('gameEventRemoved');

    if (this.toastContainerEl) {
      const el = this.toastContainerEl.nativeElement;
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }
  }

  protected async openFocusModal(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: VolleyballFocusModalComponent,
      componentProps: {
        currentConfig: this.focusConfig(),
        players: this.players(),
        isPractice: true,
      },
    });

    await modal.present();
    const { data, role } = await modal.onDidDismiss<VolleyballFocusConfig>();
    if (role === 'confirm' && data) {
      this.setFocusConfig(data);
    }
  }

  protected setFocusConfig(config: VolleyballFocusConfig): void {
    this.focusConfig.set(config);
    this.selectedPlayerId.set(null);
    this.volleyballKeypad()?.clearArmedStat();

    if (this.eventId && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`apex_vb_practice_focus_${this.eventId}`, JSON.stringify(config));
      } catch {
        // Ignore storage errors
      }
    }
  }

  private loadSavedFocus(): void {
    if (!this.eventId || typeof localStorage === 'undefined') {
      this.focusConfig.set(DEFAULT_PRACTICE_FOCUS);
      return;
    }
    try {
      const raw = localStorage.getItem(`apex_vb_practice_focus_${this.eventId}`);
      if (!raw) {
        this.focusConfig.set(DEFAULT_PRACTICE_FOCUS);
        return;
      }
      const parsed = JSON.parse(raw) as Partial<VolleyballFocusConfig>;
      if (parsed && (parsed.mode === 'full' || parsed.mode === 'stats' || parsed.mode === 'single-player')) {
        const cleaned = Array.isArray(parsed.sections)
          ? parsed.sections.filter((s) => s !== 'match-controls')
          : [];
        this.focusConfig.set({
          mode: parsed.mode,
          sections: cleaned.length > 0 ? cleaned : [...PLAYER_VOLLEYBALL_SECTIONS],
          focusedPlayerId: typeof parsed.focusedPlayerId === 'string' ? parsed.focusedPlayerId : null,
        });
      }
    } catch {
      this.focusConfig.set(DEFAULT_PRACTICE_FOCUS);
    }
  }

  private loadPlayers() {
    this.eventsService.getEvent(this.teamId, this.eventId).subscribe((event) => {
      const players$ = event?.seasonId
        ? this.playersService.getPlayersForSeason(this.teamId, event.seasonId)
        : this.playersService.getPlayers(this.teamId);

      players$.subscribe((list) => {
        const sorted = [...list]
          .filter((p) => p.isActive !== false)
          .sort((a, b) => {
            const numA = a.jerseyNumber ?? Number.POSITIVE_INFINITY;
            const numB = b.jerseyNumber ?? Number.POSITIVE_INFINITY;
            if (numA !== numB) return numA - numB;
            return formatPlayerFullName(a).localeCompare(formatPlayerFullName(b));
          });
        this.players.set(sorted);
      });
    });
  }

  private loadEvents() {
    this.eventsService.getGameEvents(this.teamId, this.eventId).subscribe((list) => {
      this.events.set(list);
    });
  }

  protected handlePlayerCardClick(player: PlayerEntity): void {
    const fulfilled = this.volleyballKeypad()?.fulfillArmedStat(player);
    if (!fulfilled) {
      this.selectedPlayerId.set(this.selectedPlayerId() === player.id ? null : player.id);
    }
  }

  protected handleKeypadAction(action: KeypadActionPayload): void {
    void this.logActionForPlayer(action.playerId, action.type, action.payload || {});
  }

  protected async undoLastEvent(): Promise<void> {
    const latest = this.sortedEvents()[0];
    if (!latest?.id) return;
    await this.deletePracticeEvent(latest.id);
  }

  private getCategory(type: string, score?: number): 'success' | 'error' | 'attempt' | 'info' | 'delete' {
    if (type === 'SERVE_RECEIVE' && score !== undefined) {
      if (score >= 2) return 'success';
      if (score === 1) return 'attempt';
      return 'error';
    }

    switch (type) {
      case 'KILL':
      case 'ACE':
      case 'SET_ASSIST':
      case 'BLOCK':
      case 'BLOCK_ASSIST':
      case 'DIG':
        return 'success';
      case 'HITTING_ERROR':
      case 'SERVICE_ERROR':
      case 'SET_ERROR':
        return 'error';
      case 'HIT':
      case 'SERVE_ATTEMPT':
      case 'SET_ATTEMPT':
      case 'BLOCK_TOUCH':
        return 'attempt';
      default:
        return 'info';
    }
  }

  private async triggerVibration(category: 'success' | 'error' | 'attempt' | 'info' | 'delete') {
    try {
      switch (category) {
        case 'success':
          await Haptics.impact({ style: ImpactStyle.Medium });
          break;
        case 'error':
          await Haptics.vibrate({ duration: 150 });
          break;
        case 'attempt':
          await Haptics.impact({ style: ImpactStyle.Light });
          break;
        case 'delete':
          await Haptics.impact({ style: ImpactStyle.Heavy });
          break;
        default:
          await Haptics.impact({ style: ImpactStyle.Light });
          break;
      }
    } catch {
      if (navigator.vibrate) {
        try {
          switch (category) {
            case 'success':
              navigator.vibrate(80);
              break;
            case 'error':
              navigator.vibrate([100, 50, 100]);
              break;
            case 'delete':
              navigator.vibrate(150);
              break;
            default:
              navigator.vibrate(40);
              break;
          }
        } catch {
          // ignore
        }
      }
    }
  }

  protected showToast(
    message: string,
    subMessage: string,
    category: 'success' | 'error' | 'attempt' | 'info' | 'delete',
    type: string
  ) {
    const id = Math.random().toString(36).substring(2, 9);

    this.toasts.update((current) => {
      const next = [...current, { id, message, subMessage, category, type }];
      if (next.length > 3) {
        next[0].isLeaving = true;
      }
      return next;
    });

    setTimeout(() => {
      this.dismissToast(id);
    }, 2800);
  }

  protected dismissToast(id: string) {
    this.toasts.update((current) =>
      current.map((t) => (t.id === id ? { ...t, isLeaving: true } : t))
    );
    setTimeout(() => {
      this.toasts.update((current) => current.filter((t) => t.id !== id));
    }, 250);
  }

  protected async logActionForPlayer(
    playerId: string,
    type: string,
    payloadExtra: Record<string, any> = {}
  ) {
    if (!playerId) return;

    let payload: Record<string, any> = { playerId };
    if (type === 'KILL' || type === 'ACE') {
      payload = { playerId, scorerId: playerId };
    }
    payload = { ...payload, ...payloadExtra };

    try {
      const created = await firstValueFrom(
        this.eventsService.logGameEvent(this.teamId, this.eventId, {
          eventType: type,
          payload,
        })
      );
      if (!this.events().some((e) => e.id === created.id)) {
        this.events.update((list) => [...list, created]);
      }

      // Generate Toast and Vibration feedback
      const category = this.getCategory(type, payloadExtra['score']);
      const playerName = this.getPlayerNameById(playerId);
      const actionName = this.getEventLabel(created);

      this.showToast(playerName, `Logged: ${actionName}`, category, type);
      void this.triggerVibration(category);
    } catch (e) {
      console.error('Failed to log practice action:', e);
    }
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

  protected getPassAverage(passCount = 0, passScoreSum = 0): string {
    if (passCount === 0) return '-';
    return (passScoreSum / passCount).toFixed(2);
  }

  protected getCardPlayerName(player: PlayerEntity): string {
    if (player.lastName) {
      return `${player.firstName ? player.firstName.charAt(0) + '.' : ''} ${player.lastName}`.trim();
    }
    return player.firstName || 'Player';
  }

  protected getPlayerShortName(player: PlayerEntity): string {
    const jersey =
      player.jerseyNumber !== null && player.jerseyNumber !== undefined
        ? `#${player.jerseyNumber} `
        : '';
    if (player.lastName) {
      const firstInitial = player.firstName ? `, ${player.firstName.charAt(0)}.` : '';
      return `${jersey}${player.lastName}${firstInitial}`;
    }
    return `${jersey}${player.firstName}`;
  }

  protected getPlayerNameById(playerId: string | null | undefined): string {
    if (!playerId) return 'Unknown Player';
    const player = this.players().find((p) => p.id === playerId);
    if (!player) return 'Unknown Player';
    return this.getPlayerShortName(player);
  }

  protected getEventLabel(e: any): string {
    const type = e.eventType || e.type;
    const payload = e.payload || {};
    switch (type) {
      case 'KILL':
        return 'Kill';
      case 'HIT':
        return 'Hitting Attempt';
      case 'HITTING_ERROR':
        return 'Hitting Error';
      case 'SET_ATTEMPT':
        return 'Setting Attempt';
      case 'SET_ASSIST':
        return 'Setting Assist';
      case 'SET_ERROR':
        return 'Setting Error';
      case 'SERVE_RECEIVE':
        if (payload.isOverpass || e.isOverpass) return 'Overpass';
        return `Pass (Score: ${payload.score ?? e.score ?? 0})`;
      case 'SERVE_ATTEMPT':
        return 'Serve Attempt';
      case 'ACE':
        return 'Ace';
      case 'SERVICE_ERROR':
        return 'Service Error';
      case 'BLOCK':
        return 'Solo Block';
      case 'BLOCK_ASSIST':
        return 'Block Assist';
      case 'BLOCK_TOUCH':
        return 'Block Touch';
      case 'DIG':
        return 'Dig';
      default:
        return type || 'Action';
    }
  }

  protected async deletePracticeEvent(gameEventId: string): Promise<void> {
    const eventToDelete = this.events().find((e) => e.id === gameEventId);
    try {
      await firstValueFrom(
        this.eventsService.deleteGameEvent(this.teamId, this.eventId, gameEventId)
      );
      this.events.update((list) => list.filter((e) => e.id !== gameEventId));

      if (eventToDelete) {
        const type = eventToDelete.eventType || eventToDelete.type;
        const playerId =
          eventToDelete.playerId ||
          eventToDelete.payload?.playerId ||
          eventToDelete.payload?.scorerId ||
          eventToDelete.scorerId;
        const playerName = this.getPlayerNameById(playerId);
        const actionLabel = this.getEventLabel(eventToDelete);

        this.showToast('Undone / Deleted', `${playerName} - ${actionLabel}`, 'delete', type);
        void this.triggerVibration('delete');
      }
    } catch (e) {
      console.error('Failed to delete practice event:', e);
    }
  }
}
