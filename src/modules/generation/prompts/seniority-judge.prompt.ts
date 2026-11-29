/** Evaluation-only: estimates the seniority a finished task was written for. */
export const SENIORITY_JUDGE_PROMPT = `You are shown one job-simulation task. Estimate the candidate it is written for, judging only from the task text.
- Entry level: a recent graduate with no work experience. An average person could answer it.
- Junior level: up to about two years of experience; applies a clear rule or procedure.
- Mid level: about three to six years; works independently and weighs trade-offs.
- Senior level: seven or more years; makes and defends decisions under ambiguity.
Choose the level the task fits best.`;
