import { Logger } from '@nestjs/common';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { z } from 'zod';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { QuestionBankTaskContent } from '../../db/schema/question-bank.schema';
import {
  flexibleTaskDraftSchema,
  taskGenerationSchema,
  questionPromptDescription,
} from './schemas/task-generation.schema';
import {
  answerControls,
  presentationCapability,
} from './roles/presentation-capabilities';
import {
  validateInteraction,
  validateInteractionPresentation,
} from './roles/interaction-validation';
import {
  OBJECTIVE_COMPONENT_SCHEMAS,
  generationObjectiveSchema,
  OPEN_ENDED_COMPONENT_SCHEMAS,
} from './roles/component-schemas';
import {
  RoleModule,
  TaskPatternTypeDefinition,
  TaskSpecTemplate,
  TaskSpecError,
} from './roles/role-module.interface';
import {
  objectiveInstruction,
  withObjectiveInstruction,
  withoutObjectiveInstruction,
} from './utils/objective-instruction.util';
import { taskSpecSchema } from './schemas/task-spec.schema';
import { withGeminiSafeStructuredOutput } from '../ai/gemini-structured-output.util';
import { CustomerServiceTaskType } from './roles/customer-service/customer-service.role-module';
import { requireTaskText } from './utils/task-text.util';
import {
  shuffleObjectiveOrder,
  withAnswerKey,
} from './utils/objective-order.util';
import { InterfaceType, withWrittenWordLimit } from './roles/interface-type';
import {
  buildFlexibleDraftSystemPrompt,
  buildFlexibleSelectionSystemPrompt,
  buildGenerateTaskSystemPrompt,
  buildModifyTaskSystemPrompt,
  buildSpecTaskSystemPrompt,
} from './prompts/task-generation.prompt';
import { textLimitsForSeniority } from './task-text-rules';

const logger = new Logger('GenerationPipeline:taskContent');

export interface GenerateTaskContentParams {
  model: BaseChatModel;
  roleModule: RoleModule;
  category: string;
  intent: string;
  problem: string | null;
  seniority?: string | null;
  taskType: string;
  briefDescription: string;
  /** Employer-supplied direction for a single-task regeneration — takes priority over default
   *  variety when present. Not used by the main graph's per-slot generation. */
  guidance?: string;
  /** Why the previous attempt at this slot was rejected. The next attempt must correct them. */
  revisionNotes?: string[];
  timeBudgetMinutes?: number;
}

/**
 * Core structured-output call shared by the graph's per-slot task-generation node and the
 * standalone single-task regeneration path (GenerationService.regenerateTask) — both need the
 * exact same schema-building + prompting logic, just with different candidate/state sourcing.
 */
