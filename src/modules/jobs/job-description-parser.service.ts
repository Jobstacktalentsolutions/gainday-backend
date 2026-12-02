import { Inject, Injectable, Logger } from '@nestjs/common';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { GENERATION_MODEL } from '../ai/ai.constants';
import { withGeminiSafeStructuredOutput } from '../ai/gemini-structured-output.util';
import {
  parsedJobDescriptionSchema,
  ParsedJobDescription,
} from './schemas/parsed-job-description.schema';
import { dropUnspecifiedFields } from './drop-unspecified-fields';
import {
  roleFieldsSchema,
  roleInferenceInstructions,
} from '../generation/roles/role-inference';
import { formatCategory } from '../generation/roles/category-routing';
import { loadRoleOptions } from '../generation/roles/role-options';
import { DRIZZLE } from '../../db/db.constants';
import type { DrizzleDb } from '../../db/client';
import {
  JOB_DESCRIPTION_MAX_LENGTH,
  JOB_DESCRIPTION_TARGET_LENGTH,
} from './job-description.constants';

const logger = new Logger('JobDescriptionParserService');

const PARSE_PROMPT = `HARD LIMIT: formattedDescription must be under ${JOB_DESCRIPTION_TARGET_LENGTH} characters, markdown included.
Condense wording and merge repeated points to fit; keep every responsibility, requirement and context point.

You are helping an employer turn a rough, unstructured job description into a
structured job posting. Given the raw text below, extract every field you can determine and rewrite
the description itself into a clean, well-formatted, candidate-facing job description in
GitHub-flavored markdown.

Rules:
- Never invent information that is not present in the text — return null for any field you cannot
  determine from the text.
- Normalize enum-shaped fields (employmentType) to exactly one of the allowed values
  described on each field — do not return any other spelling or value.
- The rewritten description is a cleanup and reformat of the original. Keep all substantive content
  (responsibilities, requirements, context); shorten only the wording, never drop a point.
- Omit any application instructions, CV/resume submission details, or links/methods on how to apply.
- Only extract businessProblem if the text explicitly names a specific problem this hire should
  solve — a generic role description with no such problem stated means null.
- Formatting is rendered by a real markdown parser on the candidate-facing page, so use actual
  markdown syntax, not bold text standing in for it:
  - Section titles (e.g. "About the role", "Key responsibilities", "Required experience &
    skills") must be real headings ("## Section title" or "###", not "**Section title**" as a
    bolded line of body text).
  - Any enumerable set of items (responsibilities, requirements, benefits, etc.) must be a real
    markdown list — one "- item" per line — never items strung together inline separated by
    " - " on a single line or paragraph.
  - Put a blank line between a heading and the text/list that follows it, and between a list and
    the next heading or paragraph, so each renders as its own distinct block.
  - Do not repeat the job title as a top-level "# Heading" inside the description — the title is
    already shown separately on the page; start the description straight with its content.`;

@Injectable()
export class JobDescriptionParserService {
  constructor(
    @Inject(GENERATION_MODEL) private readonly generationModel: BaseChatModel,
    @Inject(DRIZZLE) private readonly db: DrizzleDb,
  ) {}

  async parse(rawText: string): Promise<Partial<ParsedJobDescription>> {
    logger.log(`Parsing raw job description (${rawText.length} chars)`);

    // One call: the form fields and the industry/sub-role come back together, so the role costs no
    // extra round trip. The industry list is part of the schema and prompt for this call only.
    const roleOptions = await loadRoleOptions(this.db);
    const model = withGeminiSafeStructuredOutput(
      this.generationModel,
      parsedJobDescriptionSchema
        .omit({ role: true })
        .extend(roleFieldsSchema(roleOptions.industries).shape),
    );
    const { industry, subRole, ...parsed } = await model.invoke([
      new SystemMessage(`${PARSE_PROMPT}\n\n${roleInferenceInstructions(roleOptions)}`),
      new HumanMessage(rawText),
    ]);
    const result = { ...parsed, role: formatCategory(industry, subRole) };

    logger.log(
      `Parsed job description: title="${result.title ?? 'null'}", role=${result.role ?? 'null'}, businessProblem=${result.businessProblem ? 'present' : 'null'}`,
    );

    if (result.formattedDescription.length > JOB_DESCRIPTION_MAX_LENGTH) {
      logger.warn(
        `Model returned a ${result.formattedDescription.length}-char description, over the ${JOB_DESCRIPTION_MAX_LENGTH}-char maximum`,
      );
    }

    // Strict structured output makes the model fill every field, so an unmentioned field can come
    // back as null or as a placeholder ("null", -1). Those are dropped here so the frontend never
    // prefills the form with them.
    const withDeadline: ParsedJobDescription = {
      ...result,
      deadline: this.normalizeDeadline(result.deadline),
    };
    const cleaned = dropUnspecifiedFields(withDeadline);

    const dropped = (
      Object.keys(withDeadline) as (keyof ParsedJobDescription)[]
    ).filter((key) => withDeadline[key] !== null && !(key in cleaned));
    if (dropped.length > 0) {
      logger.warn(
        `Dropped unspecified values the model returned: ${dropped
          .map((key) => `${key}=${JSON.stringify(withDeadline[key])}`)
          .join(', ')}`,
      );
    }

    return cleaned;
  }

  // Normalizes whatever date format the model read from the text into a strict "YYYY-MM-DD"
  // string so the DTOs' @IsISO8601() validators never see a malformed value. A value JS's Date
  // can't parse is dropped to null rather than passed through broken or invented — logged so a
  // persistent parsing miss is visible instead of silently becoming a null deadline.
  private normalizeDeadline(raw: string | null): string | null {
    if (!raw) return null;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      logger.warn(
        `Model returned an unparsable deadline value "${raw}" — dropping to null`,
      );
      return null;
    }
    return parsed.toISOString().slice(0, 10);
  }
}
