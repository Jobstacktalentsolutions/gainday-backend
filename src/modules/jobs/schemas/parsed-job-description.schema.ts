import { z } from 'zod';
import { JOB_DESCRIPTION_TARGET_LENGTH } from '../job-description.constants';
import { SKILL_LEVEL_VALUES } from '../../../common/skill-level';

// Structured output for POST /jobs/parse-description — takes a recruiter's raw, unstructured job
// description text and both (a) extracts the fields the employer job-posting form knows about,
// normalized directly to the values the frontend expects (no fuzzy-matching needed on that side),
// and (b) rewrites the description itself into a clean, candidate-facing markdown writeup.
export const parsedJobDescriptionSchema = z.object({
  title: z
    .string()
    .nullable()
    .describe(
      'The job title, if stated or clearly implied. Null if not determinable.',
    ),
  role: z
    .string()
    .nullable()
    .describe(
      'The role as "Top > Sub-role": the top-level domain (Finance, Sales, Customer Service, or another ' +
        'short domain name in the posting\'s own terms), then " > " and the sub-role when the posting names ' +
        'one, e.g. "Finance > Private Equity" or "Customer Service > Retention". Do not force the domain ' +
        'into a fixed list. Null only if genuinely undeterminable.',
    ),
  skillLevel: z
    .enum(SKILL_LEVEL_VALUES)
    .nullable()
    .describe(
      'Seniority level ONLY if the posting explicitly names one (e.g. "entry-level" or "graduate" for Entry level, "junior" for Junior level,"mid-level" for Mid level, "senior", "lead" or "principal" for Senior level). Never infer it from conventional details',
    ),
  skillCategory: z
    .string()
    .nullable()
    .describe(
      'A short, specific sub-domain or specialism within the role, e.g. "Credit Risk", "Reconciliation", "Enterprise Sales". Null if not evident.',
    ),
  location: z
    .string()
    .nullable()
    .describe(
      'The job location as stated (city/country or "Remote"). Null if not stated.',
    ),
  employmentType: z
    .enum(['Full-time', 'Part-time', 'Contract'])
    .nullable()
    .describe(
      'Must be exactly one of "Full-time", "Part-time", or "Contract". Null if not stated.',
    ),
  // Raw as the model read it ("March 15, 2027", "15 March 2027", etc.). Must stay a plain string:
  // strict Structured Outputs can't represent .transform()/.refine() (ZodEffects). The service
  // normalizes it to "YYYY-MM-DD" via normalizeDeadline() after parsing.
  deadline: z
    .string()
    .nullable()
    .describe(
      'Application deadline, in whatever format it appears in the text, only if an explicit date is stated. Null otherwise — never invent one.',
    ),
  isRemoteFriendly: z
    .boolean()
    .nullable()
    .describe(
      'True if the posting explicitly allows remote or hybrid work, false if it explicitly requires on-site, null if not addressed.',
    ),
  salaryFrom: z
    .number()
    .nullable()
    .describe(
      'Lower bound of the stated salary range, as a plain number. Null if not stated.',
    ),
  salaryTo: z
    .number()
    .nullable()
    .describe(
      'Upper bound of the stated salary range, as a plain number. Null if not stated.',
    ),
  companyDescription: z
    .string()
    .nullable()
    .describe(
      'A short description of what the company does, only if the posting actually describes the company. Null otherwise.',
    ),
  skills: z
    .array(z.string())
    .nullable()
    .describe(
      'The specific skills, tools, or competencies the posting calls out as required or preferred, as short tags (e.g. "Excel", "Stakeholder communication"). Null or empty if none are evident.',
    ),
  formattedDescription: z
    .string()
    .describe(
      `A cleaned-up, well-structured rewrite of the job description as GitHub-flavored markdown, rendered by a real markdown parser. Must be under ${JOB_DESCRIPTION_TARGET_LENGTH} characters including markdown: condense wording to fit, but keep all substantive content (responsibilities, requirements, context). Use real "## Heading" syntax for section titles (never bold text as a stand-in for a heading), and real "- item" markdown lists (one item per line, never items strung together inline) for any enumerable content. Do not invent new claims. This field is always produced, even if other fields above are null.`,
    ),
  businessProblem: z
    .string()
    .nullable()
    .describe(
      'The specific business problem or challenge the posting says this hire should help solve, ONLY if one is explicitly stated in the text (e.g. "reduce onboarding drop-off", "fix a backlog of overdue reconciliations"). Return null — never invent or infer one — if the posting is only a general role description with no specific problem called out.',
    ),
});

export type ParsedJobDescription = z.infer<typeof parsedJobDescriptionSchema>;
