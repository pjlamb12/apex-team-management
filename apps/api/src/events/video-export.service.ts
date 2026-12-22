import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  DEFAULT_VOLLEYBALL_SET_RULES,
  MatchVideoExport,
  MatchVideoExportEvent,
  MatchVideoExportPeriod,
  MatchVideoExportRally,
  MatchVideoExportRosterEntry,
  VolleyballSetRules,
  getBasketballPointDelta,
  getPeriodLabel,
  getSoccerGoalDelta,
  getVolleyballPointWinner,
  getVolleyballSetWinner,
} from '@apex-team/shared/util/models';
import { EventEntity } from '../entities/event.entity';
import { GameEventEntity } from '../entities/game-event.entity';
import { LineupEntryEntity } from '../entities/lineup-entry.entity';
import { PlayerEntity } from '../entities/player.entity';

interface NormalizedEvent {
  period: number;
  createdAtMs: number;
  exportEvent: MatchVideoExportEvent;
}

@Injectable()
export class VideoExportService {
  constructor(
    @InjectRepository(EventEntity)
    private readonly eventRepo: Repository<EventEntity>,
    @InjectRepository(GameEventEntity)
    private readonly gameEventRepo: Repository<GameEventEntity>,
    @InjectRepository(LineupEntryEntity)
    private readonly lineupRepo: Repository<LineupEntryEntity>,
    @InjectRepository(PlayerEntity)
    private readonly playerRepo: Repository<PlayerEntity>,
  ) {}

