import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual, LessThan, DataSource } from 'typeorm';
import { RRule } from 'rrule';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { EventEntity } from '../entities/event.entity';
import { SeasonEntity } from '../entities/season.entity';
import { TeamEntity } from '../entities/team.entity';
import { GameEventEntity } from '../entities/game-event.entity';
import { EventNoteEntity } from '../entities/event-note.entity';
import { LeagueEntity } from '../entities/league.entity';
import { OpponentEntity } from '../entities/opponent.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { CreateBulkEventsDto } from './dto/create-bulk-events.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { UpdateGameEventDto } from './dto/update-game-event.dto';
import { ApplyPlayingTimeCorrectionsDto } from './dto/apply-playing-time-corrections.dto';
import { SocketGateway } from '../socket/socket.gateway';
import { WeatherService } from './weather.service';
import { AttendanceService } from '../attendance/attendance.service';
import { TeamRole } from '@apex-team/shared/util/models';
import { PlayingTimeValidationService, PlayingTimeValidationReport } from '../analytics/playing-time-validation.service';

@Injectable()
export class EventsService {
  private readonly ajv: Ajv;

  constructor(
    @InjectRepository(EventEntity)
    private readonly eventRepo: Repository<EventEntity>,
    @InjectRepository(SeasonEntity)
    private readonly seasonRepo: Repository<SeasonEntity>,
    @InjectRepository(TeamEntity)
    private readonly teamRepo: Repository<TeamEntity>,
    @InjectRepository(GameEventEntity)
    private readonly gameEventRepo: Repository<GameEventEntity>,
    @InjectRepository(EventNoteEntity)
    private readonly eventNoteRepo: Repository<EventNoteEntity>,
    @InjectRepository(LeagueEntity)
    private readonly leagueRepo: Repository<LeagueEntity>,
    @InjectRepository(OpponentEntity)
    private readonly opponentRepo: Repository<OpponentEntity>,
    private readonly socketGateway: SocketGateway,
    private readonly weatherService: WeatherService,
    private readonly attendanceService: AttendanceService,
    private readonly playingTimeValidationService: PlayingTimeValidationService,
    private readonly dataSource: DataSource,
  ) {
    this.ajv = new Ajv();
    addFormats(this.ajv);
  }

