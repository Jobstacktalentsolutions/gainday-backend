const OVERGENERATE_PROMPT = `Generate a diverse candidate pool of plausible on-the-job tasks for
this role, using general and industry-specific knowledge. Favour tasks that need role-specific
expertise rather than general office skills. Generate more candidates than will ultimately be
used — variety at this stage is what avoids repetitive/generic output later.
Each candidate's taskType MUST be one of the allowed types listed below; do not invent new types.`;

export function buildOvergeneratePrompt(
  allowedTypesDescription: string,
  candidatePoolSize: number,
): string {
  return `${OVERGENERATE_PROMPT}\n\nAllowed task types:\n${allowedTypesDescription}\n\nGenerate exactly ${candidatePoolSize} candidates.`;
}
