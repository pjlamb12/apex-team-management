import { IsEnum, IsNotEmpty, IsOptional, IsString, IsBoolean, IsInt, Min, IsUUID } from 'class-validator';
import { LeagueType } from '../../entities/league.entity';

export class CreateLeagueDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEnum(['league', 'tournament', 'session', 'cup', 'other'])
  @IsOptional()
  type?: LeagueType;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsString()
  @IsOptional()
  startDate?: string | null;

  @IsString()
  @IsOptional()
  endDate?: string | null;

  @IsInt()
  @Min(1)
  @IsOptional()
  playersOnField?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  periodCount?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  periodLengthMinutes?: number;

  @IsString()
  @IsOptional()
  defaultHomeVenue?: string;

  @IsString()
  @IsOptional()
  defaultHomeColor?: string;

  @IsString()
  @IsOptional()
  defaultAwayColor?: string;

  @IsUUID()
  @IsOptional()
  homeLocationId?: string;

  @IsInt()
  @IsOptional()
  bestOfSets?: number;

  @IsInt()
  @IsOptional()
  setScoreGoal?: number;

  @IsBoolean()
  @IsOptional()
  winByTwo?: boolean;

  @IsInt()
  @IsOptional()
  pointCap?: number | null;

  @IsInt()
  @IsOptional()
  decidingSetScoreGoal?: number;

  @IsInt()
  @IsOptional()
  decidingSetPointCap?: number | null;

  @IsInt()
  @Min(1)
  @IsOptional()
  foulLimit?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  bonusThreshold?: number;
}