  async create(teamId: string, dto: CreateEventDto): Promise<EventEntity> {
    const team = await this.teamRepo.findOne({ where: { id: teamId } });
    if (!team) throw new NotFoundException('Team not found');

    let activeSeason = await this.seasonRepo.findOne({
      where: { teamId, isActive: true },
    });

    if (!activeSeason) {
      activeSeason = this.seasonRepo.create({
        teamId,
        name: 'Default Season',
        isActive: true,
      });
      activeSeason = await this.seasonRepo.save(activeSeason);
    }

    const event = this.eventRepo.create({
      ...dto,
      seasonId: activeSeason.id,
      status: 'scheduled',
      isHomeGame: dto.isHomeGame ?? true,
      recurrenceRule: dto.recurrenceRule,
    });

    // Inherit defaults from competition/league/season if not provided
    let defaultPeriodCount: number | null = null;
    let defaultPeriodLengthMinutes: number | null = null;
    let defaultPlayersOnField: number | null = null;
    let defaultFoulLimit: number | null = null;
    let defaultBonusThreshold: number | null = null;
    let defaultBestOfSets: number | null = null;
    let defaultSetScoreGoal: number | null = null;
    let defaultWinByTwo: boolean | null = null;
    let defaultPointCap: number | null = null;
    let defaultDecidingSetScoreGoal: number | null = null;
    let defaultDecidingSetPointCap: number | null = null;

    if (dto.leagueId) {
      const league = await this.leagueRepo.findOne({ where: { id: dto.leagueId } });
      if (league) {
        defaultPeriodCount = league.periodCount;
        defaultPeriodLengthMinutes = league.periodLengthMinutes;
        defaultPlayersOnField = league.playersOnField;
        defaultFoulLimit = league.foulLimit;
        defaultBonusThreshold = league.bonusThreshold;
        defaultBestOfSets = league.bestOfSets;
        defaultSetScoreGoal = league.setScoreGoal;
        defaultWinByTwo = league.winByTwo;
        defaultPointCap = league.pointCap;
        defaultDecidingSetScoreGoal = league.decidingSetScoreGoal;
        defaultDecidingSetPointCap = league.decidingSetPointCap;
      }
    } else {
      defaultPeriodCount = (activeSeason as any).periodCount ?? null;
      defaultPeriodLengthMinutes = (activeSeason as any).periodLengthMinutes ?? null;
      defaultPlayersOnField = (activeSeason as any).playersOnField ?? null;
    }

    if (event.type === 'practice') {
      event.location = dto.location ?? activeSeason.defaultPracticeLocation;
    } else if (event.type === 'game') {
      event.periodCount = dto.periodCount ?? defaultPeriodCount;
      event.periodLengthMinutes = dto.periodLengthMinutes ?? defaultPeriodLengthMinutes;
      event.playersOnField = dto.playersOnField ?? defaultPlayersOnField;
      event.foulLimit = dto.foulLimit ?? defaultFoulLimit ?? 5;
      event.bonusThreshold = dto.bonusThreshold ?? defaultBonusThreshold ?? 5;
      event.bestOfSets = dto.bestOfSets !== undefined ? dto.bestOfSets : defaultBestOfSets;
      event.setScoreGoal = dto.setScoreGoal !== undefined ? dto.setScoreGoal : defaultSetScoreGoal;
      event.winByTwo = dto.winByTwo !== undefined ? dto.winByTwo : defaultWinByTwo;
      event.pointCap = dto.pointCap !== undefined ? dto.pointCap : defaultPointCap;
      event.decidingSetScoreGoal =
        dto.decidingSetScoreGoal !== undefined ? dto.decidingSetScoreGoal : defaultDecidingSetScoreGoal;
      event.decidingSetPointCap =
        dto.decidingSetPointCap !== undefined ? dto.decidingSetPointCap : defaultDecidingSetPointCap;
    }

    // Automatically calculate duration for games
    if (event.type === 'game' && event.periodCount && event.periodLengthMinutes) {
      event.durationMinutes = event.periodCount * event.periodLengthMinutes;
    }

    // Auto-create/link opponent dossier for games
    if (event.type === 'game' && event.opponent) {
      const trimmed = event.opponent.trim();
      if (trimmed) {
        if (dto.opponentId) {
          event.opponentId = dto.opponentId;
        } else {
          let opp = await this.opponentRepo
            .createQueryBuilder('opp')
            .where('opp.team_id = :teamId', { teamId })
            .andWhere('LOWER(TRIM(opp.name)) = LOWER(TRIM(:name))', { name: trimmed })
            .getOne();

          if (!opp) {
            opp = this.opponentRepo.create({
              teamId,
              name: trimmed,
              threatLevel: 'medium',
              dangerPlayers: [],
              scoutingNotes: [],
            });
            opp = await this.opponentRepo.save(opp);
          }
          event.opponentId = opp.id;
        }
      }
    }

    const savedEvent = await this.eventRepo.save(event);
    this.socketGateway.server.to(`team:${teamId}`).emit('eventCreated', savedEvent);
    return savedEvent;
  }

