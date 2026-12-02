import {
  IsArray,
  IsBoolean,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
  MaxLength,
} from 'class-validator';
import { IsAfterToday } from './is-after-today.validator';
import { JOB_DESCRIPTION_MAX_LENGTH } from '../job-description.constants';
import {
  IsMeaningfulText,
  MEANINGFUL_TEXT_MESSAGE,
  MEANINGFUL_TEXT_PATTERN,
} from '../../../common/validation/meaningful-text.decorator';

// Drafts are partial, so every field is optional; a provided value must still contain a letter or
// digit (empty string is allowed and clears the field).
export class SaveDraftJobDto {
  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  title?: string;

  // Free text — a built-in preset (Finance, Sales) or an employer-typed custom role label.
  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  role?: string;

  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  seniority?: string;

  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  skillCategory?: string;

  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  location?: string;

  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  employmentType?: string;

  @IsOptional()
  @IsISO8601()
  @IsAfterToday({ message: 'Deadline must be greater than current day' })
  applicationDeadline?: string;

  @IsOptional()
  @IsBoolean()
  isRemoteFriendly?: boolean;

  // null clears a previously saved bound; zero is normalised to null by the service.
  @IsOptional()
  @IsInt()
  @Min(0)
  salaryFrom?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  salaryTo?: number | null;

  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  companyDescription?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Matches(MEANINGFUL_TEXT_PATTERN, { each: true, message: MEANINGFUL_TEXT_MESSAGE })
  skills?: string[];

  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  @MaxLength(JOB_DESCRIPTION_MAX_LENGTH, {
    message: `Keep it under ${JOB_DESCRIPTION_MAX_LENGTH} characters`,
  })
  description?: string;

  @IsOptional()
  @IsString()
  @IsMeaningfulText()
  @MaxLength(500, { message: 'Keep it under 500 characters' })
  businessProblem?: string;
}