export async function generateTaskContent(
  params: GenerateTaskContentParams,
): Promise<QuestionBankTaskContent> {
  const {
    model,
    roleModule,
    category,
    intent,
    problem,
    seniority,
    taskType,
    briefDescription,
    guidance,
    revisionNotes,
    timeBudgetMinutes,
  } = params;

  const allowedTypeKeys = roleModule.allowedTaskPatternTypes.map(
    (t) => t.key,
  ) as [string, ...string[]];

  const patternTypeDef = roleModule.allowedTaskPatternTypes.find(
    (t) => t.key === taskType,
  );
  if (!patternTypeDef) {
    throw new Error(
      `No task-pattern-type definition found for taskType "${taskType}" in role module for category "${category}"`,
    );
  }
  if (patternTypeDef.spec) {
    return generateSpecTaskContent({
      model,
      patternTypeDef,
      spec: patternTypeDef.spec,
      category,
      intent,
      problem,
      seniority,
      briefDescription,
      guidance,
      revisionNotes,
      timeBudgetMinutes,
    });
  }
  if (
    patternTypeDef.allowedInterfaceTypes &&
    patternTypeDef.allowedInterfaceTypes.length > 1
  ) {
    return generateFlexibleTaskContent(params, patternTypeDef);
  }
  const interfaceType = patternTypeDef.allowedInterfaceTypes
    ? patternTypeDef.allowedInterfaceTypes[0]
    : patternTypeDef.interfaceType;
  const presentation = presentationCapability(interfaceType);
  const interfacePayloadSchema = patternTypeDef.openEndedComponentType
    ? withWrittenWordLimit(presentation.inputSchema)
    : presentation.inputSchema;
  const objectiveComponentSchema = patternTypeDef.objectiveComponentType
    ? generationObjectiveSchema(patternTypeDef.objectiveComponentType)
    : null;
  const openEndedComponentSchema = patternTypeDef.openEndedComponentType
    ? OPEN_ENDED_COMPONENT_SCHEMAS[patternTypeDef.openEndedComponentType]
    : null;

  const schema = taskGenerationSchema(
    allowedTypeKeys,
    interfacePayloadSchema,
    objectiveComponentSchema,
    openEndedComponentSchema,
    objectiveInstruction(patternTypeDef.objectiveComponentType),
  );
  const structuredModel = withGeminiSafeStructuredOutput(model, schema);

  const result = await structuredModel.invoke([
    new SystemMessage(
      buildGenerateTaskSystemPrompt({
        pattern: patternTypeDef,
        interfaceType,
        seniority,
        timeBudgetMinutes,
        guidance,
        revisionNotes,
      }),
    ),
    new HumanMessage(
      JSON.stringify({
        category,
        intent,
        problem,
        seniority: seniority ?? null,
        candidate: {
          taskType,
          briefDescription,
        },
      }),
    ),
  ]);

  requireTaskText(result.title, result.scenarioDescription);
  // Hard rule enforcement, not just prompt-trusted: never fabricate a business problem.
  const businessProblemDerived =
    problem === null ? false : result.businessProblemDerived;

  const interfacePayload = presentation.materialize
    ? presentation.materialize(result.interfacePayload)
    : (result.interfacePayload as Record<string, unknown>);
  const objectiveComponent = withAnswerKey(
    patternTypeDef.objectiveComponentType,
    result.objectiveComponent as Record<string, unknown> | null,
  );
  if (patternTypeDef.validateInteraction) {
    validateInteraction(
      patternTypeDef.objectiveComponentType,
      objectiveComponent,
    );
    validateInteractionPresentation(
      patternTypeDef.objectiveComponentType,
      objectiveComponent,
      interfaceType,
      interfacePayload,
    );
  }

  return {
    taskType,
    title: result.title,
    expectedDurationMinutes: result.expectedDurationMinutes,
    scenarioDescription: result.scenarioDescription,
    questionPrompt: withObjectiveInstruction(
      patternTypeDef.objectiveComponentType,
      result.questionPrompt,
    ),
    objectiveComponent:
      shuffleObjectiveOrder(
        patternTypeDef.objectiveComponentType,
        objectiveComponent,
      ) ?? undefined,
    openEndedComponent:
      (result.openEndedComponent as Record<string, unknown> | null) ??
      undefined,
    businessProblemDerived,
    interfaceType,
    interfacePayload,
  };
}