  async createBulk(teamId: string, dto: CreateBulkEventsDto): Promise<EventEntity[]> {
    const team = await this.teamRepo.findOne({ where: { id: teamId } });
    if (!team) throw new NotFoundException('Team not found');

    let targetSeason: SeasonEntity | null = null;
    if (dto.seasonId) {
      targetSeason = await this.seasonRepo.findOne({ where: { id: dto.seasonId, teamId } });
    }

    if (!targetSeason) {
      targetSeason = await this.seasonRepo.findOne({
        where: { teamId, isActive: true },
      });
    }

    if (!targetSeason) {
      targetSeason = this.seasonRepo.create({
        teamId,
        name: 'Default Season',
        isActive: true,
      });
      targetSeason = await this.seasonRepo.save(targetSeason);
    }

    let defaultLeague: LeagueEntity | null = null;
    if (dto.leagueId) {
      defaultLeague = await this.leagueRepo.findOne({ where: { id: dto.leagueId } });
    }

    const createdEvents: EventEntity[] = [];

    for (const item of dto.events) {
      const leagueId = item.leagueId ?? dto.leagueId ?? null;
      let league = defaultLeague;
      if (leagueId && (!league || league.id !== leagueId)) {
        league = await this.leagueRepo.findOne({ where: { id: leagueId } });
      }

      const defaultPeriodCount = league?.periodCount ?? (targetSeason as any).periodCount ?? null;
      const defaultPeriodLengthMinutes = league?.periodLengthMinutes ?? (targetSeason as any).periodLengthMinutes ?? null;
      const defaultPlayersOnField = league?.playersOnField ?? (targetSeason as any).playersOnField ?? null;
      const isHome = item.isHomeGame ?? true;
      const defaultLocation = isHome ? (league?.defaultHomeVenue ?? null) : null;
      const defaultUniformColor = isHome
        ? (league?.defaultHomeColor || targetSeason.defaultHomeColor || null)
        : (league?.defaultAwayColor || targetSeason.defaultAwayColor || null);

      const event = this.eventRepo.create({
        ...item,
        type: item.type ?? 'game',
        seasonId: targetSeason.id,
        leagueId,
        locationId: item.locationId ?? (isHome ? (league?.homeLocationId ?? null) : null),
        location: item.location ?? defaultLocation,
        uniformColor: item.uniformColor ?? defaultUniformColor,
        status: 'scheduled',
        isHomeGame: isHome,
        periodCount: item.periodCount ?? defaultPeriodCount,
        periodLengthMinutes: item.periodLengthMinutes ?? defaultPeriodLengthMinutes,
        playersOnField: item.playersOnField ?? defaultPlayersOnField,
        foulLimit: item.foulLimit ?? (league?.foulLimit ?? 5),
        bonusThreshold: item.bonusThreshold ?? (league?.bonusThreshold ?? 5),
        bestOfSets: item.bestOfSets !== undefined ? item.bestOfSets : (league?.bestOfSets ?? null),
        setScoreGoal: item.setScoreGoal !== undefined ? item.setScoreGoal : (league?.setScoreGoal ?? null),
        winByTwo: item.winByTwo !== undefined ? item.winByTwo : (league?.winByTwo ?? null),
        pointCap: item.pointCap !== undefined ? item.pointCap : (league?.pointCap ?? null),
        decidingSetScoreGoal:
          item.decidingSetScoreGoal !== undefined
            ? item.decidingSetScoreGoal
            : (league?.decidingSetScoreGoal ?? null),
        decidingSetPointCap:
          item.decidingSetPointCap !== undefined
            ? item.decidingSetPointCap
            : (league?.decidingSetPointCap ?? null),
      });

      if (event.type === 'game' && event.periodCount && event.periodLengthMinutes) {
        event.durationMinutes = item.durationMinutes ?? (event.periodCount * event.periodLengthMinutes);
      }

      // Auto-create/link opponent dossier for games
      if (event.type === 'game' && event.opponent) {
        const trimmed = event.opponent.trim();
        if (trimmed) {
          if (item.opponentId) {
            event.opponentId = item.opponentId;
          } else {
            let opp = await this.opponentRepo
              .createQueryBuilder('opp')
              .where('opp.team_id = :teamId', { teamId })
              .andWhere('LOWER(TRIM(opp.name)) = LOWER(TRIM(:name))', { name: trimmed })
              .getOne();

            if (!opp) {
              opp = this.opponentRepo.create({
                teamId,
                name: trimmed,
                threatLevel: 'medium',
                dangerPlayers: [],
                scoutingNotes: [],
              });
              opp = await this.opponentRepo.save(opp);
            }
            event.opponentId = opp.id;
          }
        }
      }

      const saved = await this.eventRepo.save(event);
      createdEvents.push(saved);
      this.socketGateway.server.to(`team:${teamId}`).emit('eventCreated', saved);
    }

    return createdEvents;
  }

