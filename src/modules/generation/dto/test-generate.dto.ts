import { IsArray, IsIn, IsOptional, IsString, IsNotEmpty } from 'class-validator';
import { SENIORITY } from '../../../common/seniority';

export class TestGenerateDto {
  @IsString()
  @IsNotEmpty()
  description: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requiredSkills?: string[];

  @IsOptional()
  @IsString()
  businessProblem?: string;

  @IsIn(Object.values(SENIORITY))
  seniority!: string;

  /** Omit to let the pipeline infer the role from the description. */
  @IsOptional()
  @IsString()
  role?: string;
}
