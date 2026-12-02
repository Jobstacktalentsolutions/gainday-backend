import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

/** Empty string, or text containing at least one letter or digit ("." and "..." fail). */
export const MEANINGFUL_TEXT_PATTERN = /^$|[\p{L}\p{N}]/u;
export const MEANINGFUL_TEXT_MESSAGE =
  'Use letters or numbers, not just punctuation';

/**
 * Trims the value before validation, so "   " is treated as empty and min-length rules apply to
 * what is actually stored. Requires the global ValidationPipe to run with `transform: true`.
 */
export function IsMeaningfulText() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    Matches(MEANINGFUL_TEXT_PATTERN, { message: MEANINGFUL_TEXT_MESSAGE }),
  );
}