  async findAllForTeam(
    teamId: string,
    scope: 'upcoming' | 'past' = 'upcoming',
    seasonId?: string,
  ): Promise<(EventEntity & { virtualId?: string })[]> {
    let targetSeasonId = seasonId;
    let season: SeasonEntity | null = null;

    if (targetSeasonId) {
      season = await this.seasonRepo.findOne({ where: { id: targetSeasonId } });
    } else {
      season = await this.seasonRepo.findOne({
        where: { teamId, isActive: true },
      });
      if (season) targetSeasonId = season.id;
    }

    if (!targetSeasonId || !season) {
      return [];
    }

    const now = new Date();
    
    const baseEvents = await this.eventRepo.find({
      where: { seasonId: targetSeasonId },
      relations: ['locationRef'],
      order: { scheduledAt: scope === 'upcoming' ? 'ASC' : 'DESC' },
    });

    const masters = baseEvents.filter(e => e.recurrenceRule && !e.parentEventId);
    const overrides = baseEvents.filter(e => e.parentEventId);
    const singletons = baseEvents.filter(e => !e.recurrenceRule && !e.parentEventId);

    const expandedEvents: (EventEntity & { virtualId?: string })[] = [...singletons];

    for (const master of masters) {
      try {
        const rule = RRule.fromString(master.recurrenceRule!);
        const seasonStart = season.startDate ? new Date(season.startDate) : master.scheduledAt!;
        const seasonEnd = season.endDate ? new Date(season.endDate) : new Date(seasonStart.getTime() + 365 * 24 * 60 * 60 * 1000);
        
        const occurrences = rule.all((date, i) => i < 100 && date <= seasonEnd);

        for (const occurrence of occurrences) {
          const occurrenceTime = occurrence.getTime();
          const override = overrides.find(o => 
            o.parentEventId === master.id && 
            o.scheduledAt?.getTime() === occurrenceTime
          );

          if (override) {
            if (!expandedEvents.find(e => e.id === override.id)) {
              expandedEvents.push(override);
            }
          } else {
            expandedEvents.push({
              ...master,
              id: master.id,
              virtualId: `${master.id}_${occurrenceTime}`,
              scheduledAt: occurrence,
            } as any);
          }
        }
      } catch (err) {
        console.error(`Failed to parse RRule for event ${master.id}:`, err);
        expandedEvents.push(master);
      }
    }

    const filtered = expandedEvents.filter(e => {
      const startMs = e.scheduledAt?.getTime() || 0;
      let durationMinutes = e.durationMinutes;
      if (durationMinutes === null || durationMinutes === undefined) {
        if (e.type === 'game') durationMinutes = 90;
        else if (e.type === 'practice') durationMinutes = 60;
        else if (e.type === 'tryout') durationMinutes = 90;
        else durationMinutes = 0;
      }
      const durationMs = durationMinutes * 60 * 1000;
      const endMs = startMs + durationMs;

      if (scope === 'upcoming') {
        return endMs >= now.getTime();
      } else {
        return endMs < now.getTime();
      }
    });

    const sorted = filtered.sort((a, b) => {
      const timeA = a.scheduledAt?.getTime() || 0;
      const timeB = b.scheduledAt?.getTime() || 0;
      return scope === 'upcoming' ? timeA - timeB : timeB - timeA;
    });

    if (scope === 'upcoming') {
      const weatherPromises = sorted.slice(0, 10).map(async (event) => {
        event.weatherData = await this.weatherService.getForecastForEvent(event.id, event.scheduledAt);
      });
      await Promise.all(weatherPromises);
    }

    return sorted;
  }

