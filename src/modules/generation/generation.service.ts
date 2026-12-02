import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { Embeddings } from '@langchain/core/embeddings';
import { DRIZZLE } from '../../db/db.constants';
import type { DrizzleDb } from '../../db/client';
import {
  jobExtractions,
  jobs,
  users,
  employerProfiles,
  UserRole,
  JobStatus,
} from '../../db/schema';
import {
  GENERATION_MODEL,
  CRITIC_MODEL,
  TASK_GENERATION_MODEL,
  EMBEDDINGS,
} from '../ai/ai.constants';
import { GENERATION_QUEUE } from './generation.constants';
import { RoleRegistry } from './roles/role-registry';
import {
  buildGenerationGraph,
  generationRecursionLimit,
} from './graph/generation.graph';
import { GenerationConfig } from './graph/generation-context';
import { GenerationState } from './state/generation-state';
import {
  GenerationProgress,
  GenerationProgressTracker,
} from './generation-progress';
import { generationBullJobId } from './generation-progress.service';
import { Job } from '../../db/schema';
import { SimulationTask } from '../../db/schema/simulations.schema';
import { TestGenerateDto } from './dto/test-generate.dto';
import {
  generateTaskContent,
  modifyTaskContent,
} from './task-content-generator';
import { randomUUID } from 'crypto';
import { TaskSpecError } from './roles/role-module.interface';
import { resolveSeniority } from './task-text-rules';
import { JobBoardCacheService } from '../jobs/job-board/job-board-cache.service';

export interface GenerationResult {
  category: string;
  intent: string;
  problem: string | null;
  finalizedTasks: SimulationTask[];
  adminReviewItemsPersisted: number;
}

const TEST_EMPLOYER_EMAIL = 'pipeline-test@gainday.internal';

const REQUIRED_TASK_FIELDS = [
  'title',
  'scenarioDescription',
  'questionPrompt',
  'interfacePayload',
] as const;

function hasRequiredTaskFields(task: SimulationTask): boolean {
  return REQUIRED_TASK_FIELDS.every((field) => task[field] != null);
}

@Injectable()
export class GenerationService {
  private readonly logger = new Logger(GenerationService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDb,
    @InjectQueue(GENERATION_QUEUE) private readonly generationQueue: Queue,
    @Inject(GENERATION_MODEL) private readonly generationModel: BaseChatModel,
    @Inject(CRITIC_MODEL) private readonly criticModel: BaseChatModel,
    @Inject(TASK_GENERATION_MODEL)
    private readonly taskGenerationModel: BaseChatModel,
    @Inject(EMBEDDINGS) private readonly embeddings: Embeddings,
    private readonly roleRegistry: RoleRegistry,
    private readonly configService: ConfigService,
    private readonly jobBoardCache: JobBoardCacheService,
  ) {}

  async queueGeneration(jobId: string): Promise<void> {
    this.logger.log(`Queueing simulation generation for Job ID ${jobId}`);
    // BullMQ ignores add() when a job with the same id already exists, so a failed run must be
    // cleared first or a retry would silently do nothing.
    const previous = await this.generationQueue.getJob(
      generationBullJobId(jobId),
    );
    if (previous && (await previous.isFailed())) {
      await previous.remove();
    }
    await this.generationQueue.add(
      'generate-simulation',
      { jobId },
      { jobId: generationBullJobId(jobId) },
    );
  }

