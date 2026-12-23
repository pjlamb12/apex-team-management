import { Injectable, Optional } from '@nestjs/common';
import { Parser } from 'json2csv';
import { PerformanceMetricsService, PlayerPerformanceMetrics } from '../performance-metrics.service';
import { PlayingTimeService } from '../playing-time.service';
import { ExportOptionsDto, ExportGranularity } from '../dto/export-options.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEntity } from '../../entities/event.entity';
import { TeamEntity } from '../../entities/team.entity';
import { Repository } from 'typeorm';

@Injectable()
export class CsvExportService {
  constructor(
    private readonly performanceMetricsService: PerformanceMetricsService,
    private readonly playingTimeService: PlayingTimeService,
    @InjectRepository(EventEntity)
    private readonly eventRepo: Repository<EventEntity>,
    @Optional()
    @InjectRepository(TeamEntity)
    private readonly teamRepo?: Repository<TeamEntity>,
  ) {}

  async generate(teamId: string, options: ExportOptionsDto): Promise<string> {
    const sportName = await this.getSportName(teamId);
    if (options.granularity === ExportGranularity.PER_GAME) {
      return this.generatePerGame(teamId, sportName, options.seasonId);
    }
    return this.generateAggregated(teamId, sportName, options.seasonId);
  }

  private async getSportName(teamId: string): Promise<string> {
    if (!this.teamRepo) {
      return 'Soccer';
    }
    const team = await this.teamRepo.findOne({
      where: { id: teamId },
      relations: ['sport'],
    });
    return team?.sport?.name || 'Soccer';
  }

  private buildRow(
    sportName: string,
    m: PlayerPerformanceMetrics,
    minutes: number,
    includeGamesPlayed: boolean,
  ): Record<string, any> {
    const playerName = [m.firstName, m.lastName].filter(Boolean).join(' ');

    if (sportName === 'Volleyball') {
      const hits = m.hits || 0;
      const kills = m.kills || 0;
      const hittingErrors = m.hittingErrors || 0;
      const hittingPct = hits > 0 ? ((kills - hittingErrors) / hits).toFixed(3) : '.000';
      const passCount = m.passCount || 0;
      const passAvg = passCount > 0 ? ((m.passScoreSum || 0) / passCount).toFixed(2) : '-';
      return {
        'Player Name': playerName,
        Kills: kills,
        'Hitting Attempts': hits,
        'Hitting Errors': hittingErrors,
        'Hitting %': hittingPct,
        Aces: m.aces || 0,
        'Service Errors': m.serviceErrors || 0,
        Digs: m.digs || 0,
        'Solo Blocks': m.blocks || 0,
        'Block Assists': m.blockAssists || 0,
        'Block Touches': m.blockTouches || 0,
        'Pass Count': passCount,
        'Pass Avg': passAvg,
        ...(includeGamesPlayed ? { 'Games Played': m.gamesPlayed } : {}),
      };
    }

    if (sportName === 'Basketball') {
      return {
        'Player Name': playerName,
        Points: m.points || 0,
        'FG Made': m.fgMade || 0,
        'FG Att': m.fgAttempted || 0,
        '3PT Made': m.fg3Made || 0,
        '3PT Att': m.fg3Attempted || 0,
        'FT Made': m.ftMade || 0,
        'FT Att': m.ftAttempted || 0,
        Rebounds: m.reboundsTotal || 0,
        Assists: m.assists || 0,
        Steals: m.steals || 0,
        Blocks: m.blocks || 0,
        Turnovers: m.turnovers || 0,
        Fouls: m.personalFouls || 0,
        ...(includeGamesPlayed
          ? { 'Games Played': m.gamesPlayed, 'Total Minutes': minutes }
          : { 'Minutes Played': minutes }),
      };
    }

    return {
      'Player Name': playerName,
      Goals: m.goals,
      Assists: m.assists,
      'Blocked Shots': m.blockedShots,
      'Blocked Penalty Kicks': m.blockedPenaltyKicks,
      'Yellow Cards': m.yellowCards,
      'Red Cards': m.redCards,
      ...(includeGamesPlayed
        ? { 'Games Played': m.gamesPlayed, 'Total Minutes': minutes }
        : { 'Minutes Played': minutes }),
    };
  }

  private getFields(sportName: string, perGame: boolean): string[] {
    const prefix = perGame ? ['Date', 'Opponent', 'Player Name'] : ['Player Name'];

    if (sportName === 'Volleyball') {
      return [
        ...prefix,
        'Kills',
        'Hitting Attempts',
        'Hitting Errors',
        'Hitting %',
        'Aces',
        'Service Errors',
        'Digs',
        'Solo Blocks',
        'Block Assists',
        'Block Touches',
        'Pass Count',
        'Pass Avg',
        ...(perGame ? [] : ['Games Played']),
      ];
    }

    if (sportName === 'Basketball') {
      return [
        ...prefix,
        'Points',
        'FG Made',
        'FG Att',
        '3PT Made',
        '3PT Att',
        'FT Made',
        'FT Att',
        'Rebounds',
        'Assists',
        'Steals',
        'Blocks',
        'Turnovers',
        'Fouls',
        ...(perGame ? ['Minutes Played'] : ['Games Played', 'Total Minutes']),
      ];
    }

    return [
      ...prefix,
      'Goals',
      'Assists',
      'Blocked Shots',
      'Blocked Penalty Kicks',
      'Yellow Cards',
      'Red Cards',
      ...(perGame ? ['Minutes Played'] : ['Games Played', 'Total Minutes']),
    ];
  }

  private async generateAggregated(teamId: string, sportName: string, seasonId?: string): Promise<string> {
    const metrics = await this.performanceMetricsService.getTeamMetrics(teamId, seasonId);
    const playtimes = await this.playingTimeService.calculateForTeam(teamId, seasonId);

    const data = metrics.map((m) => {
      const playtime = playtimes[m.playerId];
      const minutes = playtime ? Math.floor(playtime.totalSeconds / 60) : 0;
      return this.buildRow(sportName, m, minutes, true);
    });

    const fields = this.getFields(sportName, false);
    const parser = new Parser({ fields });
    return parser.parse(data);
  }

  private async generatePerGame(teamId: string, sportName: string, seasonId?: string): Promise<string> {
    const events = await this.eventRepo.find({
      where: seasonId ? { seasonId, type: 'game' } : { season: { teamId }, type: 'game' },
      order: { scheduledAt: 'ASC' },
      relations: ['season', 'season.team'],
    });

    const allData: any[] = [];

    for (const event of events) {
      const metrics = await this.performanceMetricsService.getEventMetrics(teamId, event.id);
      const playtimes = await this.playingTimeService.calculateForEvent(event.id);

      metrics.forEach((m) => {
        const playtime = playtimes[m.playerId];
        // Only include players who were present or had some stats/time
        if (m.gamesPlayed > 0 || (playtime && playtime.totalSeconds > 0)) {
          const minutes = playtime ? Math.floor(playtime.totalSeconds / 60) : 0;
          allData.push({
            Date: event.scheduledAt ? event.scheduledAt.toISOString().split('T')[0] : 'N/A',
            Opponent: event.opponent || 'N/A',
            ...this.buildRow(sportName, m, minutes, false),
          });
        }
      });
    }

    const fields = this.getFields(sportName, true);
    const parser = new Parser({ fields });
    return parser.parse(allData);
  }
}
