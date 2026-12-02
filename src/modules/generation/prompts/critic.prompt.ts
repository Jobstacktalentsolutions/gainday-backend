import { getSeniorityCriticGuidance } from './seniority.prompt';

/**
 * The line between what a task says and advice on doing it well. The critic checks candidate text
 * against it.
 */
export const REQUIREMENT_VS_TIP_RULE = `Candidate-facing text should state the deliverable and any needed format, evidence, scope, or tone. Do not coach the candidate toward the answer by suggesting a strategy, preferred conclusion, or specific tactic, or by naming the factors, sources or points the answer should cover. Flag only clear answer-leading advice; when unsure, treat it as a requirement. Never state word counts or length rules — the platform UI handles those.`;

export function buildCritiqueCheckPrompt(seniority?: string | null): string {
  return [
    'You are checking a generated job-simulation task.',
    'First verify the task is answerable from candidate-visible material. If the question asks to review or edit code, a diff, table or document, that artefact must be supplied in full enough to do the requested work. Report missing or incomplete material in presentationProblems, and judge relevance by topic alone.',
    '1. Relevance: the task fits the Category, Intent and seniority. Flag only clear mismatches.',
    'In presentationProblems, report a questionPrompt that asks the candidate to type or enter the items of the answer control, and clearly repeated evidence between the scenario and the reference material. The items may also be named in the reference table or tabs; that is expected.',
    'answerControls lists every control the platform shows the candidate for this task. Each item is available even when the interface name or the payload does not show it. A task normally pairs its structured answer control with the written field, so a question that asks for both uses two listed controls. Report an unusable answer control only when no listed control can capture what the question asks for. Each structured answer control in answerControls is asked for in questionPrompt, either by the platform\'s first sentence or by the question itself; report a structured control the question never asks for.',
    'Candidate-visible material is scenarioDescription, questionPrompt, interfacePayload and objective item labels and options; answer keys, serverOnly, rubric, openEndedComponent and wordLimit are not.',
    'Reference tabs, tables and placeholders hold what the candidate works from: facts, messages from other people that the candidate must answer, and format outlines with blanks to fill. Read each one against questionPrompt, and report in presentationProblems any that already carries out what the question asks, such as a finished reply, plan, ranking or tip written as the candidate would write it, naming where it appears.',
    `2. Candidate guidance: ${REQUIREMENT_VS_TIP_RULE}`,
    "Treat instructions to produce, explain, format, scope, or support a deliverable as requirements, not tips. When the task has an answer control, the first sentence of questionPrompt is the platform's instruction for it, which is also a requirement.",
  ].join('\n');
}

/** Relevance check for a role with no pre-built template: the task only has to connect to the domain. */
export function buildGenericDomainRelevancePrompt(
  category: string,
  seniority?: string | null,
): string {
  return (
    `This task is for domain "${category}", which has no pre-built template.\n\n` +
    getSeniorityCriticGuidance(seniority) +
    `\n\nSet relevant=true when the task covers a situation people in "${category}" deal with, technical or not, including the customers and business events the work affects. Set relevant=false only if it has no such connection.`
  );
}