  /**
   * Runs the compiled LangGraph pipeline for a job and persists the resulting extraction,
   * simulation tasks, and any admin-review items. Called by GenerationProcessor.
   */
  async runGeneration(
    job: Job,
    onProgress?: (progress: GenerationProgress) => Promise<void>,
  ): Promise<GenerationResult> {
    this.logger.log(`Starting generation graph for Job ID ${job.id}`);
    const startedAt = Date.now();

    const config: GenerationConfig =
      this.configService.getOrThrow('generation');

    const graph = buildGenerationGraph({
      generationModel: this.generationModel,
      criticModel: this.criticModel,
      taskGenerationModel: this.taskGenerationModel,
      embeddings: this.embeddings,
      db: this.db,
      roleRegistry: this.roleRegistry,
      config,
    });

    if (!job.description) {
      throw new Error(
        `Job ${job.id} has no description; cannot run generation on an incomplete draft`,
      );
    }
    if (job.seniority === null) {
      throw new Error(
        `Job ${job.id} has no seniority level; the employer must choose one before generation`,
      );
    }

    const initialState: Partial<GenerationState> = {
      jobId: job.id,
      jobDescription: job.description,
      requiredSkills: job.requiredSkills,
      businessProblemRaw: job.businessProblem || undefined,
      declaredRole: job.role === null ? undefined : job.role,
      seniority: job.seniority,
    };

    const tracker = new GenerationProgressTracker(config.selectedTaskCount);
    await onProgress?.(tracker.start());

    const stream = await graph.stream(initialState, {
      streamMode: ['updates', 'values'],
      recursionLimit: generationRecursionLimit(config),
    });
    let finalState: GenerationState | undefined;
    for await (const [mode, chunk] of stream) {
      if (mode === 'values') {
        finalState = chunk;
        continue;
      }
      for (const [node, update] of Object.entries(
        chunk as Record<string, Partial<GenerationState>>,
      )) {
        const progress = tracker.onNodeCompleted(node, update);
        if (progress) {
          await onProgress?.(progress);
        }
      }
    }
    if (!finalState) {
      throw new Error(
        `Generation graph produced no final state for Job ID ${job.id}`,
      );
    }

    this.logger.log(
      `Graph invoke complete for Job ID ${job.id} in ${((Date.now() - startedAt) / 1000).toFixed(1)}s: ` +
        `${finalState.finalizedTasks.length} finalized task(s), ${finalState.adminReviewItems.length} admin-review item(s)`,
    );

    await this.db
      .insert(jobExtractions)
      .values({
        jobId: job.id,
        category: finalState.category,
        intent: finalState.intent,
        problem: finalState.problem,
        candidatePool: finalState.candidatePool,
      })
      .onConflictDoUpdate({
        target: jobExtractions.jobId,
        set: {
          category: finalState.category,
          intent: finalState.intent,
          problem: finalState.problem,
          candidatePool: finalState.candidatePool,
          updatedAt: new Date(),
        },
      });

    // Review rows are written by adminReviewFlagNode as each slot is flagged.
    const adminReviewItemsPersisted = finalState.adminReviewItems.length;

    const mappedTasks: SimulationTask[] = finalState.finalizedTasks.map(
      (task, index) => ({
        id: `${job.id}-task-${index + 1}`,
        questionBankId: task.questionBankId,
        taskType: task.taskType,
        category: finalState.category,
        title: task.taskContent.title,
        expectedDurationMinutes: task.taskContent.expectedDurationMinutes,
        scenarioDescription: task.taskContent.scenarioDescription,
        questionPrompt: task.taskContent.questionPrompt,
        objectiveComponent: task.taskContent.objectiveComponent,
        openEndedComponent: task.taskContent.openEndedComponent,
        rubric: task.taskContent.rubric,
        businessProblemDerived: task.taskContent.businessProblemDerived,
        interfaceType: task.taskContent.interfaceType,
        interfacePayload: task.taskContent.interfacePayload,
        inReview: task.inReview ?? false,
        slotIndex: task.slotIndex,
      }),
    );
    const finalizedTasks = mappedTasks.filter(hasRequiredTaskFields);
    if (finalizedTasks.length < mappedTasks.length) {
      this.logger.warn(
        `Dropped ${mappedTasks.length - finalizedTasks.length} task(s) with null required fields for Job ID ${job.id}`,
      );
    }

    return {
      category: finalState.category,
      intent: finalState.intent,
      problem: finalState.problem,
      finalizedTasks,
      adminReviewItemsPersisted,
    };
  }

