import type { RoleModule } from '../roles/role-module.interface';

export function buildIntentProblemPrompt(
  category: string,
  guidance: Pick<
    RoleModule['extraction'],
    'intentFramingGuidance' | 'expectedTaskGuidance'
  >,
): string {
  return `You are extracting Intent and Problem from a recruiter's job
posting input, for a role in the category "${category}".

${guidance.intentFramingGuidance}
${guidance.expectedTaskGuidance}

Intent is always required: the skills and competencies the posting asks the hire to demonstrate. Describe
them even when the category does not fit the posting; never write "not applicable". Problem is the specific business problem the employer describes wanting this hire
to help solve — extract it ONLY if it is actually stated in the input. If no business problem is
stated, return null for problem. Never invent or infer a problem that is not present.`;
}
