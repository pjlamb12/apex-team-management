import { Test, TestingModule } from '@nestjs/testing';
import { CsvExportService } from './csv-export.service';
import { PerformanceMetricsService } from '../performance-metrics.service';
import { PlayingTimeService } from '../playing-time.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEntity } from '../../entities/event.entity';
import { TeamEntity } from '../../entities/team.entity';
import { ExportFormat, ExportGranularity } from '../dto/export-options.dto';
import { vi, describe, it, expect, beforeEach } from 'vitest';

describe('CsvExportService', () => {
  let service: CsvExportService;
  let performanceMetricsService: PerformanceMetricsService;
  let playingTimeService: PlayingTimeService;
  let eventRepo: any;
  let teamRepo: any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CsvExportService,
        {
          provide: PerformanceMetricsService,
          useValue: {
            getTeamMetrics: vi.fn(),
            getEventMetrics: vi.fn(),
          },
        },
        {
          provide: PlayingTimeService,
          useValue: {
            calculateForTeam: vi.fn(),
            calculateForEvent: vi.fn(),
          },
        },
        {
          provide: getRepositoryToken(EventEntity),
          useValue: {
            find: vi.fn(),
          },
        },
        {
          provide: getRepositoryToken(TeamEntity),
          useValue: {
            findOne: vi.fn().mockResolvedValue({ id: 'team-1', sport: { name: 'Soccer' } }),
          },
        },
      ],
    }).compile();

    service = module.get<CsvExportService>(CsvExportService);
    performanceMetricsService = module.get<PerformanceMetricsService>(PerformanceMetricsService);
    playingTimeService = module.get<PlayingTimeService>(PlayingTimeService);
    eventRepo = module.get(getRepositoryToken(EventEntity));
    teamRepo = module.get(getRepositoryToken(TeamEntity));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generate', () => {
    const teamId = 'team-1';

    it('should generate aggregated CSV', async () => {
      vi.spyOn(performanceMetricsService, 'getTeamMetrics').mockResolvedValue([
        { playerId: 'p1', firstName: 'John', lastName: 'Doe', preferredPosition: 'Goalkeeper', goals: 1, assists: 1, blockedShots: 0, blockedPenaltyKicks: 0, yellowCards: 0, redCards: 0, gamesPlayed: 1 }
      ] as any);
      vi.spyOn(playingTimeService, 'calculateForTeam').mockResolvedValue({
        p1: { playerId: 'p1', totalSeconds: 3600, positionSeconds: {} }
      } as any);

      const result = await service.generate(teamId, { format: ExportFormat.CSV, granularity: ExportGranularity.AGGREGATED });
      
      expect(result).toContain('"Player Name","Goals","Assists","Blocked Shots","Blocked Penalty Kicks","Yellow Cards","Red Cards","Games Played","Total Minutes"');
      expect(result).toContain('"John Doe",1,1,0,0,0,0,1,60');
    });

    it('should generate per-game CSV', async () => {
      const mockEvent = { id: 'e1', scheduledAt: new Date('2024-01-01'), opponent: 'Rivals' };
      vi.spyOn(eventRepo, 'find').mockResolvedValue([mockEvent]);
      vi.spyOn(performanceMetricsService, 'getEventMetrics').mockResolvedValue([
        { playerId: 'p1', firstName: 'John', lastName: 'Doe', preferredPosition: 'Goalkeeper', goals: 1, assists: 0, blockedShots: 0, blockedPenaltyKicks: 0, yellowCards: 0, redCards: 0, gamesPlayed: 1 }
      ] as any);
      vi.spyOn(playingTimeService, 'calculateForEvent').mockResolvedValue({
        p1: { playerId: 'p1', totalSeconds: 1800, positionSeconds: {} }
      } as any);

      const result = await service.generate(teamId, { format: ExportFormat.CSV, granularity: ExportGranularity.PER_GAME });
      
      expect(result).toContain('"Date","Opponent","Player Name","Goals","Assists","Blocked Shots","Blocked Penalty Kicks","Yellow Cards","Red Cards","Minutes Played"');
      expect(result).toContain('"2024-01-01","Rivals","John Doe",1,0,0,0,0,0,30');
    });

    it('should generate volleyball-specific CSV columns without soccer stats', async () => {
      vi.spyOn(teamRepo, 'findOne').mockResolvedValue({ id: teamId, sport: { name: 'Volleyball' } });
      vi.spyOn(performanceMetricsService, 'getTeamMetrics').mockResolvedValue([
        { playerId: 'p1', firstName: 'Dani', lastName: 'Drews', kills: 12, hits: 24, hittingErrors: 2, aces: 3, serviceErrors: 1, digs: 8, blocks: 2, blockAssists: 3, blockTouches: 1, passCount: 10, passScoreSum: 24, gamesPlayed: 2 }
      ] as any);
      vi.spyOn(playingTimeService, 'calculateForTeam').mockResolvedValue({});

      const result = await service.generate(teamId, { format: ExportFormat.CSV, granularity: ExportGranularity.AGGREGATED });

      expect(result).toContain('"Player Name","Kills","Hitting Attempts","Hitting Errors","Hitting %","Aces","Service Errors","Digs","Solo Blocks","Block Assists","Block Touches","Pass Count","Pass Avg","Games Played"');
      expect(result).not.toContain('Yellow Cards');
      expect(result).not.toContain('Goals');
    });

    it('should generate basketball-specific CSV columns without soccer stats', async () => {
      vi.spyOn(teamRepo, 'findOne').mockResolvedValue({ id: teamId, sport: { name: 'Basketball' } });
      vi.spyOn(performanceMetricsService, 'getTeamMetrics').mockResolvedValue([
        { playerId: 'p1', firstName: 'Steph', lastName: 'Curry', points: 28, fgMade: 10, fgAttempted: 18, fg3Made: 6, fg3Attempted: 11, ftMade: 2, ftAttempted: 2, reboundsTotal: 5, assists: 7, steals: 2, blocks: 0, turnovers: 2, personalFouls: 1, gamesPlayed: 1 }
      ] as any);
      vi.spyOn(playingTimeService, 'calculateForTeam').mockResolvedValue({
        p1: { playerId: 'p1', totalSeconds: 1800, positionSeconds: {} }
      } as any);

      const result = await service.generate(teamId, { format: ExportFormat.CSV, granularity: ExportGranularity.AGGREGATED });

      expect(result).toContain('"Player Name","Points","FG Made","FG Att","3PT Made","3PT Att","FT Made","FT Att","Rebounds","Assists","Steals","Blocks","Turnovers","Fouls","Games Played","Total Minutes"');
      expect(result).not.toContain('Yellow Cards');
      expect(result).not.toContain('Goals');
    });
  });
});