  /**
   * Regenerates a single task for a job outside the main graph: reuses the job's already-
   * persisted extraction (category/intent/problem — never re-runs extraction.node.ts) and skips
   * the critic entirely (novelty/duplicate/relevance checks). Does NOT persist anything — the
   * result is ephemeral until the employer accepts it via PUT /simulations/:id.
   *
   * Two distinct paths depending on what's provided (this is the "two pipelines" split — not a
   * single generator with an optional hint):
   *  - guidance + existingTask both present → EDIT: modifyTaskContent() changes only what the
   *    employer asked for on the task they already have, keeping taskType/interfaceType and
   *    everything else fixed. This is "regenerate this task with an instruction."
   *  - otherwise → FRESH: generateTaskContent() picks a random allowed task-pattern type and
   *    writes a brand-new task, optionally nudged by guidance if there was no existingTask to
   *    anchor an edit to. This is "add a task" or "regenerate" with no specific instruction.
   */
  async regenerateTask(
    jobId: string,
    guidance?: string,
    existingTask?: SimulationTask,
  ): Promise<SimulationTask> {
    const [extraction] = await this.db
      .select()
      .from(jobExtractions)
      .where(eq(jobExtractions.jobId, jobId));
    const [jobRecord] = await this.db
      .select({ seniority: jobs.seniority })
      .from(jobs)
      .where(eq(jobs.id, jobId));

    if (!extraction) {
      throw new Error(
        `Job ${jobId} has no job_extractions row yet — run full generation before regenerating a single task`,
      );
    }

    const roleModule = this.roleRegistry.resolve(extraction.category);
    if (roleModule.allowedTaskPatternTypes.length === 0) {
      throw new Error(
        `Role module for category "${extraction.category}" has no allowed task-pattern types configured`,
      );
    }

    let taskContent: Awaited<ReturnType<typeof generateTaskContent>>;

    try {
      if (guidance && existingTask) {
        taskContent = await modifyTaskContent({
          model: this.taskGenerationModel,
          roleModule,
          category: extraction.category,
          intent: extraction.intent,
          problem: extraction.problem,
          seniority: jobRecord?.seniority ?? null,
          existingTask,
          guidance,
        });
      } else {
        const patternTypeDef =
          roleModule.allowedTaskPatternTypes[
            Math.floor(
              Math.random() * roleModule.allowedTaskPatternTypes.length,
            )
          ];
        taskContent = await generateTaskContent({
          model: this.taskGenerationModel,
          roleModule,
          category: extraction.category,
          intent: extraction.intent,
          problem: extraction.problem,
          seniority: jobRecord?.seniority ?? null,
          taskType: patternTypeDef.key,
          briefDescription: patternTypeDef.description,
          guidance,
        });
      }
    } catch (err) {
      if (err instanceof TaskSpecError) {
        throw new BadRequestException(
          `The model's figures did not form a valid task (${err.message}). Try regenerating.`,
        );
      }
      throw err;
    }

    return {
      // An edit keeps the same task identity; a fresh task gets a new one.
      id: existingTask?.id ?? randomUUID(),
      // Always null: even on an edit, the content just changed, so any previously-persisted
      // question_bank entry no longer matches it — no anchors/grading possible until it's
      // accepted and actually (re-)written to question_bank.
      questionBankId: null,
      taskType: taskContent.taskType,
      category: extraction.category,
      title: taskContent.title,
      expectedDurationMinutes: taskContent.expectedDurationMinutes,
      scenarioDescription: taskContent.scenarioDescription,
      questionPrompt: taskContent.questionPrompt,
      objectiveComponent: taskContent.objectiveComponent,
      openEndedComponent: taskContent.openEndedComponent,
      businessProblemDerived: taskContent.businessProblemDerived,
      interfaceType: taskContent.interfaceType,
      interfacePayload: taskContent.interfacePayload,
    };
  }

  /**
   * No-auth test entrypoint: creates a throwaway job (and a shared throwaway employer, if not
   * already present) from ad-hoc input, then runs the real generation pipeline against it —
   * exercises the actual persistence path (job_extractions, question_bank, admin review) rather
   * than a shortcut. Intended for local/manual pipeline testing only, not production traffic.
   */
  async runTestGeneration(dto: TestGenerateDto): Promise<GenerationResult> {
    let [testEmployer] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, TEST_EMPLOYER_EMAIL));

    let testEmployerProfile: typeof employerProfiles.$inferSelect | undefined;

    if (!testEmployer) {
      const created = await this.db.transaction(async (tx) => {
        const [newUser] = await tx
          .insert(users)
          .values({
            email: TEST_EMPLOYER_EMAIL,
            role: UserRole.EMPLOYER,
            authProvider: 'local',
            isEmailVerified: true,
          })
          .returning();

        const [newProfile] = await tx
          .insert(employerProfiles)
          .values({
            userId: newUser.id,
            fullName: 'Pipeline Test Employer',
            companyName: 'Pipeline Test Co',
          })
          .returning();

        return { newUser, newProfile };
      });
      testEmployer = created.newUser;
      testEmployerProfile = created.newProfile;
    } else {
      [testEmployerProfile] = await this.db
        .select()
        .from(employerProfiles)
        .where(eq(employerProfiles.userId, testEmployer.id));
    }

    if (!testEmployerProfile) {
      throw new Error('Test employer profile not found');
    }

    const [testJob] = await this.db
      .insert(jobs)
      .values({
        title: 'Pipeline Test Job',
        description: dto.description,
        requiredSkills: dto.requiredSkills ?? [],
        role: dto.role ?? null,
        seniority: resolveSeniority(dto.seniority),
        location: 'N/A',
        employmentType: 'N/A',
        salaryRange: { min: null, max: null, currency: 'GBP' },
        applicationDeadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        businessProblem: dto.businessProblem,
        status: 'GENERATING',
        employerId: testEmployerProfile.id,
      })
      .returning();

    this.logger.log(
      `Running test generation for throwaway Job ID ${testJob.id}`,
    );

    try {
      const result = await this.runGeneration(testJob);
      await this.db
        .update(jobs)
        .set({ status: JobStatus.DRAFT, updatedAt: new Date() })
        .where(eq(jobs.id, testJob.id));
      await this.jobBoardCache.invalidateAll();
      return result;
    } catch (err) {
      await this.db
        .update(jobs)
        .set({ status: 'GENERATION_FAILED', updatedAt: new Date() })
        .where(eq(jobs.id, testJob.id));
      throw err;
    }
  }
}
