import { Injectable, signal, computed } from '@angular/core';
import {
  Player,
  LineupEntry,
  StagedSub,
  getPositionFromSlot,
  getDefaultSlots,
  getVolleyballPointWinner,
  getVolleyballSetWinner,
  getBasketballPointDelta,
  getSoccerGoalDelta,
} from '@apex-team/shared/util/models';

export interface GameEvent {
  id?: string;
  type: string;
  playerId?: string;
  playerIdIn?: string;
  playerIdOut?: string;
  playerIdA?: string;
  playerIdB?: string;
  slotIndex?: number;
  slotIndexA?: number;
  slotIndexB?: number;
  position?: string;
  minuteOccurred: number;
  gameTimeMs?: number;
  timestamp: number;
  synced?: boolean;
  status?: 'active' | 'deleted';
  syncFailed?: boolean;
  [key: string]: any;
}

export interface RotationConfig {
  enabled: boolean;
  intervalMinutes: number;
  mode: 'PURE' | 'POSITION' | 'CONSTRAINT';
  minBenchMinutes?: number;
  maxFieldMinutes?: number;
}

export interface BasketballPeriodScore {
  period: number;
  label: string;
  teamScore: number;
  opponentScore: number;
  teamCumulative: number;
  opponentCumulative: number;
}

export interface BasketballBoxScorePlayer {
  playerId: string;
  player?: Player;
  playerName: string;
  jerseyNumber: string | number;
  position: string;
  status: 'starting' | 'bench';
  points: number;
  fgMade: number;
  fgAttempted: number;
  fgPct: string;
  fg3Made: number;
  fg3Attempted: number;
  fg3Pct: string;
  ftMade: number;
  ftAttempted: number;
  ftPct: string;
  reboundsOffensive: number;
  reboundsDefensive: number;
  reboundsTotal: number;
  assists: number;
  steals: number;
  blocks: number;
  turnovers: number;
  fouls: number;
  foulTrouble: boolean;
  fouledOut: boolean;
  plusMinus: number;
  plusMinusFormatted: string;
}

const NON_UNDOABLE_EVENT_TYPES = new Set(['PERIOD_START', 'CLOCK_START', 'CLOCK_STOP']);

@Injectable({
  providedIn: 'root',
})
export class LiveGameStateService {
  private _events = signal<GameEvent[]>([]);
  private _eventId = signal<string | null>(null);
  private _teamId = signal<string | null>(null);
  private _teamName = signal<string>('Apex Team');
  private _opponentName = signal<string>('Opponent');
  private _initialLineup = signal<LineupEntry[]>([]);
  private _playersOnField = signal<number>(11);
  private _currentPeriod = signal<number>(1);
  private _status = signal<'scheduled' | 'in_progress' | 'completed' | 'abandoned_weather'>('in_progress');
  private _stagedSubs = signal<StagedSub[]>([]);
  private _lastIntervalTriggered = signal<number>(0);
  private _rotationConfig = signal<RotationConfig>({
    enabled: false,
    intervalMinutes: 8,
    mode: 'PURE',
  });
  private _sportName = signal<string | null>(null);
  private _bestOfSets = signal<number>(5);
  private _setScoreGoal = signal<number>(25);
  private _winByTwo = signal<boolean>(true);
  private _pointCap = signal<number | null>(null);
  private _decidingSetScoreGoal = signal<number>(15);
  private _decidingSetPointCap = signal<number | null>(null);

  public readonly bestOfSets = this._bestOfSets.asReadonly();
  public readonly setScoreGoal = this._setScoreGoal.asReadonly();
  public readonly winByTwo = this._winByTwo.asReadonly();
  public readonly pointCap = this._pointCap.asReadonly();
  public readonly decidingSetScoreGoal = this._decidingSetScoreGoal.asReadonly();
  public readonly decidingSetPointCap = this._decidingSetPointCap.asReadonly();

  public readonly events = this._events.asReadonly();
  public readonly eventId = this._eventId.asReadonly();
  public readonly teamId = this._teamId.asReadonly();
  public readonly teamName = this._teamName.asReadonly();
  public readonly opponentName = this._opponentName.asReadonly();
  public readonly initialLineup = this._initialLineup.asReadonly();
  public readonly players = computed(() => this._initialLineup().map((e) => e.player));
  public readonly playersOnField = this._playersOnField.asReadonly();
  public readonly currentPeriod = this._currentPeriod.asReadonly();
  public readonly status = this._status.asReadonly();
  public readonly stagedSubs = this._stagedSubs.asReadonly();
  public readonly lastIntervalTriggered = this._lastIntervalTriggered.asReadonly();
  public readonly rotationConfig = this._rotationConfig.asReadonly();
  public readonly sportName = this._sportName.asReadonly();
  private _regulationPeriodCount = signal<number>(4);
  public readonly regulationPeriodCount = this._regulationPeriodCount.asReadonly();
  private _regulationPeriodLengthMinutes = signal<number>(8);
  public readonly regulationPeriodLengthMinutes = this._regulationPeriodLengthMinutes.asReadonly();
  private _overtimePeriodLengthMinutes = signal<number>(4);
  public readonly overtimePeriodLengthMinutes = this._overtimePeriodLengthMinutes.asReadonly();
  private _periodLengths = signal<Record<number, number>>({});
  public readonly periodLengths = this._periodLengths.asReadonly();

  public readonly periodLengthMinutes = computed(() => {
    const period = this._currentPeriod();
    const custom = this._periodLengths()[period];
    if (custom !== undefined) {
      return custom;
    }
    if (period > this._regulationPeriodCount()) {
      return this._overtimePeriodLengthMinutes();
    }
    return this._regulationPeriodLengthMinutes();
  });

  public readonly isOvertime = computed(() => {
    return this._currentPeriod() > this._regulationPeriodCount();
  });

  public readonly overtimeNumber = computed(() => {
    return Math.max(0, this._currentPeriod() - this._regulationPeriodCount());
  });
  private _foulLimit = signal<number>(5);
  private _bonusThreshold = signal<number>(5);
  private _doubleBonusThreshold = signal<number>(10);
  private _timeoutsLimit = signal<number>(5);

  public readonly foulLimit = this._foulLimit.asReadonly();
  public readonly bonusThreshold = this._bonusThreshold.asReadonly();
  public readonly doubleBonusThreshold = this._doubleBonusThreshold.asReadonly();
  public readonly timeoutsLimit = this._timeoutsLimit.asReadonly();
  public readonly canUndo = computed(() =>
    this._events().some((e) => e.status !== 'deleted' && !NON_UNDOABLE_EVENT_TYPES.has(e.type))
  );

  public readonly basketballFouls = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const currentPeriod = this._currentPeriod();
    const periodEvents = events.filter((e) => (e['period'] ?? 1) === currentPeriod);

    const teamFouls = periodEvents.filter((e) => e.type === 'FOUL').length;
    const opponentFouls = periodEvents.filter((e) => e.type === 'OPPONENT_FOUL').length;
    const threshold = this._bonusThreshold();
    const doubleThreshold = this._doubleBonusThreshold();

    const inBonus = teamFouls >= threshold;
    const inDoubleBonus = teamFouls >= doubleThreshold;
    const bonusState: 'NONE' | 'BONUS' | 'DOUBLE_BONUS' = inDoubleBonus
      ? 'DOUBLE_BONUS'
      : inBonus
      ? 'BONUS'
      : 'NONE';

    const opponentInBonus = opponentFouls >= threshold;
    const opponentInDoubleBonus = opponentFouls >= doubleThreshold;
    const opponentBonusState: 'NONE' | 'BONUS' | 'DOUBLE_BONUS' = opponentInDoubleBonus
      ? 'DOUBLE_BONUS'
      : opponentInBonus
      ? 'BONUS'
      : 'NONE';

