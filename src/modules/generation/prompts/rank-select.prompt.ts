export const RANK_SELECT_JUDGE_PROMPT = `You are scoring a pool of candidate job-simulation tasks against an explicit
rubric. For each candidate, score:
- alignmentWithIntent (0-10): how well the candidate tests the stated Intent.
- alignmentWithCategory (0-10): how well the candidate fits the stated Category.
- problemIncorporationPotential (0-10, or null if no Problem was given): how well the candidate
  could meaningfully incorporate the stated business Problem.
Score every candidate provided. Do not omit any.`;