  async findOne(eventId: string): Promise<EventEntity & { goalEventCount?: number }> {
    const event = await this.eventRepo.findOne({ 
      where: { id: eventId },
      relations: ['locationRef', 'season', 'season.team', 'league', 'league.homeLocation'] 
    });
    if (!event) {
      throw new NotFoundException(`Event with ID ${eventId} not found`);
    }

    event.weatherData = await this.weatherService.getForecastForEvent(eventId);

    let goalEventCount: number | undefined = undefined;
    if (event.type === 'game') {
      goalEventCount = await this.gameEventRepo.count({
        where: { eventId, eventType: 'GOAL' },
      });
    }

    return { ...event, goalEventCount };
  }

  async update(eventId: string, dto: UpdateEventDto): Promise<EventEntity> {
    const event = await this.eventRepo.findOne({ 
      where: { id: eventId },
      relations: ['season']
    });
    if (!event) {
      throw new NotFoundException(`Event with ID ${eventId} not found`);
    }

    Object.assign(event, dto);

    // Automatically calculate duration for games if period info is provided and durationMinutes is not explicitly updated
    if (event.type === 'game' && event.periodCount && event.periodLengthMinutes && dto.durationMinutes === undefined) {
      event.durationMinutes = event.periodCount * event.periodLengthMinutes;
    }

    // Auto-create/link opponent dossier for games
    if (event.type === 'game' && event.opponent && !event.opponentId) {
      const trimmed = event.opponent.trim();
      if (trimmed) {
        let opp = await this.opponentRepo
          .createQueryBuilder('opp')
          .where('opp.team_id = :teamId', { teamId: event.season.teamId })
          .andWhere('LOWER(TRIM(opp.name)) = LOWER(TRIM(:name))', { name: trimmed })
          .getOne();

        if (!opp) {
          opp = this.opponentRepo.create({
            teamId: event.season.teamId,
            name: trimmed,
            threatLevel: 'medium',
            dangerPlayers: [],
            scoutingNotes: [],
          });
          opp = await this.opponentRepo.save(opp);
        }
        event.opponentId = opp.id;
      }
    }

    const updated = await this.eventRepo.save(event);

    // Trigger attendance sync if game is completed
    if (updated.type === 'game' && updated.status === 'completed') {
      await this.attendanceService.syncFromLineup(updated.id);
    }

    this.socketGateway.server.to(`team:${event.season.teamId}`).emit('eventUpdated', updated);
    this.socketGateway.server.to(`event:${eventId}`).emit('eventUpdated', updated);
    return updated;
  }

  async remove(eventId: string): Promise<void> {
    const event = await this.eventRepo.findOne({ 
      where: { id: eventId },
      relations: ['season']
    });
    if (!event) {
      throw new NotFoundException(`Event with ID ${eventId} not found`);
    }
    const teamId = event.season.teamId;
    await this.eventRepo.remove(event);
    this.socketGateway.server.to(`team:${teamId}`).emit('eventRemoved', { id: eventId });
  }