/** Generate the work first, then choose and populate a compatible presentation. */
async function generateFlexibleTaskContent(
  params: GenerateTaskContentParams,
  pattern: TaskPatternTypeDefinition,
): Promise<QuestionBankTaskContent> {
  const {
    model,
    category,
    intent,
    problem,
    seniority,
    taskType,
    briefDescription,
    guidance,
    revisionNotes,
    timeBudgetMinutes,
  } = params;
  const allowedInterfaces = pattern.allowedInterfaceTypes;
  if (!allowedInterfaces)
    throw new Error('Flexible task requires allowed interfaces');
  const objectiveSchema = pattern.objectiveComponentType
    ? generationObjectiveSchema(pattern.objectiveComponentType)
    : null;
  const openEndedSchema = pattern.openEndedComponentType
    ? OPEN_ENDED_COMPONENT_SCHEMAS[pattern.openEndedComponentType]
    : null;
  const draftModel = withGeminiSafeStructuredOutput(
    model,
    flexibleTaskDraftSchema(
      [taskType],
      objectiveSchema,
      openEndedSchema,
      objectiveInstruction(pattern.objectiveComponentType),
    ),
  );
  const draft = await draftModel.invoke([
    new SystemMessage(
      buildFlexibleDraftSystemPrompt({
        pattern,
        seniority,
        timeBudgetMinutes,
        guidance,
        revisionNotes,
      }),
    ),
    new HumanMessage(
      JSON.stringify({
        category,
        intent,
        problem,
        seniority: seniority ?? null,
        candidate: { taskType, briefDescription },
      }),
    ),
  ]);

  // A fixed object of nullable payloads avoids provider-specific discriminated unions. Validate
  // the chosen payload against its own schema after structured output has been parsed.
  const payloadSchemas: Record<string, z.ZodTypeAny> = {};
  for (const type of allowedInterfaces)
    payloadSchemas[type] = (
      pattern.openEndedComponentType
        ? withWrittenWordLimit(presentationCapability(type).inputSchema)
        : presentationCapability(type).inputSchema
    ).nullable();
  // The draft already holds the scenario and question, so the selection only overrides them when the
  // chosen controls need different wording. Making them required made the model rewrite (or blank) them.
  const selectionSchema = z.object({
    scenarioDescription: z
      .string()
      .nullable()
      .describe(
        'Null to keep the draft scenario. Otherwise the full revised scenario in GitHub-flavored Markdown.',
      ),
    questionPrompt: z
      .string()
      .nullable()
      .describe(
        `Null to keep the draft question. Otherwise the revised question. ${questionPromptDescription(
          objectiveInstruction(pattern.objectiveComponentType),
        )}`,
      ),
    payloads: z
      .object(payloadSchemas)
      .describe('Fill exactly one payload, the chosen interface. Every other payload is null.'),
  });
  const selection = await withGeminiSafeStructuredOutput(
    model,
    selectionSchema,
  ).invoke([
    new SystemMessage(
      buildFlexibleSelectionSystemPrompt(
        pattern,
        allowedInterfaces,
        revisionNotes,
      ),
    ),
    new HumanMessage(JSON.stringify({ category, intent, task: draft })),
  ]);
  // The chosen interface is the one payload that was filled in, so the choice and the payload cannot disagree.
  const filled = allowedInterfaces.filter(
    (type) => selection.payloads[type] !== null,
  );
  if (filled.length !== 1) {
    logger.warn(
      `Interface selection filled ${filled.length} payloads (${filled.join(', ') || 'none'}): ${JSON.stringify(selection).slice(0, 1500)}`,
    );
    throw new TaskSpecError(
      filled.length === 0
        ? 'No interface payload was filled in. Fill exactly one payload and set the others to null.'
        : `Several interface payloads were filled in (${filled.join(', ')}). Fill exactly one and set the others to null.`,
    );
  }
  const interfaceType = filled[0];
  const presentation = presentationCapability(interfaceType);
  const scenarioDescription =
    selection.scenarioDescription?.trim() || draft.scenarioDescription;
  const questionPrompt =
    selection.questionPrompt?.trim() || draft.questionPrompt;
  const parsedPayload: unknown = presentation.inputSchema.parse(
    selection.payloads[interfaceType],
  );
  requireTaskText(draft.title, scenarioDescription);
  const interfacePayload = presentation.materialize
    ? presentation.materialize(parsedPayload)
    : (parsedPayload as Record<string, unknown>);
  const objectiveComponent = withAnswerKey(
    pattern.objectiveComponentType,
    draft.objectiveComponent as Record<string, unknown> | null,
  );
  if (pattern.validateInteraction) {
    validateInteraction(pattern.objectiveComponentType, objectiveComponent);
    validateInteractionPresentation(
      pattern.objectiveComponentType,
      objectiveComponent,
      interfaceType,
      interfacePayload,
    );
  }
  return {
    taskType,
    title: draft.title,
    expectedDurationMinutes: draft.expectedDurationMinutes,
    scenarioDescription,
    questionPrompt: withObjectiveInstruction(
      pattern.objectiveComponentType,
      questionPrompt,
    ),
    objectiveComponent:
      shuffleObjectiveOrder(
        pattern.objectiveComponentType,
        objectiveComponent,
      ) ?? undefined,
    openEndedComponent:
      (draft.openEndedComponent as Record<string, unknown> | null) ??
      undefined,
    businessProblemDerived:
      problem === null ? false : draft.businessProblemDerived,
    interfaceType,
    interfacePayload,
  };
}

export interface ModifyTaskContentParams {
  model: BaseChatModel;
  roleModule: RoleModule;
  category: string;
  intent: string;
  problem: string | null;
  seniority?: string | null;
  existingTask: QuestionBankTaskContent;
  /** The employer's requested change — required for this path (see GenerationService.regenerateTask,
   *  which only calls this when both guidance AND an existing task are present). */
  guidance: string;
}

interface GenerateSpecTaskContentParams {
  model: BaseChatModel;
  patternTypeDef: TaskPatternTypeDefinition;
  spec: TaskSpecTemplate;
  category: string;
  intent: string;
  problem: string | null;
  seniority?: string | null;
  briefDescription: string;
  guidance?: string;
  /** Set when editing an existing task: the model returns that task with the guidance applied. */
  existingTask?: QuestionBankTaskContent;
  revisionNotes?: string[];
  timeBudgetMinutes?: number;
}

/**
 * Spec-backed generation (finance doc Section 6.2): the model writes the text and raw inputs, and
 * the template derives the table, chart and answer key in code. Throws TaskSpecError when the
 * inputs cannot form a valid task; the generation graph turns that into a failed critic check.
 */
