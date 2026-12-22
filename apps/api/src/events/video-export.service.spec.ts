import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TeamRole } from '@apex-team/shared/util/models';
import { TEAM_ROLE_KEY } from '../auth/decorators/team-role.decorator';
import { EventsController } from './events.controller';
import { VideoExportService } from './video-export.service';

describe('VideoExportService', () => {
  let service: VideoExportService;
  let eventRepo: any;
  let gameEventRepo: any;
  let lineupRepo: any;
  let playerRepo: any;

  const teamId = 'team-1';
  const eventId = 'event-1';

  const basePlayer = (id: string, firstName: string, lastName: string, jerseyNumber: number, preferredPosition: string) => ({
    id,
    firstName,
    lastName,
    jerseyNumber,
    preferredPosition,
  });

  beforeEach(() => {
    eventRepo = { findOne: vi.fn() };
    gameEventRepo = { find: vi.fn().mockResolvedValue([]) };
    lineupRepo = { find: vi.fn().mockResolvedValue([]) };
    playerRepo = { find: vi.fn().mockResolvedValue([]) };
    service = new VideoExportService(eventRepo, gameEventRepo, lineupRepo, playerRepo);
  });

  it('throws NotFoundException when event does not exist or belongs to another team', async () => {
    eventRepo.findOne.mockResolvedValue(null);
    await expect(service.generateExport(teamId, eventId)).rejects.toThrow(NotFoundException);

    eventRepo.findOne.mockResolvedValue({ id: eventId, type: 'game', season: { teamId: 'other-team' } });
    await expect(service.generateExport(teamId, eventId)).rejects.toThrow(NotFoundException);
  });

  it('throws BadRequestException for non-game events (practice, tryout)', async () => {
    eventRepo.findOne.mockResolvedValue({
      id: eventId,
      type: 'practice',
      season: { teamId, team: { name: 'Club 14 Black', sport: { name: 'Volleyball' } } },
    });

    await expect(service.generateExport(teamId, eventId)).rejects.toThrow(BadRequestException);
  });

  it('exports a volleyball match grouped into rallies with scoreAfter, trailing events, and everyPointLogged=true', async () => {
    eventRepo.findOne.mockResolvedValue({
      id: eventId,
      type: 'game',
      opponent: 'Rival 14 Blue',
      scheduledAt: new Date('2026-12-06T22:00:00Z'),
      isHomeGame: true,
      status: 'completed',
      league: {
        bestOfSets: 3,
        setScoreGoal: 2,
        winByTwo: true,
        pointCap: null,
        decidingSetScoreGoal: 2,
        decidingSetPointCap: null,
      },
      season: {
        teamId,
        team: { name: 'Club 14 Black', sport: { name: 'Volleyball' } },
      },
    });

    const p1 = basePlayer('p1', 'Emma', 'Lamb', 12, 'OH');
    lineupRepo.find.mockResolvedValue([
      { player: p1, playerId: 'p1', positionName: 'OH', slotIndex: 0, status: 'starting' },
    ]);

    // Intentionally out-of-order rows with raw timestamps to verify timestamp sorting (not gameTimeMs)
    // Also log KILL using only scorerId (console player-action path) to verify playerId fallback
    gameEventRepo.find.mockResolvedValue([
      { id: 'e1', eventType: 'PERIOD_START', minuteOccurred: 0, payload: { period: 1, timestamp: 1765058400123 }, createdAt: new Date(1765058400123) },
      { id: 'e3', eventType: 'KILL', minuteOccurred: 0, payload: { period: 1, scorerId: 'p1', timestamp: 1765058431000, gameTimeMs: 0 }, createdAt: new Date(1765058431000) },
      { id: 'e2', eventType: 'SERVE_RECEIVE', minuteOccurred: 0, payload: { period: 1, playerId: 'p1', timestamp: 1765058425000, score: 3 }, createdAt: new Date(1765058425000) },
      // Overpass score 0 should NOT end rally
      { id: 'e4', eventType: 'SERVE_RECEIVE', minuteOccurred: 0, payload: { period: 1, playerId: 'p1', timestamp: 1765058440000, score: 0, isOverpass: true }, createdAt: new Date(1765058440000) },
      // Non-overpass score 0 ends rally for opponent
      { id: 'e5', eventType: 'SERVE_RECEIVE', minuteOccurred: 0, payload: { period: 1, playerId: 'p1', timestamp: 1765058445000, score: 0 }, createdAt: new Date(1765058445000) },
      // Lineup event inside rally + BLOCK wins point (2-1 -> needs win by 2)
      { id: 'e6', eventType: 'SUB', minuteOccurred: 0, payload: { period: 1, timestamp: 1765058450000, inPlayerId: 'p1', outPlayerId: 'p2' }, createdAt: new Date(1765058450000) },
      { id: 'e7', eventType: 'BLOCK', minuteOccurred: 0, payload: { period: 1, playerId: 'p1', timestamp: 1765058455000 }, createdAt: new Date(1765058455000) },
      // Team point wins set 3-1
      { id: 'e8', eventType: 'POINT_WON', minuteOccurred: 0, payload: { period: 1, timestamp: 1765058460000 }, createdAt: new Date(1765058460000) },
      // Trailing events after final point
      { id: 'e9', eventType: 'TIMEOUT', minuteOccurred: 0, payload: { period: 1, timestamp: 1765058465000, team: 'opponent' }, createdAt: new Date(1765058465000) },
      { id: 'e10', eventType: 'PERIOD_END', minuteOccurred: 0, payload: { period: 1, timestamp: 1765058470000 }, createdAt: new Date(1765058470000) },
    ]);

    const { payload, filename } = await service.generateExport(teamId, eventId);

    expect(filename).toBe('Club 14 Black vs Rival 14 Blue 2026-12-06.apex.json');
    expect(payload.format).toBe('apex-match-events');
    expect(payload.version).toBe(1);
    expect(payload.sport).toBe('volleyball');
    expect(payload.match.result).toBe('win');
    expect(payload.match.score).toEqual([1, 0]);
    expect(payload.match.setsWon).toEqual([1, 0]);
    expect(payload.match.everyPointLogged).toBe(true);
    expect(payload.roster).toEqual([
      { playerId: 'p1', firstName: 'Emma', lastName: 'Lamb', jersey: '12', position: 'OH' },
    ]);

    expect(payload.periods).toHaveLength(1);
    const set1 = payload.periods[0];
    expect(set1.number).toBe(1);
    expect(set1.label).toBe('Set 1');
    expect(set1.start).toBe(1765058400123);
    expect(set1.end).toBe(1765058470000);
    expect(set1.finalScore).toEqual([3, 1]);
    expect(set1.rallies).toHaveLength(4);

    // Rally 1: PERIOD_START + SERVE_RECEIVE(3) + KILL (timestamp order preserved)
    expect(set1.rallies![0]).toMatchObject({
      index: 1,
      winner: 'us',
      scoreAfter: [1, 0],
      endedAt: 1765058431000,
    });
    expect(set1.rallies![0].events.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(set1.rallies![0].events[1].payload).toEqual({ score: 3 });
    expect(set1.rallies![0].events[2]).toMatchObject({
      id: 'e3',
      type: 'KILL',
      playerId: 'p1',
      payload: { scorerId: 'p1' },
    });

    // Rally 2: overpass stays in rally, non-overpass 0 closes for them
    expect(set1.rallies![1]).toMatchObject({
      index: 2,
      winner: 'them',
      scoreAfter: [1, 1],
      endedAt: 1765058445000,
    });
    expect(set1.rallies![1].events.map((e) => e.id)).toEqual(['e4', 'e5']);

    // Rally 3: SUB stays inside the rally it fell in, BLOCK closes for us
    expect(set1.rallies![2]).toMatchObject({
      index: 3,
      winner: 'us',
      scoreAfter: [2, 1],
      endedAt: 1765058455000,
    });
    expect(set1.rallies![2].events.map((e) => e.id)).toEqual(['e6', 'e7']);

    // Rally 4: POINT_WON has playerId: null
    expect(set1.rallies![3]).toMatchObject({
      index: 4,
      winner: 'us',
      scoreAfter: [3, 1],
      endedAt: 1765058460000,
    });
    expect(set1.rallies![3].events[0].playerId).toBeNull();

    // Trailing events after the last point
    expect(set1.trailing!.map((e) => e.id)).toEqual(['e9', 'e10']);
  });

  it('sets everyPointLogged=false when a finished volleyball set falls short of set-win score', async () => {
    eventRepo.findOne.mockResolvedValue({
      id: eventId,
      type: 'game',
      opponent: 'Rival',
      scheduledAt: new Date('2026-12-06T22:00:00Z'),
      isHomeGame: true,
      status: 'completed',
      league: null, // defaults to 25 win-by-2
      season: {
        teamId,
        team: { name: 'Club 14 Black', sport: { name: 'Volleyball' } },
      },
    });

    gameEventRepo.find.mockResolvedValue([
      { id: 'e1', eventType: 'KILL', minuteOccurred: 0, payload: { period: 1, playerId: 'p1', timestamp: 1000 }, createdAt: new Date(1000) },
      { id: 'e2', eventType: 'HITTING_ERROR', minuteOccurred: 0, payload: { period: 1, playerId: 'p1', timestamp: 2000 }, createdAt: new Date(2000) },
      { id: 'e3', eventType: 'PERIOD_END', minuteOccurred: 0, payload: { period: 1, timestamp: 3000 }, createdAt: new Date(3000) },
    ]);

    const { payload } = await service.generateExport(teamId, eventId);
    expect(payload.match.everyPointLogged).toBe(false);
    expect(payload.periods[0].finalScore).toEqual([1, 1]);
  });

  it('exports a soccer match across periods with goals, shootoutScore, and raw timestamps', async () => {
    eventRepo.findOne.mockResolvedValue({
      id: eventId,
      type: 'game',
      opponentRef: { name: 'United FC' },
      scheduledAt: new Date('2026-10-15T18:00:00Z'),
      isHomeGame: false,
      status: 'completed',
      periodCount: 2,
      season: {
        teamId,
        team: { name: 'Apex 2012', sport: { name: 'Soccer' } },
      },
    });

    gameEventRepo.find.mockResolvedValue([
      { id: 's1', eventType: 'PERIOD_START', minuteOccurred: 0, payload: { period: 1, timestamp: 1700000000000, gameTimeMs: 0 }, createdAt: new Date(1700000000000) },
      { id: 's2', eventType: 'GOAL', minuteOccurred: 14, payload: { period: 1, scorerId: 'p1', timestamp: 1700000840000, gameTimeMs: 840000, assistorId: 'p2' }, createdAt: new Date(1700000840000) },
      { id: 's2b', eventType: 'ASSIST', minuteOccurred: 14, payload: { period: 1, assistorId: 'p2', timestamp: 1700000840500, gameTimeMs: 840500 }, createdAt: new Date(1700000840500) },
      { id: 's3', eventType: 'PERIOD_END', minuteOccurred: 35, payload: { period: 1, timestamp: 1700002100000, gameTimeMs: 2100000 }, createdAt: new Date(1700002100000) },
      { id: 's4', eventType: 'OPPONENT_GOAL', minuteOccurred: 50, payload: { period: 2, timestamp: 1700003600000, gameTimeMs: 3000000 }, createdAt: new Date(1700003600000) },
      { id: 's5', eventType: 'SHOOTOUT_KICK', minuteOccurred: 70, payload: { period: 2, timestamp: 1700005000000, team: 'team', outcome: 'goal', playerId: 'p1' }, createdAt: new Date(1700005000000) },
    ]);

    playerRepo.find.mockResolvedValue([
      basePlayer('p1', 'Maya', 'Smith', 10, 'FW'),
      { id: 'p2', firstName: 'Leo', lastName: null, jerseyNumber: 7, preferredPosition: 'MF' },
    ]);

    const { payload, filename } = await service.generateExport(teamId, eventId);

    expect(filename).toBe('Apex 2012 vs United FC 2026-10-15.apex.json');
    expect(payload.sport).toBe('soccer');
    expect(payload.match.score).toEqual([1, 1]);
    expect(payload.match.shootoutScore).toEqual([1, 0]);
    expect(payload.match.result).toBe('win');
    expect(payload.match.setsWon).toBeUndefined();
    expect(payload.match.everyPointLogged).toBeUndefined();
    expect(payload.roster).toHaveLength(2);
    expect(payload.roster.find((p) => p.playerId === 'p2')?.lastName).toBe('');
    expect(payload.periods).toHaveLength(2);
    expect(payload.periods[0].label).toBe('1H');
    expect(payload.periods[0].finalScore).toEqual([1, 0]);
    expect(payload.periods[0].rallies).toBeUndefined();
    expect(payload.periods[0].events[1]).toMatchObject({
      id: 's2',
      type: 'GOAL',
      playerId: 'p1',
      timestamp: 1700000840000,
      minuteOccurred: 14,
      gameTimeMs: 840000,
      payload: { scorerId: 'p1', assistorId: 'p2' },
    });
    expect(payload.periods[0].events[2]).toMatchObject({
      id: 's2b',
      type: 'ASSIST',
      playerId: 'p2',
      timestamp: 1700000840500,
      minuteOccurred: 14,
      gameTimeMs: 840500,
      payload: { assistorId: 'p2' },
    });
    expect(payload.periods[1].label).toBe('2H');
    expect(payload.periods[1].finalScore).toEqual([0, 1]);
  });

  it('exports a basketball match with quarter breakdown and point totals', async () => {
    eventRepo.findOne.mockResolvedValue({
      id: eventId,
      type: 'game',
      opponent: 'Hoops Academy',
      scheduledAt: new Date('2026-11-10T19:00:00Z'),
      isHomeGame: true,
      status: 'completed',
      periodCount: 4,
      season: {
        teamId,
        team: { name: 'Apex Hoops', sport: { name: 'Basketball' } },
      },
    });

    gameEventRepo.find.mockResolvedValue([
      { id: 'b1', eventType: 'MADE_3PT', minuteOccurred: 2, payload: { period: 1, playerId: 'p1', assistorId: 'p2', timestamp: 1700000100000, x: 25, y: 80 }, createdAt: new Date(1700000100000) },
      { id: 'b2', eventType: 'OPPONENT_SCORE', minuteOccurred: 3, payload: { period: 1, timestamp: 1700000200000, points: 2 }, createdAt: new Date(1700000200000) },
      { id: 'b3', eventType: 'MADE_2PT', minuteOccurred: 9, payload: { period: 2, playerId: 'p1', timestamp: 1700000900000 }, createdAt: new Date(1700000900000) },
    ]);

    const { payload } = await service.generateExport(teamId, eventId);

    expect(payload.sport).toBe('basketball');
    expect(payload.match.score).toEqual([5, 2]);
    expect(payload.match.result).toBe('win');
    expect(payload.periods.map((p) => ({ label: p.label, finalScore: p.finalScore }))).toEqual([
      { label: 'Q1', finalScore: [3, 2] },
      { label: 'Q2', finalScore: [2, 0] },
    ]);
    // Shooter stays top-level playerId while assistorId remains in payload
    expect(payload.periods[0].events[0].playerId).toBe('p1');
    expect(payload.periods[0].events[0].payload).toEqual({ assistorId: 'p2', x: 25, y: 80 });
  });

  it('sets Content-Disposition attachment header and restricts roles to HEAD_COACH and ASSISTANT on EventsController.exportForVideo', async () => {
    const roles = Reflect.getMetadata(TEAM_ROLE_KEY, EventsController.prototype.exportForVideo);
    expect(roles).toEqual([TeamRole.HEAD_COACH, TeamRole.ASSISTANT]);

    const mockVideoExportService = {
      generateExport: vi.fn().mockResolvedValue({
        payload: { format: 'apex-match-events', version: 1 },
        filename: 'Club 14 Black vs Rival 2026-12-06.apex.json',
      }),
    };
    const controller = new EventsController(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      mockVideoExportService as any,
    );

    const res = {
      set: vi.fn(),
      send: vi.fn((body) => body),
    };

    await controller.exportForVideo(teamId, eventId, res as any, 'America/Denver');

    expect(mockVideoExportService.generateExport).toHaveBeenCalledWith(teamId, eventId, 'America/Denver');
    expect(res.set).toHaveBeenCalledWith({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="Club 14 Black vs Rival 2026-12-06.apex.json"',
      'Access-Control-Expose-Headers': 'Content-Disposition',
    });
    expect(res.send).toHaveBeenCalledWith(JSON.stringify({ format: 'apex-match-events', version: 1 }, null, 2));
  });

  it('uses "unknown" sport when team has no sport and respects tz query param for evening local dates', async () => {
    eventRepo.findOne.mockResolvedValue({
      id: eventId,
      type: 'game',
      opponent: 'Night Owls',
      // 7:00 PM MST on Dec 6 = 02:00 UTC on Dec 7
      scheduledAt: new Date('2026-12-07T02:00:00Z'),
      isHomeGame: true,
      status: 'in_progress',
      season: {
        teamId,
        team: { name: 'Apex Club', sport: null },
      },
    });

    gameEventRepo.find.mockResolvedValue([
      { id: 'ot1', eventType: 'OVERTIME_START', minuteOccurred: 1, payload: { period: 3, timestamp: 1700009999000 }, createdAt: new Date(1700009999000) },
    ]);

    const { payload, filename } = await service.generateExport(teamId, eventId, 'America/Denver');

    expect(payload.sport).toBe('unknown');
    expect(filename).toBe('Apex Club vs Night Owls 2026-12-06.apex.json');
    expect(payload.periods[0].start).toBe(1700009999000);
  });
});
