import { Logger } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { GenerationContext } from '../graph/generation-context';
import {
  GenerationState,
  GenerationStateUpdate,
} from '../state/generation-state';
import { plannedSimulationSchema } from '../schemas/task-candidate.schema';
import { buildPlanTasksPrompt } from '../prompts/plan-tasks.prompt';
import { formatAllowedTaskTypes } from '../prompts/shared.prompt';
import {
  RoleModuleNotConfiguredError,
  TaskPatternTypeDefinition,
} from '../roles/role-module.interface';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { TaskCandidateRecord } from '../../../db/schema/job-extractions.schema';
import { withGeminiSafeStructuredOutput } from '../../ai/gemini-structured-output.util';

const logger = new Logger('GenerationPipeline:planTasks');

export interface TaskPlanRequest {
  targetCount: number;
  allowedTypes: TaskPatternTypeDefinition[];
  category: string;
  intent: string;
  problem: string | null;
  skillLevel?: string | null;
}

/** Asks the model to plan the simulation's tasks. Shared by the pipeline and the seniority evaluation. */
export async function requestTaskPlan(
  model: BaseChatModel,
  request: TaskPlanRequest,
) {
  const allowedTypeKeys = request.allowedTypes.map((t) => t.key) as [
    string,
    ...string[],
  ];
  const planner = withGeminiSafeStructuredOutput(
    model,
    plannedSimulationSchema(allowedTypeKeys),
  );
  const allowedTypesDescription = formatAllowedTaskTypes(request.allowedTypes);
  const prompt = buildPlanTasksPrompt(
    request.targetCount,
    allowedTypeKeys.length,
    request.skillLevel,
  );
  return planner.invoke([
    new SystemMessage(
      `${prompt}\n\nAllowed task types:\n${allowedTypesDescription}`,
    ),
    new HumanMessage(
      JSON.stringify({
        category: request.category,
        intent: request.intent,
        problem: request.problem,
        skillLevel: request.skillLevel ?? null,
      }),
    ),
  ]);
}

export function planTasksNode(ctx: GenerationContext) {
  return async (state: GenerationState): Promise<GenerationStateUpdate> => {
    const targetCount = ctx.config.selectedTaskCount;
    const allowedTypes = state.roleModule.allowedTaskPatternTypes;
    const allowedTypeKeys = allowedTypes.map((t) => t.key);
    if (allowedTypeKeys.length === 0) {
      throw new RoleModuleNotConfiguredError(state.category);
    }

    const isConstrained = allowedTypeKeys.length < targetCount;
    logger.log(
      `Planning ${targetCount} simulation tasks for job ${state.jobId} (category="${state.category}", availableTypes=${allowedTypeKeys.length}, constrained=${isConstrained})`,
    );

    const result = await requestTaskPlan(ctx.generationModel, {
      targetCount,
      allowedTypes,
      category: state.category,
      intent: state.intent,
      problem: state.problem,
      skillLevel: state.skillLevel,
    });

    let candidatePool: TaskCandidateRecord[] = [];

    if (!isConstrained) {
      // Standard Case (N >= K): Strictly unique task types
      const seenTypes = new Set<string>();
      const candidateList: TaskCandidateRecord[] = [];

      for (const c of result.candidates) {
        if (!seenTypes.has(c.taskType)) {
          seenTypes.add(c.taskType);
          candidateList.push({
            candidateId: c.candidateId,
            taskType: c.taskType,
            briefDescription: c.briefDescription,
            selected: true,
          });
        }
      }

      // If any duplicates were filtered out, fill with unused allowed types
      if (candidateList.length < targetCount) {
        const unusedTypes = allowedTypes.filter((t) => !seenTypes.has(t.key));
        for (const t of unusedTypes) {
          if (candidateList.length >= targetCount) break;
          seenTypes.add(t.key);
          candidateList.push({
            candidateId: `cand-${candidateList.length + 1}`,
            taskType: t.key,
            briefDescription: `Practical on-the-job exercise testing ${t.description.toLowerCase()}`,
            selected: true,
          });
        }
      }

      candidatePool = candidateList.slice(0, targetCount).map((c, i) => ({
        ...c,
        candidateId: `cand-${i + 1}`,
      }));
    } else {
      // Constrained Case (N < K): Use every available type at least once, duplicate crucial types
      const seenTypes = new Set<string>();
      const candidateList: TaskCandidateRecord[] = [];

      for (const c of result.candidates) {
        seenTypes.add(c.taskType);
        candidateList.push({
          candidateId: c.candidateId,
          taskType: c.taskType,
          briefDescription: c.briefDescription,
          selected: true,
        });
      }

      // Guarantee every allowed type is included at least once
      const missingTypes = allowedTypes.filter((t) => !seenTypes.has(t.key));
      for (const missing of missingTypes) {
        // If candidate list already meets or exceeds targetCount, replace a duplicate entry
        const typeCounts = new Map<string, number>();
        for (const c of candidateList) {
          typeCounts.set(c.taskType, (typeCounts.get(c.taskType) ?? 0) + 1);
        }

        let duplicateIdx = -1;
        for (let i = candidateList.length - 1; i >= 0; i--) {
          if ((typeCounts.get(candidateList[i].taskType) ?? 0) > 1) {
            duplicateIdx = i;
            break;
          }
        }

        const injected: TaskCandidateRecord = {
          candidateId: `cand-injected-${missing.key}`,
          taskType: missing.key,
          briefDescription: `Practical on-the-job exercise testing ${missing.description.toLowerCase()}`,
          selected: true,
        };

        if (candidateList.length >= targetCount && duplicateIdx !== -1) {
          candidateList[duplicateIdx] = injected;
        } else {
          candidateList.push(injected);
        }
        seenTypes.add(missing.key);
      }

      // If still fewer than targetCount, repeat the primary allowed types
      let fillIdx = 0;
      while (candidateList.length < targetCount) {
        const fallbackType = allowedTypes[fillIdx % allowedTypes.length];
        candidateList.push({
          candidateId: `cand-fill-${candidateList.length + 1}`,
          taskType: fallbackType.key,
          briefDescription: `Focused scenario testing ${fallbackType.description.toLowerCase()}`,
          selected: true,
        });
        fillIdx++;
      }

      candidatePool = candidateList.slice(0, targetCount).map((c, i) => ({
        ...c,
        candidateId: `cand-${i + 1}`,
      }));
    }

    logger.log(
      `Planned ${candidatePool.length} tasks: ${candidatePool.map((c) => `${c.candidateId}[${c.taskType}]`).join(', ')}`,
    );

    return {
      candidatePool,
      selectedCandidates: candidatePool,
    };
  };
}