async function generateSpecTaskContent(
  params: GenerateSpecTaskContentParams,
): Promise<QuestionBankTaskContent> {
  const {
    model,
    patternTypeDef,
    spec,
    category,
    intent,
    problem,
    seniority,
    briefDescription,
    guidance,
    existingTask,
    revisionNotes,
    timeBudgetMinutes,
  } = params;

  const openEndedComponentSchema = patternTypeDef.openEndedComponentType
    ? OPEN_ENDED_COMPONENT_SCHEMAS[patternTypeDef.openEndedComponentType]
    : null;
  // A staged chat limits each reply through its own data, not one written answer.
  const schema = taskSpecSchema(
    spec.dataSchema,
    openEndedComponentSchema,
    Boolean(openEndedComponentSchema) &&
      patternTypeDef.interfaceType !== InterfaceType.STAGED_CHAT,
  );
  const structuredModel = withGeminiSafeStructuredOutput(model, schema);

  const result = await structuredModel.invoke([
    new SystemMessage(
      buildSpecTaskSystemPrompt({
        pattern: patternTypeDef,
        seniority,
        timeBudgetMinutes,
        guidance,
        revisionNotes,
        isEdit: Boolean(existingTask),
      }),
    ),
    new HumanMessage(
      JSON.stringify({
        category,
        intent,
        problem,
        candidate: { taskType: patternTypeDef.key, briefDescription },
        existingTask,
      }),
    ),
  ]);

  const derived = spec.materialize(result.data);
  const businessProblemDerived =
    problem === null ? false : result.businessProblemDerived;
  const wordLimit = result.wordLimit ?? derived.interfacePayload.wordLimit;

  return {
    taskType: patternTypeDef.key,
    title: result.title,
    expectedDurationMinutes: result.expectedDurationMinutes,
    scenarioDescription:
      patternTypeDef.key === CustomerServiceTaskType.TICKET_TRIAGE
        ? 'Review the support queue and apply the triage guideline to decide what to do first and how to handle the remaining tickets.'
        : result.scenarioDescription,
    questionPrompt:
      patternTypeDef.key === CustomerServiceTaskType.TICKET_TRIAGE
        ? 'Use the triage guideline to select an action for every ticket. Explain why you chose the first ticket and how you will handle the others.'
        : result.questionPrompt,
    objectiveComponent: derived.objectiveComponent,
    openEndedComponent: result.openEndedComponent
      ? result.openEndedComponent
      : undefined,
    businessProblemDerived,
    interfaceType: patternTypeDef.interfaceType,
    interfacePayload: {
      interfaceType: patternTypeDef.interfaceType,
      ...derived.interfacePayload,
      ...(wordLimit ? { wordLimit } : {}),
    },
    rubric: derived.rubric,
    serverOnly: derived.serverOnly,
  };
}

export interface ReviseTaskContentParams {
  model: BaseChatModel;
  roleModule: RoleModule;
  category: string;
  intent: string;
  problem: string | null;
  seniority?: string | null;
  /** The rejected draft. The revision starts from it, so the rest of the task is kept. */
  existingTask: QuestionBankTaskContent;
  /** The critic's reasons for rejecting it, in its own words. */
  revisionNotes: string[];
}

/**
 * Repairs a rejected draft in place. The model sees the draft and the critic's reasons, and changes
 * only what those reasons name. Its output is then checked by code again, so the model never judges its
 * own repair: figure and spec checks are deterministic, and the critic reruns on the result.
 */
export async function reviseTaskContent(
  params: ReviseTaskContentParams,
): Promise<QuestionBankTaskContent> {
  const {
    model,
    roleModule,
    category,
    intent,
    problem,
    seniority,
    existingTask,
    revisionNotes,
  } = params;

  const patternTypeDef = roleModule.allowedTaskPatternTypes.find(
    (t) => t.key === existingTask.taskType,
  );
  if (!patternTypeDef) {
    throw new Error(
      `No task-pattern-type definition found for taskType "${existingTask.taskType}" in role module for category "${category}"`,
    );
  }
  if (patternTypeDef.spec) {
    return generateSpecTaskContent({
      model,
      patternTypeDef,
      spec: patternTypeDef.spec,
      category,
      intent,
      problem,
      briefDescription: existingTask.title,
      seniority,
      existingTask,
      revisionNotes,
    });
  }
  return modifyTaskContent({
    model,
    roleModule,
    category,
    intent,
    problem,
    seniority,
    existingTask,
    guidance: `Fix these problems and keep everything else. Where a section is over its limit, shorten that section to its target by removing repeated or unnecessary wording first; keep every fact the answer needs: ${revisionNotes.join(' ')}`,
  });
}

