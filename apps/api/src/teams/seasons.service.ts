import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, MoreThanOrEqual } from 'typeorm';
import { SeasonEntity } from '../entities/season.entity';
import { EventEntity } from '../entities/event.entity';
import { GameEventEntity } from '../entities/game-event.entity';
import { LeagueEntity } from '../entities/league.entity';
import { CreateSeasonDto } from './dto/create-season.dto';
import { UpdateSeasonDto } from './dto/update-season.dto';
import { SeasonStats } from './dto/season-stats.dto';

@Injectable()
export class SeasonsService {
  constructor(
    @InjectRepository(SeasonEntity)
    private readonly seasonRepo: Repository<SeasonEntity>,
    private readonly dataSource: DataSource,
  ) {}

  async getSeasonStats(teamId: string, seasonId: string, leagueId?: string): Promise<SeasonStats> {
    const season = await this.seasonRepo.findOne({
      where: { id: seasonId, teamId },
    });
    if (!season) {
      throw new NotFoundException(
        `Season ${seasonId} not found for team ${teamId}`,
      );
    }

    const whereClause: any = { seasonId: seasonId, type: 'game', status: 'completed' };
    if (leagueId) {
      whereClause.leagueId = leagueId;
    }

    // Fetch all games matching filter for the season to calculate aggregate stats
    const games = await this.dataSource.getRepository(EventEntity).find({
      where: whereClause,
    });

    const stats: SeasonStats = {
      wins: 0,
      losses: 0,
      draws: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
    };

    for (const game of games) {
      let gFor = game.goalsFor;
      let gAgainst = game.goalsAgainst;

      // If manual scores are not set, try to derive them from the event logs
      if (gFor === null || gAgainst === null) {
        const counts = await this.dataSource.getRepository(GameEventEntity).find({
          where: { eventId: game.id },
        });

        const logFor = counts.filter(e => e.eventType === 'GOAL' || e.eventType === 'OPPONENT_OWN_GOAL').length;
        const logAgainst = counts.filter(e => e.eventType === 'OPPONENT_GOAL' || e.eventType === 'OWN_GOAL').length;

        // Only use logs if there is actually data there, otherwise skip "empty" scheduled games
        if (gFor === null && (logFor > 0 || logAgainst > 0 || game.status === 'completed')) {
          gFor = logFor;
        }
        if (gAgainst === null && (logFor > 0 || logAgainst > 0 || game.status === 'completed')) {
          gAgainst = logAgainst;
        }
      }

      // If we still have no score data, skip this game (e.g. it is in the future)
      if (gFor === null || gAgainst === null) {
        continue;
      }

      stats.goalsFor += gFor;
      stats.goalsAgainst += gAgainst;

      if (gFor > gAgainst) {
        stats.wins++;
      } else if (gFor < gAgainst) {
        stats.losses++;
      } else {
        stats.draws++;
      }
    }

    stats.goalDifference = stats.goalsFor - stats.goalsAgainst;
    return stats;
  }

  async create(dto: CreateSeasonDto): Promise<SeasonEntity> {
    return this.dataSource.transaction(async (manager) => {
      const normalized: Record<string, any> = { ...dto };
      if (dto.defaultHomeColor !== undefined) {
        normalized['defaultHomeColor'] = dto.defaultHomeColor?.trim() || null;
      }
      if (dto.defaultAwayColor !== undefined) {
        normalized['defaultAwayColor'] = dto.defaultAwayColor?.trim() || null;
      }
      const season = manager.create(SeasonEntity, normalized);
      
      if (dto.isActive) {
        await manager.update(
          SeasonEntity,
          { teamId: dto.teamId },
          { isActive: false },
        );
      }
      
      const savedSeason = await manager.save(season);

      // Auto-create default "General" league for the new season
      const league = manager.create(LeagueEntity, {
        seasonId: savedSeason.id,
        name: `${savedSeason.name} - General`,
        type: 'league',
        isActive: true,
      });
      await manager.save(league);

      return savedSeason;
    });
  }

  async findAllForTeam(teamId: string): Promise<SeasonEntity[]> {
    return this.seasonRepo.find({
      where: { teamId },
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<SeasonEntity> {
    const season = await this.seasonRepo.findOne({ where: { id } });
    if (!season) throw new NotFoundException(`Season ${id} not found`);
    return season;
  }

  async update(id: string, dto: UpdateSeasonDto): Promise<SeasonEntity> {
    return this.dataSource.transaction(async (manager) => {
      const season = await manager.findOne(SeasonEntity, { where: { id } });
      if (!season) throw new NotFoundException(`Season ${id} not found`);

      if (dto.isActive) {
        await manager.update(
          SeasonEntity,
          { teamId: season.teamId },
          { isActive: false },
        );
      }

      const normalized: Record<string, any> = { ...dto };
      if (dto.defaultHomeColor !== undefined) {
        normalized['defaultHomeColor'] = dto.defaultHomeColor?.trim() || null;
      }
      if (dto.defaultAwayColor !== undefined) {
        normalized['defaultAwayColor'] = dto.defaultAwayColor?.trim() || null;
      }
      Object.assign(season, normalized);
      return manager.save(season);
    });
  }

  async remove(id: string): Promise<void> {
    const season = await this.findOne(id);

    const eventsCount = await this.dataSource.getRepository(EventEntity).count({
      where: { seasonId: id },
    });

    if (eventsCount > 0) {
      throw new ConflictException(
        `Cannot delete season ${id} because it has associated events.`,
      );
    }

    await this.seasonRepo.remove(season);
  }

  async findActiveForTeam(teamId: string): Promise<SeasonEntity | null> {
    return this.seasonRepo.findOne({
      where: { teamId, isActive: true },
    });
  }
}