    return {
      teamFouls,
      opponentFouls,
      inBonus,
      inDoubleBonus,
      bonusState,
      opponentInBonus,
      opponentInDoubleBonus,
      opponentBonusState,
    };
  });

  public readonly basketballTimeouts = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const teamUsed = events.filter(
      (e) =>
        e.type === 'TIMEOUT' &&
        (e['payload']?.team === 'us' || e['team'] === 'us' || (!e['payload']?.team && !e['team']))
    ).length;
    const opponentUsed = events.filter(
      (e) =>
        e.type === 'OPPONENT_TIMEOUT' ||
        (e.type === 'TIMEOUT' && (e['payload']?.team === 'opponent' || e['team'] === 'opponent'))
    ).length;
    const limit = this._timeoutsLimit();
    return {
      teamUsed,
      opponentUsed,
      teamRemaining: Math.max(0, limit - teamUsed),
      opponentRemaining: Math.max(0, limit - opponentUsed),
      limit,
    };
  });

  public readonly basketballPeriodScores = computed<BasketballPeriodScore[]>(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const currentPeriod = this._currentPeriod();

    const regCount = this._regulationPeriodCount();
    let maxPeriod = Math.max(regCount, currentPeriod);
    events.forEach((e) => {
      const p = e['period'] ?? e['payload']?.period;
      if (p && p > maxPeriod) maxPeriod = p;
    });

    const periodScores: BasketballPeriodScore[] = [];
    let teamRunning = 0;
    let opponentRunning = 0;

    for (let p = 1; p <= maxPeriod; p++) {
      const periodEvents = events.filter((e) => (e['period'] ?? 1) === p);
      let teamPts = 0;
      let oppPts = 0;

      periodEvents.forEach((e) => {
        const delta = getBasketballPointDelta(e);
        teamPts += delta.team;
        oppPts += delta.opponent;
      });

      teamRunning += teamPts;
      opponentRunning += oppPts;

      const label = p <= regCount ? (regCount === 2 ? `H${p}` : `Q${p}`) : `OT${p - regCount}`;

      periodScores.push({
        period: p,
        label,
        teamScore: teamPts,
        opponentScore: oppPts,
        teamCumulative: teamRunning,
        opponentCumulative: opponentRunning,
      });
    }

    return periodScores;
  });

  public readonly basketballPlusMinus = computed<Record<string, number>>(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const lineup = this._initialLineup();
    const plusMinus: Record<string, number> = {};

    lineup.forEach((e) => {
      plusMinus[e.playerId] = 0;
    });

    const onCourt = new Set<string>();
    lineup.forEach((e) => {
      if (e.status === 'starting') {
        onCourt.add(e.playerId);
      }
    });

    // Sort events chronologically to guarantee correct order of substitutions and points
    const sortedEvents = [...events].sort((a, b) => {
      const timeA = a['gameTimeMs'] ?? (a.minuteOccurred ? a.minuteOccurred * 60000 : 0);
      const timeB = b['gameTimeMs'] ?? (b.minuteOccurred ? b.minuteOccurred * 60000 : 0);
      if (Math.abs(timeA - timeB) > 10) {
        return timeA - timeB;
      }
      return (a.timestamp || 0) - (b.timestamp || 0);
    });

    sortedEvents.forEach((e) => {
      const type = e.type || e['eventType'];
      const payload = e['payload'] || {};
      if (type === 'SUB') {
        const outId = e.playerIdOut || e['outPlayerId'] || payload.outPlayerId || payload.playerIdOut;
        const inId = e.playerIdIn || e['inPlayerId'] || payload.inPlayerId || payload.playerIdIn;
        if (outId) onCourt.delete(outId);
        if (inId) onCourt.add(inId);
      } else if (type === 'MADE_1PT') {
        onCourt.forEach((id) => {
          plusMinus[id] = (plusMinus[id] || 0) + 1;
        });
      } else if (type === 'MADE_2PT') {
        onCourt.forEach((id) => {
          plusMinus[id] = (plusMinus[id] || 0) + 2;
        });
      } else if (type === 'MADE_3PT') {
        onCourt.forEach((id) => {
          plusMinus[id] = (plusMinus[id] || 0) + 3;
        });
      } else if (type === 'OPPONENT_SCORE') {
        const pts = Number(e['points'] ?? payload.points ?? 2);
        onCourt.forEach((id) => {
          plusMinus[id] = (plusMinus[id] || 0) - pts;
        });
      }
    });

    return plusMinus;
  });

  public readonly basketballBoxScore = computed<BasketballBoxScorePlayer[]>(() => {
    const stats = this.playerStats();
    const pmMap = this.basketballPlusMinus();
    const lineup = this._initialLineup();
    if (this._sportName() !== 'Basketball') return [];

    return lineup.map((entry) => {
      const p = entry.player;
      const s = stats[p.id] || ({} as any);
      const pm = pmMap[p.id] ?? s.plusMinus ?? 0;
      return {
        playerId: p.id,
        player: p,
        playerName: `${p.firstName} ${p.lastName}`,
        jerseyNumber: p.jerseyNumber ?? '-',
        position: entry.positionName || p.preferredPosition || 'Player',
        status: entry.status,
        points: s.points ?? 0,
        fgMade: s.fgMade ?? 0,
        fgAttempted: s.fgAttempted ?? 0,
        fgPct: s.fgPct ?? '0.0%',
        fg3Made: s.fg3Made ?? 0,
        fg3Attempted: s.fg3Attempted ?? 0,
        fg3Pct: s.fg3Pct ?? '0.0%',
        ftMade: s.ftMade ?? 0,
        ftAttempted: s.ftAttempted ?? 0,
        ftPct: s.ftPct ?? '0.0%',
        reboundsOffensive: s.reboundsOffensive ?? 0,
        reboundsDefensive: s.reboundsDefensive ?? 0,
        reboundsTotal: s.reboundsTotal ?? 0,
        assists: s.assists ?? 0,
        steals: s.steals ?? 0,
        blocks: s.blocks ?? 0,
        turnovers: s.turnovers ?? 0,
        fouls: s.fouls ?? 0,
        foulTrouble: !!s.foulTrouble,
        fouledOut: !!s.fouledOut,
        plusMinus: pm,
        plusMinusFormatted: pm > 0 ? `+${pm}` : `${pm}`,
      };
    });
  });

  public readonly basketballShots = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const lineup = this._initialLineup();
    const isBasketball = this._sportName() === 'Basketball';
    if (!isBasketball) return [];

    const shotTypes = new Set([
      'MADE_1PT',
      'MISSED_1PT',
      'MADE_2PT',
      'MISSED_2PT',
      'MADE_3PT',
      'MISSED_3PT',
    ]);

    return events
      .filter((e) => shotTypes.has(e.type))
      .map((e) => {
        const pid = (e.playerId || e['scorerId'] || e['payload']?.playerId) as string;
        const playerEntry = lineup.find((l) => l.playerId === pid);
        return {
          id: e.id,
          type: e.type as any,
          playerId: pid,
          playerName: playerEntry?.player ? `${playerEntry.player.firstName} ${playerEntry.player.lastName}` : undefined,
          playerJersey: playerEntry?.player?.jerseyNumber,
          x: e['x'] ?? e['payload']?.x,
          y: e['y'] ?? e['payload']?.y,
          distanceFeet: e['distanceFeet'] ?? e['payload']?.distanceFeet,
          minuteOccurred: e.minuteOccurred,
          period: e['period'] ?? 1,
        };
      });
  });

  public readonly isSportReady = computed(() => this._sportName() !== null);

  public readonly runningBoxScore = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const isVolleyball = this._sportName() === 'Volleyball';

    if (!isVolleyball) return [];

    const currentPeriod = this._currentPeriod();
    const boxScore = [];

    for (let p = 1; p <= currentPeriod; p++) {
      const setEvents = events.filter((e) => e['period'] === p);
      let teamPoints = 0;
      let opponentPoints = 0;
      for (const e of setEvents) {
        const winner = getVolleyballPointWinner(e);
        if (winner === 'us') teamPoints++;
        else if (winner === 'them') opponentPoints++;
      }

      boxScore.push({
        setNumber: p,
        teamScore: teamPoints,
        opponentScore: opponentPoints,
        isCurrent: p === currentPeriod
      });
    }

    return boxScore;
  });

  private _forceSetCompleted = signal<boolean>(false);
  public readonly forceSetCompletedSignal = this._forceSetCompleted.asReadonly();

  public readonly currentSetResult = computed(() => {
    if (this._sportName() !== 'Volleyball') return null;

    const score = this.score();
    
    if (this._forceSetCompleted()) {
      const winner = score.team >= score.opponent ? ('team' as const) : ('opponent' as const);
      return { winner, score, forced: true };
    }

    const winner = getVolleyballSetWinner(score.team, score.opponent, this._currentPeriod(), {
      bestOfSets: this._bestOfSets(),
      setScoreGoal: this._setScoreGoal(),
      winByTwo: this._winByTwo(),
      pointCap: this._pointCap(),
      decidingSetScoreGoal: this._decidingSetScoreGoal(),
      decidingSetPointCap: this._decidingSetPointCap(),
    });

    if (winner === 'us') {
      return { winner: 'team' as const, score };
    }
    if (winner === 'them') {
      return { winner: 'opponent' as const, score };
    }

    return null;
  });

  public forceSetCompleted(completed: boolean): void {
    this._forceSetCompleted.set(completed);
    if (this._eventId()) {
      localStorage.setItem(this.getForceCompletedStorageKey(), JSON.stringify(completed));
    }
  }

  public clearForceCompleted(): void {
    this.forceSetCompleted(false);
  }

  private getForceCompletedStorageKey(): string {
    return `${this._eventId()}_force_completed`;
  }

  public readonly matchResult = computed(() => {
    if (this._sportName() !== 'Volleyball') return null;

    const sets = this.setsWon();
    const bestOf = this._bestOfSets();
    const setsToWin = Math.ceil(bestOf / 2);

    if (sets.team >= setsToWin) {
      return { winner: 'team' as const, sets };
    }
    if (sets.opponent >= setsToWin) {
      return { winner: 'opponent' as const, sets };
    }

    return null;
  });

  public readonly playerCardCounts = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const cards: Record<string, { yellow: number; red: boolean }> = {};

    events.forEach((e) => {
      const pid = e.playerId;
      if (!pid) return;
      if (!cards[pid]) {
        cards[pid] = { yellow: 0, red: false };
      }

      if (e.type === 'RED_CARD') {
        cards[pid].red = true;
      } else if (e.type === 'YELLOW_CARD') {
        cards[pid].yellow++;
        if (cards[pid].yellow >= 2) {
          cards[pid].red = true;
        }
      }
    });

    return cards;
  });

  public readonly ejectedPlayerIds = computed(() => {
    const counts = this.playerCardCounts();
    const ejected = new Set<string>();
    Object.entries(counts).forEach(([pid, info]) => {
      if (info.red) {
        ejected.add(pid);
      }
    });
    return ejected;
  });

  public readonly activePlayers = computed(() => {
    const lineup = this._initialLineup();
    const events = this._events().filter((e) => e.status !== 'deleted');
    const fieldCount = this._playersOnField();
    const sport = this._sportName() ?? undefined;

    const slotMap = new Map<number, { player: Player; position: string }>();
    const seenStarters = new Set<string>();

    // 1. First add starters with explicit slotIndex
    lineup
      .filter((e) => e.status === 'starting' && e.slotIndex !== null && e.slotIndex !== undefined && e.slotIndex !== 99)
      .forEach((e) => {
        if (slotMap.size < fieldCount && !seenStarters.has(e.playerId)) {
          seenStarters.add(e.playerId);
          slotMap.set(e.slotIndex as number, {
            player: e.player,
            position:
              e.positionName ||
              (sport === 'Volleyball' ? e.player?.preferredPosition : undefined) ||
              getPositionFromSlot(e.slotIndex as number, sport),
          });
        }
      });

    // 2. If any starters have null/undefined slotIndex, assign available default slots up to fieldCount
    const unassignedStarters = lineup.filter(
      (e) => e.status === 'starting' && (e.slotIndex === null || e.slotIndex === undefined) && e.slotIndex !== 99 && !seenStarters.has(e.playerId)
    );
    if (unassignedStarters.length > 0 && slotMap.size < fieldCount) {
      const defaultSlots = getDefaultSlots(fieldCount, sport);
      for (const starter of unassignedStarters) {
        if (slotMap.size >= fieldCount) break;
        const availableSlot = defaultSlots.find((s) => !slotMap.has(s)) ??
          Array.from({ length: 22 }, (_, i) => i).find((s) => !slotMap.has(s));
        if (availableSlot !== undefined) {
          seenStarters.add(starter.playerId);
          slotMap.set(availableSlot, {
            player: starter.player,
            position:
              starter.positionName ||
              (sport === 'Volleyball' ? starter.player?.preferredPosition : undefined) ||
              getPositionFromSlot(availableSlot, sport),
          });
        }
      }
    }

    events.forEach((event) => {
      const inId = event.playerIdIn || event['inPlayerId'];
      const outId = event.playerIdOut || event['outPlayerId'];

      if (event.type === 'SUB') {
        const currentInSlot = (event.slotIndex !== undefined && event.slotIndex !== null) ? slotMap.get(event.slotIndex) : undefined;
        const preservedPosition = currentInSlot?.position || event['positionName'] || (event.slotIndex !== undefined && event.slotIndex !== null ? getPositionFromSlot(event.slotIndex, sport) : undefined);

        // Remove outgoing player from any slot they occupied
        if (outId) {
          for (const [sIndex, data] of slotMap.entries()) {
            if (data.player.id === outId) {
              slotMap.delete(sIndex);
            }
          }
        }
        // Remove incoming player from any other slot they might already occupy (prevents duplicate players on pitch)
        if (inId) {
          for (const [sIndex, data] of slotMap.entries()) {
            if (data.player.id === inId) {
              slotMap.delete(sIndex);
            }
          }
          if (event.slotIndex !== undefined && event.slotIndex !== null) {
            const inEntry = lineup.find((e) => e.playerId === inId);
            if (inEntry && (outId || slotMap.size < fieldCount)) {
              slotMap.set(event.slotIndex, {
                player: inEntry.player,
                position: preservedPosition || getPositionFromSlot(event.slotIndex, sport),
              });
            }
          }
        }
      } else if (event.type === 'SET_LINEUP') {
        const slots = event['slots'] ?? event['payload']?.slots;
        if (Array.isArray(slots) && slots.length > 0) {
          slotMap.clear();
          for (const slot of slots) {
            if (slot.slotIndex === undefined || slot.slotIndex === null || !slot.playerId) continue;
            const entry = lineup.find((e) => e.playerId === slot.playerId);
            if (!entry) continue;
            slotMap.set(slot.slotIndex, {
              player: entry.player,
              position: slot.positionName || getPositionFromSlot(slot.slotIndex, sport),
            });
          }
        }
      } else if (
        event.type === 'POSITION_SWAP' &&
        event.slotIndexA !== undefined &&
        event.slotIndexB !== undefined
      ) {
        const playerA = slotMap.get(event.slotIndexA);
        const playerB = slotMap.get(event.slotIndexB);

        if (playerA && playerB) {
          const temp = { ...playerA };
          if (sport === 'Volleyball') {
            slotMap.set(event.slotIndexA, { ...playerB });
            slotMap.set(event.slotIndexB, { ...temp });
          } else {
            const posA = (event as any).positionNameB || playerA.position || getPositionFromSlot(event.slotIndexA, sport);
            const posB = (event as any).positionNameA || playerB.position || getPositionFromSlot(event.slotIndexB, sport);
            slotMap.set(event.slotIndexA, { ...playerB, position: posA });
            slotMap.set(event.slotIndexB, { ...temp, position: posB });
          }
        } else if (playerA && !playerB) {
          const posB = (event as any).positionNameA || playerA.position || getPositionFromSlot(event.slotIndexB, sport);
          slotMap.set(event.slotIndexB, { ...playerA, position: posB });
          slotMap.delete(event.slotIndexA);
        } else if (!playerA && playerB) {
          const posA = (event as any).positionNameB || playerB.position || getPositionFromSlot(event.slotIndexA, sport);
          slotMap.set(event.slotIndexA, { ...playerB, position: posA });
          slotMap.delete(event.slotIndexB);
        }
      }
    });

    // Remove any active player that is ejected
    const ejected = this.ejectedPlayerIds();
    for (const [slotIndex, data] of slotMap.entries()) {
      if (ejected.has(data.player.id)) {
        slotMap.delete(slotIndex);
      }
    }

    // Safety deduplication: ensure each player only appears at most once on the field
    const uniquePlayers = new Set<string>();
    for (const [slotIndex, data] of slotMap.entries()) {
      if (uniquePlayers.has(data.player.id)) {
        slotMap.delete(slotIndex);
      } else {
        uniquePlayers.add(data.player.id);
      }
    }

    // Hard cap: activePlayers must never exceed fieldCount
    if (slotMap.size > fieldCount) {
      const entries = Array.from(slotMap.entries());
      for (let i = fieldCount; i < entries.length; i++) {
        slotMap.delete(entries[i][0]);
      }
    }

    return Array.from(slotMap.entries()).map(([slotIndex, data]) => ({
      ...data.player,
      preferredPosition: data.position,
      slotIndex,
    }));
  });

  public readonly benchPlayers = computed(() => {
    const lineup = this._initialLineup();
    const active = this.activePlayers();
    const activeIds = new Set(active.map((p) => p.id));

    return lineup
      .filter((e) => !activeIds.has(e.playerId) && (e.player as any)?.isActive !== false)
      .map((e) => e.player);
  });

  public readonly score = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const sport = this._sportName();

    if (sport === 'Volleyball') {
      const currentPeriod = this._currentPeriod();
      const setEvents = events.filter((e) => e['period'] === currentPeriod);
      let team = 0;
      let opponent = 0;
      for (const e of setEvents) {
        const winner = getVolleyballPointWinner(e);
        if (winner === 'us') team++;
        else if (winner === 'them') opponent++;
      }

      return { team, opponent };
    } else if (sport === 'Basketball') {
      let team = 0;
      let opponent = 0;
      events.forEach((e) => {
        const delta = getBasketballPointDelta(e);
        team += delta.team;
        opponent += delta.opponent;
      });
      return { team, opponent };
    } else {
      let team = 0;
      let opponent = 0;
      events.forEach((e) => {
        const delta = getSoccerGoalDelta(e);
        team += delta.team;
        opponent += delta.opponent;
      });
      return { team, opponent };
    }
  });

  public readonly setsWon = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const isVolleyball = this._sportName() === 'Volleyball';

    if (!isVolleyball) {
      return { team: 0, opponent: 0 };
    }

    let teamSets = 0;
    let opponentSets = 0;

    for (let p = 1; p < this._currentPeriod(); p++) {
      const setEvents = events.filter((e) => e['period'] === p);
      let teamPoints = 0;
      let opponentPoints = 0;
      for (const e of setEvents) {
        const winner = getVolleyballPointWinner(e);
        if (winner === 'us') teamPoints++;
        else if (winner === 'them') opponentPoints++;
      }

      if (teamPoints > opponentPoints) {
        teamSets++;
      } else if (opponentPoints > teamPoints) {
        opponentSets++;
      }
    }

    // Include current set if completed
    const currentRes = this.currentSetResult();
    if (currentRes) {
      if (currentRes.winner === 'team') {
        teamSets++;
      } else if (currentRes.winner === 'opponent') {
        opponentSets++;
      }
    }

    return { team: teamSets, opponent: opponentSets };
  });

  public readonly statsSummary = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const isVolleyball = this._sportName() === 'Volleyball';

    if (isVolleyball) {
      const kills = events.filter((e) => e.type === 'KILL').length;
      const aces = events.filter((e) => e.type === 'ACE').length;
      const blocks = events.filter((e) => e.type === 'BLOCK').length;
      const blockAssists = events.filter((e) => e.type === 'BLOCK_ASSIST').length;
      const digs = events.filter((e) => e.type === 'DIG').length;
      const assists = events.filter((e) => e.type === 'ASSIST' || e.type === 'SET_ASSIST').length;
      const serviceErrors = events.filter((e) => e.type === 'SERVICE_ERROR').length;
      const hittingErrors = events.filter((e) => e.type === 'HITTING_ERROR').length;

      return {
        kills,
        aces,
        blocks,
        blockAssists,
        digs,
        assists,
        serviceErrors,
        hittingErrors,
        teamShots: 0,
        opponentShots: 0,
        teamCorners: 0,
        opponentCorners: 0,
        teamSaves: 0,
      };
    } else {
      const teamShots = events.filter((e) => e.type === 'SHOT' || e.type === 'GOAL').length;
      const opponentShots = events.filter((e) => e.type === 'OPPONENT_SHOT' || e.type === 'OPPONENT_GOAL').length;
      const teamCorners = events.filter((e) => e.type === 'CORNER_KICK').length;
      const opponentCorners = events.filter((e) => e.type === 'OPPONENT_CORNER_KICK').length;
      const teamSaves = events.filter((e) => e.type === 'BLOCKED_SHOT' || e.type === 'BLOCKED_PENALTY').length;

      return {
        kills: 0,
        aces: 0,
        blocks: 0,
        blockAssists: 0,
        digs: 0,
        assists: 0,
        serviceErrors: 0,
        hittingErrors: 0,
        teamShots,
        opponentShots,
        teamCorners,
        opponentCorners,
        teamSaves,
      };
    }
  });

  public readonly playerStats = computed(() => {
    const events = this._events().filter((e) => e.status !== 'deleted');
    const createDefaultStats = () => ({
      kills: 0,
      aces: 0,
      blocks: 0,
      blockAssists: 0,
      digs: 0,
      assists: 0,
      serviceErrors: 0,
      hittingErrors: 0,
      hits: 0,
      setAttempts: 0,
      setAssists: 0,
      setErrors: 0,
      passCount: 0,
      passScoreSum: 0,
      overpasses: 0,
      blockTouches: 0,
      serveAttempts: 0,
      points: 0,
      fouls: 0,
      reboundsOffensive: 0,
      reboundsDefensive: 0,
      reboundsTotal: 0,
      steals: 0,
      turnovers: 0,
      fgMade: 0,
      fgAttempted: 0,
      fg3Made: 0,
      fg3Attempted: 0,
      ftMade: 0,
      ftAttempted: 0,
      foulTrouble: false,
      fouledOut: false,
      fgPct: '0.0%',
      fg3Pct: '0.0%',
      ftPct: '0.0%',
      plusMinus: 0,
      plusMinusFormatted: '0',
    });

    const stats: Record<string, ReturnType<typeof createDefaultStats>> = {};

    this._initialLineup().forEach((entry) => {
      stats[entry.playerId] = createDefaultStats();
    });

    events.forEach((e) => {
      const pid = e.playerId || e['scorerId'] || e['payload']?.scorerId || e['payload']?.playerId;
      if (!pid) return;

      if (!stats[pid]) {
        stats[pid] = createDefaultStats();
      }

      if (e.type === 'KILL') {
        stats[pid].kills++;
      } else if (e.type === 'ACE') {
        stats[pid].aces++;
      } else if (e.type === 'BLOCK') {
        stats[pid].blocks++;
      } else if (e.type === 'BLOCK_ASSIST') {
        stats[pid].blockAssists++;
      } else if (e.type === 'DIG') {
        stats[pid].digs++;
      } else if (e.type === 'ASSIST') {
        stats[pid].assists++;
      } else if (e.type === 'SERVICE_ERROR') {
        stats[pid].serviceErrors++;
      } else if (e.type === 'HITTING_ERROR') {
        stats[pid].hittingErrors++;
      } else if (e.type === 'HIT') {
        stats[pid].hits++;
      } else if (e.type === 'SET_ATTEMPT') {
        stats[pid].setAttempts++;
      } else if (e.type === 'SET_ASSIST') {
        stats[pid].setAssists++;
        stats[pid].assists++;
      } else if (e.type === 'SET_ERROR') {
        stats[pid].setErrors++;
      } else if (e.type === 'SERVE_RECEIVE') {
        stats[pid].passCount++;
        const score = e['payload']?.score ?? e['score'] ?? 0;
        stats[pid].passScoreSum += score;
        if (e['payload']?.isOverpass || e['isOverpass'] || e['payload']?.quality === 'OVERPASS') {
          stats[pid].overpasses++;
        }
      } else if (e.type === 'BLOCK_TOUCH') {
        stats[pid].blockTouches++;
      } else if (e.type === 'SERVE_ATTEMPT') {
        stats[pid].serveAttempts++;
      } else if (e.type === 'MADE_1PT') {
        stats[pid].points += 1;
        stats[pid].ftMade++;
        stats[pid].ftAttempted++;
      } else if (e.type === 'MISSED_1PT') {
        stats[pid].ftAttempted++;
      } else if (e.type === 'MADE_2PT') {
        stats[pid].points += 2;
        stats[pid].fgMade++;
        stats[pid].fgAttempted++;
        const assistor = e['assistorId'] || e['payload']?.assistorId;
        if (assistor) {
          if (!stats[assistor]) stats[assistor] = createDefaultStats();
          stats[assistor].assists++;
        }
      } else if (e.type === 'MISSED_2PT') {
        stats[pid].fgAttempted++;
      } else if (e.type === 'MADE_3PT') {
        stats[pid].points += 3;
        stats[pid].fgMade++;
        stats[pid].fgAttempted++;
        stats[pid].fg3Made++;
        stats[pid].fg3Attempted++;
        const assistor = e['assistorId'] || e['payload']?.assistorId;
        if (assistor) {
          if (!stats[assistor]) stats[assistor] = createDefaultStats();
          stats[assistor].assists++;
        }
      } else if (e.type === 'MISSED_3PT') {
        stats[pid].fgAttempted++;
        stats[pid].fg3Attempted++;
      } else if (e.type === 'REBOUND_OFFENSIVE' || e.type === 'OFFENSIVE_REBOUND') {
        stats[pid].reboundsOffensive++;
        stats[pid].reboundsTotal++;
      } else if (e.type === 'REBOUND_DEFENSIVE' || e.type === 'DEFENSIVE_REBOUND') {
        stats[pid].reboundsDefensive++;
        stats[pid].reboundsTotal++;
      } else if (e.type === 'STEAL') {
        stats[pid].steals++;
      } else if (e.type === 'TURNOVER') {
        stats[pid].turnovers++;
      } else if (e.type === 'FOUL') {
        stats[pid].fouls++;
      }
    });

    const foulLimit = this._foulLimit();
    const pmMap = this.basketballPlusMinus();

    Object.keys(stats).forEach((pid) => {
      const s = stats[pid];
      s.fouledOut = s.fouls >= foulLimit;
      s.foulTrouble = s.fouls >= foulLimit - 1 && !s.fouledOut;
      s.fgPct = s.fgAttempted > 0 ? `${((s.fgMade / s.fgAttempted) * 100).toFixed(1)}%` : '0.0%';
      s.fg3Pct = s.fg3Attempted > 0 ? `${((s.fg3Made / s.fg3Attempted) * 100).toFixed(1)}%` : '0.0%';
      s.ftPct = s.ftAttempted > 0 ? `${((s.ftMade / s.ftAttempted) * 100).toFixed(1)}%` : '0.0%';
      s.plusMinus = pmMap[pid] ?? 0;
      s.plusMinusFormatted = s.plusMinus > 0 ? `+${s.plusMinus}` : `${s.plusMinus}`;
    });

    return stats;
  });

  private _liberoId = signal<string | null>(null);
  public readonly liberoId = this._liberoId.asReadonly();

  public readonly liberoDesignation = computed(() => {
    const liberoId = this._liberoId();
    if (!liberoId) return null;

    // Check if the libero is currently on the court
    const active = this.activePlayers();
    const isLiberoOnCourt = active.some(p => p.id === liberoId);

    let replacedId = '';
    if (isLiberoOnCourt) {
      // Find the most recent active SUB event where the libero entered the court
      // (only since the most recent SET_LINEUP, if any)
      const events = this._events().filter(e => e.status !== 'deleted');
      for (let i = events.length - 1; i >= 0; i--) {
        const e = events[i];
        if (e.type === 'SET_LINEUP') break;
        if (e.type === 'SUB' && e.playerIdIn === liberoId) {
          replacedId = e.playerIdOut || '';
          break;
        }
      }
    }

    return {
      liberoId,
      replacedId
    };
  });

  public setLiberoId(playerId: string | null): void {
    this._liberoId.set(playerId);
    if (this._eventId()) {
      localStorage.setItem(this.getLiberoStorageKey(), JSON.stringify(playerId));
    }
  }

  private getLiberoStorageKey(): string {
    return `${this._eventId()}_libero_id`;
  }

  public quickLiberoSwap(preferredPlayerId?: string): boolean {
    const liberoId = this._liberoId();
    if (!liberoId) return false;

    const active = this.activePlayers();
    const isLiberoOnCourt = active.some((p) => p.id === liberoId);

    if (isLiberoOnCourt) {
      const liberoEntry = active.find((p) => p.id === liberoId);
      const replacedId = this.liberoDesignation()?.replacedId;
      if (!liberoEntry || liberoEntry.slotIndex === undefined) return false;

      // Find the replaced player or fallback to bench player
      const lineup = this._initialLineup();
      const inPlayer =
        lineup.find((e) => e.playerId === replacedId)?.player ||
        this.benchPlayers().find((p) => p.id !== liberoId);

      if (!inPlayer) return false;

      this.pushEvent({
        type: 'SUB',
        playerIdIn: inPlayer.id,
        playerIdOut: liberoId,
        slotIndex: liberoEntry.slotIndex,
        timestamp: Date.now(),
        minuteOccurred: 0,
      });
      return true;
    } else {
      // Libero is on bench -> swap into court
      let targetPlayer: (Player & { slotIndex?: number }) | undefined;

      if (preferredPlayerId) {
        targetPlayer = active.find((p) => p.id === preferredPlayerId);
      }

      if (!targetPlayer) {
        // Look for Middle Blocker in back row (slotIndex 4, 5, 0) using current active role first
        const lineup = this._initialLineup();
        targetPlayer = active.find((p) => {
          if (p.slotIndex !== 0 && p.slotIndex !== 4 && p.slotIndex !== 5) return false;
          const entry = lineup.find((e) => e.playerId === p.id);
          const pos = (p.preferredPosition || entry?.positionName || entry?.player?.preferredPosition || '').toLowerCase();
          return pos.includes('middle') || pos.includes('mb');
        });
      }

      if (!targetPlayer) {
        // Fallback to back-row non-server (slot 4 or 5), then slot 0
        targetPlayer = active.find((p) => p.slotIndex === 4 || p.slotIndex === 5 || p.slotIndex === 0);
      }

      if (!targetPlayer || targetPlayer.slotIndex === undefined) return false;

      this.pushEvent({
        type: 'SUB',
        playerIdIn: liberoId,
        playerIdOut: targetPlayer.id,
        slotIndex: targetPlayer.slotIndex,
        timestamp: Date.now(),
        minuteOccurred: 0,
      });
      return true;
    }
  }

  public initialize(
    eventId: string,
    lineup: LineupEntry[] = [],
    teamId?: string,
    playersOnField?: number,
    teamName?: string,
    sportName?: string,
    winningRules?: {
      bestOfSets?: number;
      setScoreGoal?: number;
      winByTwo?: boolean;
      pointCap?: number | null;
      decidingSetScoreGoal?: number;
      decidingSetPointCap?: number | null;
      foulLimit?: number;
      bonusThreshold?: number;
      doubleBonusThreshold?: number;
      timeoutsLimit?: number;
      periodLengthMinutes?: number;
      periodCount?: number;
    },
    opponentName?: string
  ): void {
    this._eventId.set(eventId);
    if (teamId) this._teamId.set(teamId);
    this._initialLineup.set(lineup);
    if (playersOnField) this._playersOnField.set(playersOnField);
    this._teamName.set(teamName || 'Apex Team');
    if (opponentName) this._opponentName.set(opponentName);
    else this._opponentName.set('Opponent');
    if (sportName) this._sportName.set(sportName);
    else this._sportName.set(null);

    if (winningRules) {
      this._bestOfSets.set(winningRules.bestOfSets ?? 5);
      this._setScoreGoal.set(winningRules.setScoreGoal ?? 25);
      this._winByTwo.set(winningRules.winByTwo ?? true);
      this._pointCap.set(winningRules.pointCap ?? null);
      this._decidingSetScoreGoal.set(winningRules.decidingSetScoreGoal ?? 15);
      this._decidingSetPointCap.set(winningRules.decidingSetPointCap ?? null);
      if (winningRules.foulLimit) this._foulLimit.set(winningRules.foulLimit);
      if (winningRules.bonusThreshold) this._bonusThreshold.set(winningRules.bonusThreshold);
      if (winningRules.doubleBonusThreshold) this._doubleBonusThreshold.set(winningRules.doubleBonusThreshold);
      if (winningRules.timeoutsLimit) this._timeoutsLimit.set(winningRules.timeoutsLimit);
      if (winningRules.periodCount) {
        this._regulationPeriodCount.set(winningRules.periodCount);
      } else {
        this._regulationPeriodCount.set(sportName === 'Basketball' ? 4 : (sportName === 'Volleyball' ? 3 : 2));
      }
      const len = winningRules.periodLengthMinutes ?? (sportName === 'Basketball' ? 8 : 45);
      this._regulationPeriodLengthMinutes.set(len);
      this._overtimePeriodLengthMinutes.set(sportName === 'Basketball' ? Math.max(1, Math.round(len / 2)) : 5);
    } else {
      this._bestOfSets.set(5);
      this._setScoreGoal.set(25);
      this._winByTwo.set(true);
      this._pointCap.set(null);
      this._decidingSetScoreGoal.set(15);
      this._decidingSetPointCap.set(null);
      this._foulLimit.set(5);
      this._bonusThreshold.set(5);
      this._doubleBonusThreshold.set(10);
      this._timeoutsLimit.set(5);
      this._regulationPeriodCount.set(sportName === 'Basketball' ? 4 : (sportName === 'Volleyball' ? 3 : 2));
      const len = sportName === 'Basketball' ? 8 : 45;
      this._regulationPeriodLengthMinutes.set(len);
      this._overtimePeriodLengthMinutes.set(sportName === 'Basketball' ? Math.max(1, Math.round(len / 2)) : 5);
    }

    const savedLibero = localStorage.getItem(this.getLiberoStorageKey());
    if (savedLibero !== null) {
      try {
        this._liberoId.set(JSON.parse(savedLibero));
      } catch (e) {
        this._liberoId.set(null);
      }
    } else {
      const initialLibero = lineup.find(e => e.positionName === 'Libero' || e.slotIndex === 99);
      this._liberoId.set(initialLibero ? initialLibero.playerId : null);
    }

    const savedForce = localStorage.getItem(this.getForceCompletedStorageKey());
    if (savedForce !== null) {
      try {
        this._forceSetCompleted.set(JSON.parse(savedForce));
      } catch (e) {
        this._forceSetCompleted.set(false);
      }
    } else {
      this._forceSetCompleted.set(false);
    }

    // Reset singleton state to defaults before loading stored values
    this._events.set([]);
    this._stagedSubs.set([]);
    this._lastIntervalTriggered.set(0);
    this._currentPeriod.set(1);
    this._status.set('in_progress');
    this._rotationConfig.set({
      enabled: false,
      intervalMinutes: 8,
      mode: 'PURE',
    });

    const storedEvents = localStorage.getItem(this.getStorageKey());
    if (storedEvents) {
      try {
        const events = JSON.parse(storedEvents);
        const mapped = events.map((e: any) => this.mapEvent(e));
        mapped.sort((a: any, b: any) => {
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
          const dateA = a['createdAt'] ? new Date(a['createdAt']).getTime() : 0;
          const dateB = b['createdAt'] ? new Date(b['createdAt']).getTime() : 0;
          return dateA - dateB;
        });
        this._events.set(mapped);
        this.recomputePeriodFromEvents();
        this.recomputeLiberoFromEvents();
      } catch (e) {
        console.error('Failed to parse stored events', e);
        this._events.set([]);
      }
    } else {
      this._events.set([]);
    }

    const storedConfig = localStorage.getItem(this.getConfigStorageKey());
    if (storedConfig) {
      try {
        const config = JSON.parse(storedConfig);
        this._rotationConfig.set(config);
      } catch (e) {
        console.error('Failed to parse stored rotation config', e);
      }
    }

    const storedRotationState = localStorage.getItem(this.getRotationStateStorageKey());
    if (storedRotationState) {
      try {
        const state = JSON.parse(storedRotationState);
        if (state.lastIntervalTriggered !== undefined) {
          this._lastIntervalTriggered.set(state.lastIntervalTriggered);
        }
      } catch (e) {
        console.error('Failed to parse stored rotation state', e);
      }
    }
    this.cleanStagedSubs();
  }

  public reset(): void {
    this._eventId.set(null);
    this._teamId.set(null);
    this._initialLineup.set([]);
    this._events.set([]);
    this._stagedSubs.set([]);
    this._lastIntervalTriggered.set(0);
    this._currentPeriod.set(1);
    this._status.set('in_progress');
    this._sportName.set(null);
    this._forceSetCompleted.set(false);
    this._liberoId.set(null);
  }

  public updateRotationConfig(config: Partial<RotationConfig>): void {
    this._rotationConfig.update((prev) => ({ ...prev, ...config }));
    this.saveConfig();
  }

  public setLastIntervalTriggered(interval: number): void {
    this._lastIntervalTriggered.set(interval);
    this.saveRotationState();
  }

  public setSportName(sport: string | null): void {
    this._sportName.set(sport);
  }

  public setOvertimeLength(minutes: number, period?: number): void {
    this._overtimePeriodLengthMinutes.set(minutes);
    if (period !== undefined) {
      this._periodLengths.update((prev) => ({ ...prev, [period]: minutes }));
    }
    this.save();
  }

  private recomputePeriodFromEvents(): void {
    const activeEvents = this._events().filter((e) => e.status !== 'deleted');
    const activePeriodEnds = activeEvents.filter((e) => e.type === 'PERIOD_END');
    this._currentPeriod.set(activePeriodEnds.length + 1);

    const overtimeEvents = activeEvents.filter(
      (e) => e.type === 'OVERTIME_START' || e['overtimeMinutes'] !== undefined
    );
    if (overtimeEvents.length > 0) {
      const lengths: Record<number, number> = {};
      overtimeEvents.forEach((e) => {
        const p = e['period'] ?? e['payload']?.period;
        const mins = e['overtimeMinutes'] ?? e['payload']?.overtimeMinutes;
        if (p && mins) {
          lengths[p] = Number(mins);
        }
      });
      if (Object.keys(lengths).length > 0) {
        this._periodLengths.update((prev) => ({ ...prev, ...lengths }));
      }
    }
  }

  public pushEvent(event: GameEvent): void {
    this._events.update((prev) => [
      ...prev,
      this.mapEvent({
        ...event,
        status: 'active',
        period: event['period'] !== undefined ? event['period'] : this._currentPeriod(),
      }),
    ]);
    this.recomputePeriodFromEvents();
    if (event.type === 'SET_LINEUP' || event.type === 'LIBERO_CHANGED') {
      this.recomputeLiberoFromEvents();
    }
    this.save();
    this.cleanStagedSubs();
  }

  public pushEvents(events: GameEvent[]): void {
    const currentPeriod = this._currentPeriod();
    const decoratedEvents = events.map((e, index) => 
      this.mapEvent({
        ...e,
        timestamp: (e.timestamp || Date.now()) + index,
        status: 'active' as const,
        period: e['period'] !== undefined ? e['period'] : currentPeriod,
      })
    );
    this._events.update((prev) => [...prev, ...decoratedEvents]);
    this.recomputePeriodFromEvents();
    if (decoratedEvents.some((e) => e.type === 'SET_LINEUP' || e.type === 'LIBERO_CHANGED')) {
      this.recomputeLiberoFromEvents();
    }
    this.save();
    this.cleanStagedSubs();
  }

  public setEvents(events: GameEvent[]): void {
    const mapped = events.map((e) => this.mapEvent(e));
    mapped.sort((a, b) => {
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
      const dateA = a['createdAt'] ? new Date(a['createdAt']).getTime() : 0;
      const dateB = b['createdAt'] ? new Date(b['createdAt']).getTime() : 0;
      return dateA - dateB;
    });
    this._events.set(mapped);
    
    this.recomputePeriodFromEvents();

    // Recover liberoId from last active LIBERO_CHANGED or SET_LINEUP event if possible
    this.recomputeLiberoFromEvents();

    this.save();
    this.cleanStagedSubs();
  }

  public reconcileBackendEvents(backendEvents: any[]): void {
    const mappedBackend = backendEvents.map(be => this.mapEvent({
      id: be.id,
      type: be.eventType,
      minuteOccurred: be.minuteOccurred,
      timestamp: be.payload?.timestamp || (be.createdAt ? new Date(be.createdAt).getTime() : Date.now()),
      createdAt: be.createdAt,
      synced: true,
      status: 'active' as const,
      payload: be.payload,
      ...be.payload
    }));

    this._events.update((prev) => {
      const backendIdMap = new Map<string, GameEvent>();
      mappedBackend.forEach(be => {
        if (be.id) backendIdMap.set(be.id, be);
      });

      const updated = [...prev];
      const matchedBackendIds = new Set<string>();

      // 1. Update or mark deleted existing local events
      for (let i = 0; i < updated.length; i++) {
        const local = updated[i];
        if (local.id && backendIdMap.has(local.id)) {
          matchedBackendIds.add(local.id);
          const remote = backendIdMap.get(local.id)!;
          const status = local.status === 'deleted' ? 'deleted' : 'active';
          const synced = local.status === 'deleted' ? local.synced : true;
          updated[i] = {
            ...local,
            ...remote,
            status,
            synced,
            timestamp: local.timestamp
          };
        } else if (local.id && local.synced && local.status === 'active') {
          // Existed in local synced active, but missing in backend -> remotely deleted
          updated[i] = { ...local, status: 'deleted' };
        }
      }

      // 2. Add backend events not present locally
      for (const remote of mappedBackend) {
        if (remote.id && !matchedBackendIds.has(remote.id)) {
          // Check if there is an unsynced local event matching this remote event
          const unsyncedIndex = updated.findIndex(e => {
            if (e.synced || e.status === 'deleted') return false;
            if (e.type !== remote.type) return false;
            const timeMatches = (e.gameTimeMs !== undefined && remote.gameTimeMs !== undefined)
              ? Math.abs(e.gameTimeMs - (remote.gameTimeMs as number)) < 1000
              : e.minuteOccurred === remote.minuteOccurred;
            return timeMatches;
          });

          if (unsyncedIndex > -1) {
            const local = updated[unsyncedIndex];
            updated[unsyncedIndex] = {
              ...local,
              ...remote,
              id: remote.id,
              synced: true,
              timestamp: local.timestamp
            };
          } else {
            updated.push(remote);
          }
        }
      }

      updated.sort((a, b) => {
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
        const dateA = a['createdAt'] ? new Date(a['createdAt']).getTime() : 0;
        const dateB = b['createdAt'] ? new Date(b['createdAt']).getTime() : 0;
        return dateA - dateB;
      });

      return updated;
    });

    this.recomputePeriodFromEvents();
    this.recomputeLiberoFromEvents();

    this.save();
    this.cleanStagedSubs();
  }

  private cleanStagedSubs(): void {
    const active = this.activePlayers();
    const activeIds = new Set(active.map((p) => p.id));
    const ejected = this.ejectedPlayerIds();

    this._stagedSubs.update((subs) =>
      subs.filter((s) => {
        // Outgoing player must be active and not ejected
        const isOutValid = activeIds.has(s.outPlayerId) && !ejected.has(s.outPlayerId);
        // Incoming player must be on the bench (not active) and not ejected
        const isInValid = !activeIds.has(s.inPlayerId) && !ejected.has(s.inPlayerId);
        return isOutValid && isInValid;
      })
    );
  }

  public stageSub(inPlayerId: string, outPlayerId: string): void {
    this._stagedSubs.update((prev) => {
      // Remove any existing sub where either player is already involved
      const filtered = prev.filter(
        (s) =>
          s.inPlayerId !== inPlayerId &&
          s.outPlayerId !== outPlayerId &&
          s.inPlayerId !== outPlayerId &&
          s.outPlayerId !== inPlayerId
      );
      return [...filtered, { inPlayerId, outPlayerId }];
    });
  }

  public unstageSub(playerId: string): void {
    this._stagedSubs.update((prev) =>
      prev.filter((s) => s.inPlayerId !== playerId && s.outPlayerId !== playerId)
    );
  }

  public clearStagedSubs(): void {
    this._stagedSubs.set([]);
  }

  public nextPeriod(): void {
    this._currentPeriod.update((p) => p + 1);
    this.save();
  }

  public setPeriod(period: number): void {
    this._currentPeriod.set(period);
    this.save();
  }

  public endGame(status: 'completed' | 'abandoned_weather' = 'completed'): void {
    this._status.set(status);
    this.save();
  }

  public addOpponentGoal(minuteOccurred: number, gameTimeMs?: number): void {
    this.pushEvent({
      type: 'OPPONENT_GOAL',
      timestamp: Date.now(),
      minuteOccurred,
      gameTimeMs,
    });
  }

  public addOpponentOwnGoal(minuteOccurred: number, gameTimeMs?: number): void {
    this.pushEvent({
      type: 'OPPONENT_OWN_GOAL',
      timestamp: Date.now(),
      minuteOccurred,
      gameTimeMs,
    });
  }

  public undo(): GameEvent | null {
    const prev = this._events();
    const undoableEvents = prev.filter(
      (e) => e.status !== 'deleted' && !NON_UNDOABLE_EVENT_TYPES.has(e.type)
    );
    if (undoableEvents.length === 0) return null;

    const lastActive = undoableEvents[undoableEvents.length - 1];

    this._events.update((current) => {
      if (lastActive.type === 'POSITION_SWAP') {
        const toDelete = new Set<GameEvent>();
        for (let i = undoableEvents.length - 1; i >= 0; i--) {
          if (undoableEvents[i].type === 'POSITION_SWAP') {
            toDelete.add(undoableEvents[i]);
          } else {
            break;
          }
        }
        return current.map((e) =>
          toDelete.has(e) ? { ...e, status: 'deleted', synced: false } : e
        );
      }

      const nextPeriodAfterEnd =
        lastActive.type === 'PERIOD_END' ? (Number(lastActive['period']) || 1) + 1 : null;

      return current.map((e) => {
        if (e === lastActive) {
          return { ...e, status: 'deleted', synced: false };
        }
        if (
          nextPeriodAfterEnd !== null &&
          e.status !== 'deleted' &&
          e.type === 'PERIOD_START' &&
          (Number(e['period']) || 1) === nextPeriodAfterEnd
        ) {
          return { ...e, status: 'deleted', synced: false };
        }
        return e;
      });
    });

    this.recomputePeriodFromEvents();
    if (lastActive.type === 'LIBERO_CHANGED' || lastActive.type === 'SET_LINEUP') {
      this.recomputeLiberoFromEvents(true);
    }
    this.save();
    this.cleanStagedSubs();
    return lastActive;
  }

  public deleteEvent(id: string): void {
    const target = this._events().find((e) => e.id === id);
    this._events.update((prev) =>
      prev.map((e) =>
        e.id === id ? { ...e, status: 'deleted', synced: false } : e
      )
    );
    this.recomputePeriodFromEvents();
    if (target && (target.type === 'LIBERO_CHANGED' || target.type === 'SET_LINEUP')) {
      this.recomputeLiberoFromEvents(true);
    }
    this.save();
  }

  public undoLastEvent(): GameEvent | null {
    return this.undo();
  }

  public setFoulLimit(limit: number): void {
    this._foulLimit.set(limit);
  }

  public setBonusThreshold(threshold: number): void {
    this._bonusThreshold.set(threshold);
  }

  public setDoubleBonusThreshold(threshold: number): void {
    this._doubleBonusThreshold.set(threshold);
  }

  public setTimeoutsLimit(limit: number): void {
    this._timeoutsLimit.set(limit);
  }

  public callTeamTimeout(minuteOccurred = 0, gameTimeMs = 0): void {
    this.pushEvent({
      type: 'TIMEOUT',
      timestamp: Date.now(),
      minuteOccurred,
      gameTimeMs,
      payload: { team: 'us' },
    });
  }

  public callOpponentTimeout(minuteOccurred = 0, gameTimeMs = 0): void {
    this.pushEvent({
      type: 'TIMEOUT',
      timestamp: Date.now(),
      minuteOccurred,
      gameTimeMs,
      payload: { team: 'opponent' },
    });
  }

  public save(): void {
    if (!this._eventId()) return;
    localStorage.setItem(this.getStorageKey(), JSON.stringify(this._events()));
  }

  public saveConfig(): void {
    if (!this._eventId()) return;
    localStorage.setItem(this.getConfigStorageKey(), JSON.stringify(this._rotationConfig()));
  }

  public saveRotationState(): void {
    if (!this._eventId()) return;
    localStorage.setItem(this.getRotationStateStorageKey(), JSON.stringify({
      lastIntervalTriggered: this._lastIntervalTriggered()
    }));
  }

  public markEventSynced(localTimestamp: number, backendId: string): void {
    this._events.update((prev) =>
      prev.map((e) => {
        if (e.timestamp === localTimestamp) {
          // If the event was deleted locally while the sync request was in-flight,
          // we must keep synced as false so that the delete sync operation can run next.
          const wasDeleted = e.status === 'deleted';
          return {
            ...e,
            id: backendId,
            synced: !wasDeleted,
            syncFailed: false
          };
        }
        return e;
      })
    );
    this.save();
  }

  public markDeletionSynced(localTimestamp: number): void {
    this._events.update((prev) =>
      prev.map((e) =>
        e.timestamp === localTimestamp ? { ...e, synced: true, syncFailed: false } : e
      )
    );
    this.save();
  }

  public markEventSyncFailed(localTimestamp: number): void {
    this._events.update((prev) =>
      prev.map((e) =>
        e.timestamp === localTimestamp
          ? { ...e, syncFailed: true }
          : e
      )
    );
    this.save();
  }

  public retryEventSync(localTimestamp: number): void {
    this._events.update((prev) =>
      prev.map((e) =>
        e.timestamp === localTimestamp
          ? { ...e, syncFailed: false }
          : e
      )
    );
    this.save();
  }

  public handleRemoteEvent(event: any): void {
    this._events.update((prev) => {
      // Check if event already exists by id
      let existingIndex = prev.findIndex(e => e.id === event.id);

      // Map backend fields to frontend format
      const mappedEvent = this.mapEvent(event);
      mappedEvent.synced = true;

      // If not found by id, check if there is an unsynced local event of the same type and approximate gameTimeMs or matching payload data
      if (existingIndex === -1) {
        existingIndex = prev.findIndex(e => {
          if (e.synced) return false;
          if (e.type !== mappedEvent.type) return false;
          
          const timeMatches = (e.gameTimeMs !== undefined && mappedEvent['payload']?.gameTimeMs !== undefined)
            ? Math.abs(e.gameTimeMs - (mappedEvent['payload'].gameTimeMs as number)) < 1000
            : e.minuteOccurred === mappedEvent.minuteOccurred;

          if (!timeMatches) return false;

          // Match by specific payload keys
          if (e.type === 'GOAL') {
            return (e['scorerId'] === mappedEvent.playerId) || (e.playerId === mappedEvent.playerId);
          }
          if (e.type === 'ASSIST') {
            return (e['assistorId'] === mappedEvent.playerId) || (e.playerId === mappedEvent.playerId);
          }
          if (e.type === 'SUB') {
            return e.playerIdIn === mappedEvent.playerIdIn && e.playerIdOut === mappedEvent.playerIdOut;
          }
          if (e.type === 'POSITION_SWAP') {
            return e.playerIdA === mappedEvent.playerIdA && e.playerIdB === mappedEvent.playerIdB;
          }
          return true;
        });
      }

      let updatedList;
      if (existingIndex > -1) {
        const newEvents = [...prev];
        const localEvent = newEvents[existingIndex];
        // Preserve local deleted status and unsynced deletion state
        const status = localEvent.status === 'deleted' ? 'deleted' : (mappedEvent.status || 'active');
        const synced = localEvent.status === 'deleted' ? localEvent.synced : mappedEvent.synced;

        newEvents[existingIndex] = {
          ...localEvent,
          ...mappedEvent,
          status,
          synced,
          timestamp: localEvent.timestamp // Keep original local timestamp
        };
        updatedList = newEvents;
      } else {
        updatedList = [
          ...prev,
          {
            ...mappedEvent,
            timestamp: mappedEvent.timestamp || Date.now()
          }
        ];
      }

      // Always sort the updated list to ensure correct chronological processing order
      updatedList.sort((a, b) => {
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
        const dateA = a['createdAt'] ? new Date(a['createdAt']).getTime() : 0;
        const dateB = b['createdAt'] ? new Date(b['createdAt']).getTime() : 0;
        return dateA - dateB;
      });

      return updatedList;
    });

    const type = event.eventType || event.type;
    if (type === 'LIBERO_CHANGED' || type === 'SET_LINEUP') {
      this.recomputeLiberoFromEvents();
    }

    this.recomputePeriodFromEvents();
    this.save();
    this.cleanStagedSubs();
  }

  public handleRemoteDeletion(data: { id: string }): void {
    const target = this._events().find((e) => e.id === data.id);
    this._events.update((prev) =>
      prev.filter(e => e.id !== data.id)
    );
    this.recomputePeriodFromEvents();
    if (target && (target.type === 'LIBERO_CHANGED' || target.type === 'SET_LINEUP')) {
      this.recomputeLiberoFromEvents(true);
    }
    this.save();
  }

  private recomputeLiberoFromEvents(fallbackToInitial = false): void {
    const activeEvents = this._events().filter((e) => e.status !== 'deleted');
    let found = false;
    let resolvedLibero: string | null = null;

    for (const e of activeEvents) {
      if (e.type === 'LIBERO_CHANGED') {
        const payload = e['payload'] || {};
        const lId = payload.liberoId !== undefined ? payload.liberoId : e['liberoId'];
        resolvedLibero = lId || null;
        found = true;
      } else if (e.type === 'SET_LINEUP') {
        const payload = e['payload'] || {};
        const hasLiberoField =
          payload.liberoId !== undefined || e['liberoId'] !== undefined;
        if (hasLiberoField) {
          const lId = payload.liberoId !== undefined ? payload.liberoId : e['liberoId'];
          resolvedLibero = lId || null;
          found = true;
        }
      }
    }

    if (found) {
      this.setLiberoId(resolvedLibero);
    } else if (fallbackToInitial) {
      const initialLibero = this._initialLineup().find(
        (e) => e.positionName === 'Libero' || e.slotIndex === 99
      );
      this.setLiberoId(initialLibero ? initialLibero.playerId : null);
    }
  }

  public handleRemoteStatusUpdate(event: any): void {
    if (event.status) {
      this._status.set(event.status);
    }
    if (event.currentPeriod) {
      this._currentPeriod.set(event.currentPeriod);
    }
    this.save();
  }

  private mapEvent(event: any): GameEvent {
    const type = event.eventType || event.type;
    const payload = event.payload || {};
    return {
      ...event,
      type,
      playerId: payload.playerId || payload.scorerId || payload.assistorId || event.playerId,
      playerIdIn: payload.inPlayerId || event.playerIdIn,
      playerIdOut: payload.outPlayerId || event.playerIdOut,
      playerIdA: payload.playerIdA || event.playerIdA,
      playerIdB: payload.playerIdB || event.playerIdB,
      slotIndex: payload.slotIndex !== undefined ? payload.slotIndex : event.slotIndex,
      slotIndexA: payload.slotIndexA !== undefined ? payload.slotIndexA : event.slotIndexA,
      slotIndexB: payload.slotIndexB !== undefined ? payload.slotIndexB : event.slotIndexB,
      position: payload.positionName || payload.position || event.position,
      slots: payload.slots !== undefined ? payload.slots : event.slots,
      liberoId: payload.liberoId !== undefined ? payload.liberoId : event.liberoId,
      synced: event.synced !== undefined ? event.synced : !!event.id,
      status: event.status || 'active',
      gameTimeMs: event.gameTimeMs !== undefined ? event.gameTimeMs : payload.gameTimeMs,
      period: event.period !== undefined ? event.period : payload.period,
      timestamp: event.timestamp !== undefined ? event.timestamp : (payload.timestamp !== undefined ? Number(payload.timestamp) : Date.now()),
      createdAt: event.createdAt || payload.createdAt,
    };
  }

  private getStorageKey(): string {
    return `event-logs-${this._eventId()}`;
  }

  private getConfigStorageKey(): string {
    return `rotation-config-${this._eventId()}`;
  }

  private getRotationStateStorageKey(): string {
    return `rotation-state-${this._eventId()}`;
  }

  public updateInitialLineup(lineup: LineupEntry[]): void {
    this._initialLineup.set(lineup);
  }
}
