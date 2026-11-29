// Temporary hallucination check (deleted after the run). Generates tasks with the configured provider
// and judges each one with the app's own critic: its relevance check flags facts the task invents,
// conflicts with the category, or assumes facts it was not given.
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { readFileSync, writeFileSync } from 'fs';
import { generateTaskContent } from './task-content-generator';
import { GenericRoleModule } from './roles/generic/generic.role-module';
import { ChatOpenAI } from '@langchain/openai';
import { checkRelevance } from './critic/relevance-check';
import { taskLengthProblems } from './utils/task-length.util';
import { SENIORITY } from '../../common/seniority';
import { slotBudgetMinutes } from './utils/task-budget.util';

const ROOT = 'c:/workspace/Projects/gainday/gainday-backend';
const SCRATCH = 'C:/Users/enwer/AppData/Local/Temp/claude/9eba4795bc735c7c/97f734d4-7d09-4e5a-abe7-587b0c43a026/scratchpad/';
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('dotenv').config({ path: `${ROOT}/.env`, quiet: true });

const input = JSON.parse(readFileSync(`${SCRATCH}ab-input.json`, 'utf8')) as {
  category: string;
  intent: string;
  skill_level: string | null;
};
const TYPES = ['DATA_INTERPRETATION', 'GENERIC_CHOOSE_ACTION', 'GENERIC_SEQUENCE_STEPS', 'WRITTEN_JUSTIFICATION'];
const REPS = 3;
const BUDGET = slotBudgetMinutes(4);
const HALLUCINATION = /not supplied|assum|invent|fabricat|conflict|contradict|unsupported|not (?:in|provided|given|stated)|does not match|no such|unknown/i;

// Same request as the production OpenRouter provider (openai/gpt-oss-120b, host order Crusoe with
// fallbacks), built on ChatOpenAI because the ESM-only @langchain/openrouter package cannot load in jest.
const openRouter = (temperature: number): BaseChatModel =>
  new ChatOpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    model: 'openai/gpt-oss-120b',
    temperature,
    configuration: { baseURL: 'https://openrouter.ai/api/v1' },
    modelKwargs: { provider: { order: ['Crusoe'], allow_fallbacks: true } },
  });

const generationModel = (): BaseChatModel => openRouter(0.9);
const criticModel = (): BaseChatModel => openRouter(0);

it('measures hallucination flags in generated tasks', async () => {
  const rows: Record<string, unknown>[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const taskType of TYPES) {
      const row: Record<string, unknown> = { rep, taskType };
      try {
        const content = await generateTaskContent({
          model: generationModel(),
          roleModule: GenericRoleModule,
          category: input.category,
          intent: input.intent,
          problem: null,
          seniority: SENIORITY.JUNIOR,
          taskType,
          briefDescription: `Practical on-the-job exercise for a backend engineer: ${taskType}`,
          timeBudgetMinutes: BUDGET,
        });
        const pattern = GenericRoleModule.allowedTaskPatternTypes.find((t) => t.key === taskType);
        const critic = await checkRelevance(
          criticModel(),
          { taskType, taskContent: content },
          { category: input.category, intent: input.intent, problem: null, skillLevel: SENIORITY.JUNIOR } as never,
          pattern?.objectiveComponentType,
        );
        const reasons = [...critic.reasons, ...critic.presentationProblems];
        const flagged = reasons.filter((r) => HALLUCINATION.test(r));
        Object.assign(row, {
          ok: true,
          title: content.title,
          relevant: critic.relevant,
          reasonCount: reasons.length,
          hallucinationFlags: flagged.length,
          flaggedText: flagged.join(' | ').slice(0, 400),
          tips: critic.tipSentences.length,
          budgetProblems: taskLengthProblems(content, pattern?.objectiveComponentType, SENIORITY.JUNIOR, BUDGET).length,
        });
      } catch (err) {
        Object.assign(row, { ok: false, error: (err as Error).message.slice(0, 240) });
      }
      rows.push(row);
      console.log(JSON.stringify(row).slice(0, 300));
    }
  }
  writeFileSync(`${SCRATCH}hallucination-results.json`, JSON.stringify(rows, null, 1));
}, 4 * 60 * 60 * 1000);