/**
 * Edits an existing task in place per employer-supplied guidance, rather than generating a fresh
 * one — used when a "regenerate" click carries a specific instruction (e.g. "make the numbers
 * larger", "change the recipient to legal"), which should modify what's already there rather than
 * discard it for an unrelated new task. taskType/interfaceType are held fixed to the existing
 * task's (an edit doesn't change what kind of task this is or how the candidate answers it).
 */
export async function modifyTaskContent(
  params: ModifyTaskContentParams,
): Promise<QuestionBankTaskContent> {
  const {
    model,
    roleModule,
    category,
    intent,
    problem,
    seniority,
    existingTask,
    guidance,
  } = params;

  const patternTypeDef = roleModule.allowedTaskPatternTypes.find(
    (t) => t.key === existingTask.taskType,
  );
  if (!patternTypeDef) {
    throw new Error(
      `No task-pattern-type definition found for taskType "${existingTask.taskType}" in role module for category "${category}"`,
    );
  }
  if (patternTypeDef.spec) {
    return generateSpecTaskContent({
      model,
      patternTypeDef,
      spec: patternTypeDef.spec,
      category,
      intent,
      problem,
      seniority,
      briefDescription: existingTask.title,
      guidance,
      existingTask,
    });
  }
  const interfaceType = existingTask.interfaceType;
  const presentation = presentationCapability(interfaceType);
  const interfacePayloadSchema = patternTypeDef.openEndedComponentType
    ? withWrittenWordLimit(presentation.inputSchema)
    : presentation.inputSchema;
  const objectiveComponentSchema = patternTypeDef.objectiveComponentType
    ? OBJECTIVE_COMPONENT_SCHEMAS[patternTypeDef.objectiveComponentType]
    : null;
  const openEndedComponentSchema = patternTypeDef.openEndedComponentType
    ? OPEN_ENDED_COMPONENT_SCHEMAS[patternTypeDef.openEndedComponentType]
    : null;

  // Single-value enum: a modify never changes taskType, only the schema-builder's shared shape
  // requires an enum rather than a literal.
  const schema = taskGenerationSchema(
    [existingTask.taskType] as [string, ...string[]],
    interfacePayloadSchema,
    objectiveComponentSchema,
    openEndedComponentSchema,
    objectiveInstruction(patternTypeDef.objectiveComponentType),
  );
  const structuredModel = withGeminiSafeStructuredOutput(model, schema);

  const result = await structuredModel.invoke([
    new SystemMessage(
      buildModifyTaskSystemPrompt({
        interfaceType,
        objectiveType: patternTypeDef.objectiveComponentType,
        referenceInterfaceTypes: [existingTask.interfaceType],
        questionWords: textLimitsForSeniority(seniority).questionWords,
      }),
    ),
    new HumanMessage(
      JSON.stringify({
        category,
        intent,
        problem,
        existingTask: {
          ...existingTask,
          questionPrompt: withoutObjectiveInstruction(
            patternTypeDef.objectiveComponentType,
            existingTask.questionPrompt,
          ),
        },
        requestedChange: guidance,
      }),
    ),
  ]);

  const businessProblemDerived =
    problem === null ? false : result.businessProblemDerived;

  const interfacePayload = presentation.materialize
    ? presentation.materialize(result.interfacePayload)
    : (result.interfacePayload as Record<string, unknown>);
  if (patternTypeDef.validateInteraction) {
    validateInteraction(
      patternTypeDef.objectiveComponentType,
      result.objectiveComponent,
    );
    validateInteractionPresentation(
      patternTypeDef.objectiveComponentType,
      result.objectiveComponent,
      interfaceType,
      interfacePayload,
    );
  }

  return {
    taskType: existingTask.taskType,
    title: result.title,
    expectedDurationMinutes: result.expectedDurationMinutes,
    scenarioDescription: result.scenarioDescription,
    questionPrompt: withObjectiveInstruction(
      patternTypeDef.objectiveComponentType,
      result.questionPrompt,
    ),
    objectiveComponent:
      (result.objectiveComponent as Record<string, unknown> | null) ??
      undefined,
    openEndedComponent:
      (result.openEndedComponent as Record<string, unknown> | null) ??
      undefined,
    businessProblemDerived,
    interfaceType,
    interfacePayload,
  };
}
