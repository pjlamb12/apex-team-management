import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsUUID, IsInt } from 'class-validator';

export class CreateSeasonDto {
  @IsUUID()
  teamId: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsString()
  @IsOptional()
  startDate?: string;

  @IsString()
  @IsOptional()
  endDate?: string;

  @IsString()
  @IsOptional()
  defaultPracticeLocation?: string;

  @IsString()
  @IsOptional()
  defaultHomeColor?: string | null;

  @IsString()
  @IsOptional()
  defaultAwayColor?: string | null;
}
