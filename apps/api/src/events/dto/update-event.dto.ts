import { IsString, IsNotEmpty, IsOptional, IsDateString, IsBoolean, IsInt, Min } from 'class-validator';

export class UpdateEventDto {
  @IsString()
  @IsOptional()
  type?: 'game' | 'practice';

  @IsString()
  @IsOptional()
  opponent?: string;

  @IsString()
  @IsOptional()
  opponentId?: string;

  @IsString()
  @IsOptional()
  leagueId?: string;

  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  @IsString()
  @IsOptional()
  location?: string;

  @IsString()
  @IsOptional()
  locationId?: string;

  @IsString()
  @IsOptional()
  uniformColor?: string;

  @IsBoolean()
  @IsOptional()
  isHomeGame?: boolean;

  @IsBoolean()
  @IsOptional()
  ignorePlayingTime?: boolean;

  @IsInt()
  @Min(1)
  @IsOptional()
  durationMinutes?: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  goalsFor?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  goalsAgainst?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  periodCount?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  periodLengthMinutes?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  currentPeriod?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  playersOnField?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  foulLimit?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  bonusThreshold?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  bestOfSets?: number | null;

  @IsInt()
  @Min(1)
  @IsOptional()
  setScoreGoal?: number | null;

  @IsBoolean()
  @IsOptional()
  winByTwo?: boolean | null;

  @IsInt()
  @Min(1)
  @IsOptional()
  pointCap?: number | null;

  @IsInt()
  @Min(1)
  @IsOptional()
  decidingSetScoreGoal?: number | null;

  @IsInt()
  @Min(1)
  @IsOptional()
  decidingSetPointCap?: number | null;

  @IsString()
  @IsOptional()
  status?: 'scheduled' | 'in_progress' | 'completed' | 'abandoned_weather';

  @IsString()
  @IsOptional()
  recurrenceRule?: string;

  @IsOptional()
  clockStartTime?: string | null;

  @IsInt()
  @Min(0)
  @IsOptional()
  clockAccumulatedMs?: number;
}