  async getGameEvents(eventId: string): Promise<GameEventEntity[]> {
    const events = await this.gameEventRepo.find({
      where: { eventId },
      order: { createdAt: 'ASC' },
    });

    return events.sort((a, b) => {
      const payloadA = (a.payload as any) || {};
      const payloadB = (b.payload as any) || {};

      const pA = payloadA.period ?? 1;
      const pB = payloadB.period ?? 1;
      if (pA !== pB) return pA - pB;

      const tA = payloadA.gameTimeMs ?? ((a.minuteOccurred || 1) - 1) * 60000;
      const tB = payloadB.gameTimeMs ?? ((b.minuteOccurred || 1) - 1) * 60000;
      if (tA !== tB) return tA - tB;

      const tsA = payloadA.timestamp ?? (a.createdAt ? new Date(a.createdAt).getTime() : 0);
      const tsB = payloadB.timestamp ?? (b.createdAt ? new Date(b.createdAt).getTime() : 0);
      if (tsA !== tsB) return tsA - tsB;

      const cA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const cB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return cA - cB;
    });
  }

  async logEvent(
    eventId: string,
    dto: any,
    userId: string,
  ): Promise<GameEventEntity> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['season', 'season.team', 'season.team.sport', 'season.team.members'],
    });

    if (!event) {
      throw new NotFoundException(`Event with ID ${eventId} not found`);
    }

    const isCoach = event.season.team.coachId === userId;
    const isMemberCoachOrAssistant = event.season.team.members?.some(
      (m) => m.userId === userId && (m.role === TeamRole.HEAD_COACH || m.role === TeamRole.ASSISTANT)
    ) ?? false;

    if (!isCoach && !isMemberCoachOrAssistant) {
      throw new ForbiddenException('Not authorized to log events for this event');
    }

    const eventDefinitions = event.season.team.sport?.eventDefinitions || [];
    const definition = eventDefinitions.find((d: any) => d.type === dto.eventType);

    if (!definition) {
      throw new BadRequestException(
        `Event type ${dto.eventType} not supported for this sport`,
      );
    }

    if (definition.payloadSchema) {
      const payloadToValidate = dto.payload ?? {};
      const validate = this.ajv.compile(definition.payloadSchema);
      const valid = validate(payloadToValidate);
      if (!valid) {
        throw new BadRequestException(
          `Invalid payload for event type ${dto.eventType}: ${this.ajv.errorsText(
            validate.errors,
          )}`,
        );
      }
    }

    const gameEvent = this.gameEventRepo.create({
      ...dto,
      eventId,
    });

    const saved = await this.gameEventRepo.save(gameEvent as any);
    this.socketGateway.server.to(`event:${eventId}`).emit('gameEventLogged', saved);
    return saved as any;
  }

  async removeEvent(eventId: string, gameEventId: string, userId: string): Promise<void> {
    const gameEvent = await this.gameEventRepo.findOne({
      where: { id: gameEventId, eventId },
      relations: ['event', 'event.season', 'event.season.team', 'event.season.team.members'],
    });

    if (!gameEvent) {
      throw new NotFoundException(`Game event ${gameEventId} not found for event ${eventId}`);
    }

    const isCoach = gameEvent.event?.season?.team?.coachId === userId;
    const isMemberCoachOrAssistant = gameEvent.event?.season?.team?.members?.some(
      (m) => m.userId === userId && (m.role === TeamRole.HEAD_COACH || m.role === TeamRole.ASSISTANT)
    ) ?? false;

    if (!isCoach && !isMemberCoachOrAssistant) {
      throw new ForbiddenException('Not authorized to remove events for this event');
    }

    await this.gameEventRepo.remove(gameEvent);
    this.socketGateway.server.to(`event:${eventId}`).emit('gameEventRemoved', { id: gameEventId });
  }

  async findAllForTeamBySecret(secret: string): Promise<EventEntity[]> {
    const team = await this.teamRepo.findOne({
      where: { calendarSecret: secret },
      relations: ['seasons', 'seasons.events'],
    });

    if (!team) {
      throw new NotFoundException('Invalid calendar secret');
    }

    const allEvents = team.seasons.flatMap((season) => season.events || []);
    
    return allEvents.sort((a, b) => 
      (a.scheduledAt?.getTime() || 0) - (b.scheduledAt?.getTime() || 0)
    );
  }

  async findNotes(eventId: string, userId: string): Promise<EventNoteEntity[]> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['season', 'season.team', 'season.team.members'],
    });
    if (!event) throw new NotFoundException('Event not found');

    const isCoach = event.season?.team?.coachId === userId;
    const isMemberCoachOrAssistant = event.season?.team?.members?.some(
      (m) => m.userId === userId && (m.role === TeamRole.HEAD_COACH || m.role === TeamRole.ASSISTANT)
    ) ?? false;

    if (!isCoach && !isMemberCoachOrAssistant) {
      throw new ForbiddenException('Not authorized to view notes for this event');
    }

    return this.eventNoteRepo.find({
      where: { eventId },
      relations: ['user'],
      order: { createdAt: 'ASC' },
    });
  }

  async createNote(eventId: string, content: string, userId: string): Promise<EventNoteEntity> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['season', 'season.team', 'season.team.members'],
    });
    if (!event) throw new NotFoundException('Event not found');

    const isCoach = event.season?.team?.coachId === userId;
    const isMemberCoachOrAssistant = event.season?.team?.members?.some(
      (m) => m.userId === userId && (m.role === TeamRole.HEAD_COACH || m.role === TeamRole.ASSISTANT)
    ) ?? false;

    if (!isCoach && !isMemberCoachOrAssistant) {
      throw new ForbiddenException('Not authorized to add notes for this event');
    }

    const note = this.eventNoteRepo.create({
      eventId,
      userId,
      content,
    });

    const savedNote = await this.eventNoteRepo.save(note);
    return this.eventNoteRepo.findOne({
      where: { id: savedNote.id },
      relations: ['user'],
    }) as Promise<EventNoteEntity>;
  }

  async updateNote(eventId: string, noteId: string, content: string, userId: string): Promise<EventNoteEntity> {
    const note = await this.eventNoteRepo.findOne({
      where: { id: noteId, eventId },
      relations: ['event', 'event.season', 'event.season.team'],
    });
    if (!note) throw new NotFoundException('Note not found');

    if (note.userId !== userId) {
      throw new ForbiddenException('Only the author can update this note');
    }

    note.content = content;
    const savedNote = await this.eventNoteRepo.save(note);
    return this.eventNoteRepo.findOne({
      where: { id: savedNote.id },
      relations: ['user'],
    }) as Promise<EventNoteEntity>;
  }

  async deleteNote(eventId: string, noteId: string, userId: string): Promise<void> {
    const note = await this.eventNoteRepo.findOne({
      where: { id: noteId, eventId },
      relations: ['event', 'event.season', 'event.season.team', 'event.season.team.members'],
    });
    if (!note) throw new NotFoundException('Note not found');

    const isCoach = note.event?.season?.team?.coachId === userId;
    const isNoteAuthor = note.userId === userId;
    const isHeadCoachMember = note.event?.season?.team?.members?.some(
      (m) => m.userId === userId && m.role === TeamRole.HEAD_COACH
    ) ?? false;

    if (!isNoteAuthor && !isCoach && !isHeadCoachMember) {
      throw new ForbiddenException('Not authorized to delete this note');
    }

    await this.eventNoteRepo.remove(note);
  }

  async updateEvent(
    eventId: string,
    gameEventId: string,
    dto: UpdateGameEventDto,
    userId: string,
  ): Promise<GameEventEntity> {
    const gameEvent = await this.gameEventRepo.findOne({
      where: { id: gameEventId, eventId },
      relations: ['event', 'event.season', 'event.season.team', 'event.season.team.sport', 'event.season.team.members'],
    });

    if (!gameEvent) {
      throw new NotFoundException(`Game event ${gameEventId} not found for event ${eventId}`);
    }

    const isCoach = gameEvent.event?.season?.team?.coachId === userId;
    const isMemberCoachOrAssistant = gameEvent.event?.season?.team?.members?.some(
      (m) => m.userId === userId && (m.role === TeamRole.HEAD_COACH || m.role === TeamRole.ASSISTANT)
    ) ?? false;

    if (!isCoach && !isMemberCoachOrAssistant) {
      throw new ForbiddenException('Not authorized to update events for this event');
    }

    if (dto.eventType !== undefined) {
      gameEvent.eventType = dto.eventType;
    }
    if (dto.minuteOccurred !== undefined) {
      gameEvent.minuteOccurred = dto.minuteOccurred;
    }
    if (dto.payload !== undefined) {
      gameEvent.payload = {
        ...gameEvent.payload,
        ...dto.payload,
      };
    }

    const eventDefinitions = gameEvent.event?.season?.team?.sport?.eventDefinitions || [];
    const definition = eventDefinitions.find((d: any) => d.type === gameEvent.eventType);

    if (definition && definition.payloadSchema) {
      const payloadToValidate = gameEvent.payload ?? {};
      const validate = this.ajv.compile(definition.payloadSchema);
      const valid = validate(payloadToValidate);
      if (!valid) {
        throw new BadRequestException(
          `Invalid payload for event type ${gameEvent.eventType}: ${this.ajv.errorsText(
            validate.errors,
          )}`,
        );
      }
    }

    const saved = await this.gameEventRepo.save(gameEvent);
    this.socketGateway.server.to(`event:${eventId}`).emit('gameEventUpdated', saved);
    return saved;
  }

  async applyPlayingTimeCorrections(
    eventId: string,
    dto: ApplyPlayingTimeCorrectionsDto,
    userId: string,
  ): Promise<{ appliedCorrections: GameEventEntity[]; report: PlayingTimeValidationReport }> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['season', 'season.team', 'season.team.members'],
    });

    if (!event) {
      throw new NotFoundException(`Event ${eventId} not found`);
    }

    const isCoach = event.season?.team?.coachId === userId;
    const isMemberCoachOrAssistant = event.season?.team?.members?.some(
      (m) => m.userId === userId && (m.role === TeamRole.HEAD_COACH || m.role === TeamRole.ASSISTANT)
    ) ?? false;

    if (!isCoach && !isMemberCoachOrAssistant) {
      throw new ForbiddenException('Not authorized to update events for this event');
    }

    const freshReport = await this.playingTimeValidationService.validateForEvent(eventId);
    const correctionKey = (c: { gameEventId: string; field: string; currentPlayerId: string; correctedPlayerId: string }) =>
      `${c.gameEventId}:${c.field}:${c.currentPlayerId}:${c.correctedPlayerId}`;
    const freshKeys = new Set(freshReport.suggestedCorrections.map(correctionKey));
    const submittedKeys = new Set(dto.corrections.map(correctionKey));
    const sameSize = freshKeys.size === submittedKeys.size;
    const sameMembers = sameSize && [...freshKeys].every((k) => submittedKeys.has(k));

    if (!sameMembers) {
      throw new ConflictException(
        'The suggested playing-time corrections have changed since they were last checked. Please re-check and try again.'
      );
    }

    const updated: GameEventEntity[] = [];
    await this.dataSource.transaction(async (manager) => {
      for (const correction of dto.corrections) {
        const row = await manager.findOne(GameEventEntity, { where: { id: correction.gameEventId, eventId } });
        if (!row) {
          throw new NotFoundException(`Game event ${correction.gameEventId} not found for event ${eventId}`);
        }
        row.payload = { ...row.payload, [correction.field]: correction.correctedPlayerId };
        updated.push(await manager.save(GameEventEntity, row));
      }
    });

    updated.forEach((row) => {
      this.socketGateway.server.to(`event:${eventId}`).emit('gameEventUpdated', row);
    });

    const finalReport = await this.playingTimeValidationService.validateForEvent(eventId);
    return { appliedCorrections: updated, report: finalReport };
  }
}