  async generateExport(
    teamId: string,
    eventId: string,
    timeZone?: string,
  ): Promise<{ payload: MatchVideoExport; filename: string }> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['season', 'season.team', 'season.team.sport', 'league', 'opponentRef'],
    });

    if (!event || event.season?.teamId !== teamId) {
      throw new NotFoundException(`Event with ID ${eventId} not found`);
    }

    if (event.type !== 'game') {
      throw new BadRequestException('Video export is only available for game events');
    }

    const [gameEvents, lineupEntries] = await Promise.all([
      this.gameEventRepo.find({
        where: { eventId },
        order: { createdAt: 'ASC' },
      }),
      this.lineupRepo.find({
        where: { eventId },
        relations: ['player'],
      }),
    ]);

    const sport = (event.season?.team?.sport?.name || 'unknown').trim().toLowerCase() || 'unknown';
    const teamName = event.season?.team?.name || 'Team';
    const opponentName = event.opponentRef?.name || event.opponent || 'Opponent';

    const roster = await this.buildRoster(lineupEntries, gameEvents);
    const normalizedEvents = gameEvents.map((ge) => this.normalizeEvent(ge));

    // Group events by 1-based period number
    const periodMap = new Map<number, NormalizedEvent[]>();
    for (const item of normalizedEvents) {
      const bucket = periodMap.get(item.period) || [];
      bucket.push(item);
      periodMap.set(item.period, bucket);
    }

    const periodNumbers = Array.from(periodMap.keys()).sort((a, b) => a - b);
    const maxPeriod = periodNumbers.length > 0 ? periodNumbers[periodNumbers.length - 1] : 0;
    const regulationPeriodCount = event.periodCount ?? event.league?.periodCount ?? null;

    const vbRules: VolleyballSetRules = {
      bestOfSets: event.bestOfSets ?? event.league?.bestOfSets ?? DEFAULT_VOLLEYBALL_SET_RULES.bestOfSets,
      setScoreGoal: event.setScoreGoal ?? event.league?.setScoreGoal ?? DEFAULT_VOLLEYBALL_SET_RULES.setScoreGoal,
      winByTwo: event.winByTwo ?? event.league?.winByTwo ?? DEFAULT_VOLLEYBALL_SET_RULES.winByTwo,
      pointCap: event.pointCap ?? event.league?.pointCap ?? DEFAULT_VOLLEYBALL_SET_RULES.pointCap,
      decidingSetScoreGoal:
        event.decidingSetScoreGoal ??
        event.league?.decidingSetScoreGoal ??
        DEFAULT_VOLLEYBALL_SET_RULES.decidingSetScoreGoal,
      decidingSetPointCap:
        event.decidingSetPointCap ??
        event.league?.decidingSetPointCap ??
        DEFAULT_VOLLEYBALL_SET_RULES.decidingSetPointCap,
    };

    const periods: MatchVideoExportPeriod[] = [];
    let totalUs = 0;
    let totalThem = 0;
    let hasScoringEvents = false;
    let setsWonUs = 0;
    let setsWonThem = 0;
    const finishedVolleyballSets: MatchVideoExportPeriod[] = [];

    for (const periodNum of periodNumbers) {
      const items = periodMap.get(periodNum) || [];
      // Strictly sort by raw phone tap timestamp (ms since epoch), with deterministic tie-breakers
      items.sort((a, b) => {
        if (a.exportEvent.timestamp !== b.exportEvent.timestamp) {
          return a.exportEvent.timestamp - b.exportEvent.timestamp;
        }
        if (a.createdAtMs !== b.createdAtMs) {
          return a.createdAtMs - b.createdAtMs;
        }
        return a.exportEvent.id.localeCompare(b.exportEvent.id);
      });

      const periodEvents = items.map((i) => i.exportEvent);
      const startEvent =
        periodEvents.find((e) => e.type === 'PERIOD_START') ||
        periodEvents.find((e) => e.type === 'OVERTIME_START');
      const endEvent = [...periodEvents].reverse().find((e) => e.type === 'PERIOD_END');
      const start = startEvent ? startEvent.timestamp : null;
      const end = endEvent ? endEvent.timestamp : null;
      const label = getPeriodLabel(sport, periodNum, regulationPeriodCount);

      if (sport === 'volleyball') {
        const { rallies, trailing, score } = this.buildVolleyballRallies(periodEvents);
        const periodEntry: MatchVideoExportPeriod = {
          number: periodNum,
          label,
          start,
          end,
          finalScore: score,
          events: periodEvents,
          rallies,
          trailing,
        };
        periods.push(periodEntry);

        const ruleWinner = getVolleyballSetWinner(score[0], score[1], periodNum, vbRules);
        const isFinished =
          periodNum < maxPeriod ||
          end !== null ||
          event.status === 'completed' ||
          ruleWinner !== null;

        if (isFinished) {
          finishedVolleyballSets.push(periodEntry);
          if (score[0] > score[1]) setsWonUs++;
          else if (score[1] > score[0]) setsWonThem++;
        }
      } else if (sport === 'basketball') {
        let periodUs = 0;
        let periodThem = 0;
        for (const ev of periodEvents) {
          const delta = getBasketballPointDelta({ eventType: ev.type, payload: ev.payload });
          if (delta.team > 0 || delta.opponent > 0) hasScoringEvents = true;
          periodUs += delta.team;
          periodThem += delta.opponent;
        }
        totalUs += periodUs;
        totalThem += periodThem;

        periods.push({
          number: periodNum,
          label,
          start,
          end,
          finalScore: [periodUs, periodThem],
          events: periodEvents,
        });
      } else if (sport === 'soccer') {
        let periodUs = 0;
        let periodThem = 0;
        for (const ev of periodEvents) {
          const delta = getSoccerGoalDelta({ eventType: ev.type, payload: ev.payload });
          if (delta.team > 0 || delta.opponent > 0) hasScoringEvents = true;
          periodUs += delta.team;
          periodThem += delta.opponent;
        }
        totalUs += periodUs;
        totalThem += periodThem;

        periods.push({
          number: periodNum,
          label,
          start,
          end,
          finalScore: [periodUs, periodThem],
          events: periodEvents,
        });
      } else {
        periods.push({
          number: periodNum,
          label,
          start,
          end,
          finalScore: [0, 0],
          events: periodEvents,
        });
      }
    }

    // Optional soccer shootout score
    let shootoutScore: [number, number] | undefined;
    if (sport === 'soccer') {
      const shootoutEvents = normalizedEvents.filter((e) => e.exportEvent.type === 'SHOOTOUT_KICK');
      if (shootoutEvents.length > 0) {
        let sUs = 0;
        let sThem = 0;
        for (const item of shootoutEvents) {
          const p = item.exportEvent.payload;
          if (p['outcome'] === 'goal') {
            if (p['team'] === 'team') sUs++;
            else if (p['team'] === 'opponent') sThem++;
          }
        }
        shootoutScore = [sUs, sThem];
      }
    }

    let matchScore: [number, number];
    if (sport === 'volleyball') {
      matchScore = [setsWonUs, setsWonThem];
    } else if (hasScoringEvents) {
      matchScore = [totalUs, totalThem];
    } else {
      matchScore = [event.goalsFor ?? 0, event.goalsAgainst ?? 0];
    }

    let result: 'win' | 'loss' | 'draw' | null = null;
    if (event.status === 'completed') {
      if (matchScore[0] > matchScore[1]) {
        result = 'win';
      } else if (matchScore[0] < matchScore[1]) {
        result = 'loss';
      } else if (shootoutScore) {
        result =
          shootoutScore[0] > shootoutScore[1]
            ? 'win'
            : shootoutScore[0] < shootoutScore[1]
              ? 'loss'
              : 'draw';
      } else {
        result = 'draw';
      }
    }

    const exportedAt = new Date().toISOString();
    const match: MatchVideoExport['match'] = {
      eventId: event.id,
      team: teamName,
      opponent: opponentName,
      scheduledAt: event.scheduledAt ? new Date(event.scheduledAt).toISOString() : null,
      isHome: event.isHomeGame,
      status: event.status,
      result,
      score: matchScore,
    };

    if (sport === 'volleyball') {
      match.setsWon = [setsWonUs, setsWonThem];
      match.everyPointLogged =
        finishedVolleyballSets.length > 0 &&
        finishedVolleyballSets.every(
          (s) => getVolleyballSetWinner(s.finalScore[0], s.finalScore[1], s.number, vbRules) !== null,
        );
    }

    if (shootoutScore) {
      match.shootoutScore = shootoutScore;
    }

    const payload: MatchVideoExport = {
      format: 'apex-match-events',
      version: 1,
      sport,
      exportedAt,
      match,
      roster,
      periods,
    };

    const filename = this.buildFilename(
      teamName,
      opponentName,
      event.scheduledAt,
      exportedAt,
      timeZone,
    );
    return { payload, filename };
  }

  private buildVolleyballRallies(periodEvents: MatchVideoExportEvent[]): {
    rallies: MatchVideoExportRally[];
    trailing: MatchVideoExportEvent[];
    score: [number, number];
  } {
    const rallies: MatchVideoExportRally[] = [];
    let pending: MatchVideoExportEvent[] = [];
    let us = 0;
    let them = 0;

    for (const ev of periodEvents) {
      pending.push(ev);
      const winner = getVolleyballPointWinner({ eventType: ev.type, payload: ev.payload });
      if (winner !== null) {
        if (winner === 'us') us++;
        else them++;

        rallies.push({
          index: rallies.length + 1,
          winner,
          scoreAfter: [us, them],
          endedAt: ev.timestamp,
          events: pending,
        });
        pending = [];
      }
    }

    return {
      rallies,
      trailing: pending,
      score: [us, them],
    };
  }

  private normalizeEvent(ge: GameEventEntity): NormalizedEvent {
    const rawPayload = (ge.payload && typeof ge.payload === 'object' ? ge.payload : {}) as Record<
      string,
      unknown
    >;

    const period =
      typeof rawPayload['period'] === 'number' && Number.isFinite(rawPayload['period'])
        ? rawPayload['period']
        : Number(rawPayload['period']) || 1;

    const createdAtMs = ge.createdAt ? new Date(ge.createdAt).getTime() : 0;
    const rawTs = rawPayload['timestamp'];
    const timestamp =
      typeof rawTs === 'number' && Number.isFinite(rawTs)
        ? rawTs
        : typeof rawTs === 'string' && rawTs.trim() !== '' && Number.isFinite(Number(rawTs))
          ? Number(rawTs)
          : createdAtMs;

    const nonEmptyString = (val: unknown): string | null =>
      typeof val === 'string' && val.length > 0 ? val : null;
    const playerId =
      nonEmptyString(rawPayload['playerId']) ??
      nonEmptyString(rawPayload['scorerId']) ??
      nonEmptyString(rawPayload['assistorId']);

    const rawGameTimeMs = rawPayload['gameTimeMs'];
    const gameTimeMs =
      typeof rawGameTimeMs === 'number' && Number.isFinite(rawGameTimeMs) ? rawGameTimeMs : null;

    const remainingPayload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rawPayload)) {
      if (
        key === 'playerId' ||
        key === 'period' ||
        key === 'timestamp' ||
        key === 'gameTimeMs' ||
        key === 'minuteOccurred'
      ) {
        continue;
      }
      remainingPayload[key] = value;
    }

    const exportEvent: MatchVideoExportEvent = {
      id: ge.id,
      type: ge.eventType,
      playerId,
      timestamp,
      ...(ge.minuteOccurred !== null && ge.minuteOccurred !== undefined
        ? { minuteOccurred: ge.minuteOccurred }
        : {}),
      ...(gameTimeMs !== null ? { gameTimeMs } : {}),
      payload: remainingPayload,
    };

    return { period, createdAtMs, exportEvent };
  }

  private async buildRoster(
    lineupEntries: LineupEntryEntity[],
    gameEvents: GameEventEntity[],
  ): Promise<MatchVideoExportRosterEntry[]> {
    const rosterMap = new Map<string, MatchVideoExportRosterEntry>();

    for (const entry of lineupEntries) {
      if (!entry.player) continue;
      rosterMap.set(entry.player.id, {
        playerId: entry.player.id,
        firstName: entry.player.firstName,
        lastName: entry.player.lastName ?? '',
        jersey:
          entry.player.jerseyNumber !== null && entry.player.jerseyNumber !== undefined
            ? String(entry.player.jerseyNumber)
            : null,
        position: entry.positionName || entry.player.preferredPosition || null,
      });
    }

    const missingIds = new Set<string>();
    const playerRefKeys = [
      'playerId',
      'scorerId',
      'assistorId',
      'inPlayerId',
      'outPlayerId',
      'playerIdIn',
      'playerIdOut',
      'playerIdA',
      'playerIdB',
      'assistPlayerId',
    ];
    for (const ge of gameEvents) {
      const p = (ge.payload || {}) as Record<string, unknown>;
      for (const key of playerRefKeys) {
        const val = p[key];
        if (typeof val === 'string' && val.length > 0 && !rosterMap.has(val)) {
          missingIds.add(val);
        }
      }
    }

    if (missingIds.size > 0) {
      const extraPlayers = await this.playerRepo.find({
        where: { id: In(Array.from(missingIds)) },
      });
      for (const player of extraPlayers) {
        rosterMap.set(player.id, {
          playerId: player.id,
          firstName: player.firstName,
          lastName: player.lastName ?? '',
          jersey:
            player.jerseyNumber !== null && player.jerseyNumber !== undefined
              ? String(player.jerseyNumber)
              : null,
          position: player.preferredPosition || null,
        });
      }
    }

    return Array.from(rosterMap.values()).sort((a, b) => {
      const numA = a.jersey !== null ? Number(a.jersey) : Number.POSITIVE_INFINITY;
      const numB = b.jersey !== null ? Number(b.jersey) : Number.POSITIVE_INFINITY;
      if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
        return numA - numB;
      }
      if (a.lastName !== b.lastName) return a.lastName.localeCompare(b.lastName);
      return a.firstName.localeCompare(b.firstName);
    });
  }

  private buildFilename(
    teamName: string,
    opponentName: string,
    scheduledAt: Date | null,
    exportedAtIso: string,
    timeZone?: string,
  ): string {
    const sanitize = (str: string): string =>
      str
        .replace(/[/\\?%*:|"<>]/g, '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'Match';

    const dateRef = scheduledAt ? new Date(scheduledAt) : new Date(exportedAtIso);
    const formattedDate = this.formatDateForFilename(dateRef, timeZone);

    return `${sanitize(teamName)} vs ${sanitize(opponentName)} ${formattedDate}.apex.json`;
  }

  private formatDateForFilename(date: Date, timeZone?: string): string {
    if (timeZone) {
      try {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).formatToParts(date);
        const year = parts.find((p) => p.type === 'year')?.value;
        const month = parts.find((p) => p.type === 'month')?.value;
        const day = parts.find((p) => p.type === 'day')?.value;
        if (year && month && day) {
          return `${year}-${month}-${day}`;
        }
      } catch {
        // Invalid IANA timezone; fall back to UTC date below
      }
    }

    const yyyy = date.getUTCFullYear();
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
}
