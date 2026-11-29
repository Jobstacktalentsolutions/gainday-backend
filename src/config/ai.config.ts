export const AI_PROVIDERS = {
  gemini: 'gemini',
  groq: 'groq',
  fireworks: 'fireworks',
  openrouter: 'openrouter',
} as const;

export type AiProvider = (typeof AI_PROVIDERS)[keyof typeof AI_PROVIDERS];

const FIREWORKS_MINIMAX_MODEL = 'accounts/fireworks/models/minimax-m3';

export const aiConfig = {
  // Configurable via AI_PROVIDER env variable ('gemini' | 'groq' | 'fireworks' | 'openrouter'),
  // defaulting to 'gemini'. None of Groq, Fireworks or OpenRouter is used for embeddings, so
  // switching `provider` only changes which model answers GENERATION_MODEL/CRITIC_MODEL/
  // TASK_GENERATION_MODEL/GRADING_MODEL — EMBEDDINGS always uses Gemini's embedding model
  // regardless of this setting (see ai.module.ts).
  provider: (process.env.AI_PROVIDER || 'gemini') as AiProvider,

  gemini: {
    // Light Tier: High speed and lowest cost for straightforward text & extraction
    generationModel: 'gemini-3.5-flash-lite',
    criticModel: 'gemini-3.5-flash-lite',
    // Heavy Tier: Strict JSON schema adherence & deep reasoning for complex scenarios and grading
    taskGenerationModel: 'gemini-3.5-flash',
    gradingModel: 'gemini-3.5-flash',
    embeddingModel: 'gemini-embedding-001',
    // @langchain/google-genai's GoogleGenerativeAIEmbeddings does not expose
    // outputDimensionality — gemini-embedding-001 returns a fixed 3072-dim vector
    // through this SDK. This must match the pgvector column width exactly.
    embeddingDimensions: 3072,
  },

  groq: {
    generationModel: 'openai/gpt-oss-20b',
    criticModel: 'openai/gpt-oss-20b',
    // The per-task-generation call has the deepest nested schema in the pipeline (anchors[].
    // criteria's 4 sibling free-text fields, repeated per anchor) — gpt-oss-20b reliably breaks
    // strict-mode JSON on this shape even with retries. The larger 120b model is far more
    // reliable at strict JSON adherence on deeply nested objects.
    taskGenerationModel: 'openai/gpt-oss-120b',
    // Anchor generation (grading/anchors/anchor-generation.service.ts) reuses TASK_GENERATION_MODEL
    // for the same reliability reasoning above — anchors[] is exactly that nested shape. Grading
    // itself (task-grading.service.ts) has a 4-category x {score,rationale,evidence} schema,
    // nested enough to warrant the same larger model rather than risking malformed output on a
    // call that runs unattended in a background worker.
    gradingModel: 'openai/gpt-oss-120b',
    // gradingModel: 'openai/gpt-oss-20b',
  },

  // Reached via ChatOpenAI pointed at Fireworks' base URL — see ai.module.ts. Model ids use
  // Fireworks' `accounts/fireworks/models/<name>` format.
  fireworks: {
    generationModel: FIREWORKS_MINIMAX_MODEL,
    criticModel: FIREWORKS_MINIMAX_MODEL,
    taskGenerationModel: FIREWORKS_MINIMAX_MODEL,
    gradingModel: FIREWORKS_MINIMAX_MODEL,
  },

  // Reached via @langchain/openrouter's ChatOpenRouter. Model ids use OpenRouter's
  // `<vendor>/<model>` format and are set here in code, not via env.
  openrouter: {
    generationModel: 'openai/gpt-oss-120b',
    criticModel: 'openai/gpt-oss-120b',
    taskGenerationModel: 'openai/gpt-oss-120b',
    gradingModel: 'openai/gpt-oss-120b',
    // Hosts OpenRouter tries first, in order. Fallbacks to other hosts stay on, so a request only
    // leaves this host when it is unavailable. Names must match OpenRouter's host names.
    providerOrder: ['Crusoe'],
  },

  generationTemperature: 0.9,
  criticTemperature: 0,
  // Grading must be deterministic/reproducible across repeated scoring of the same answer (doc
  // Section 9) — kept as its own key (not reusing criticTemperature) so it can be tuned
  // independently even though both are 0 today.
  gradingTemperature: 0,
};

export const generationConfig = {
  candidatePoolSize: 15,
  selectedTaskCount: 4,
  maxCriticAttempts: 3,
  duplicateSimilarityThreshold: 0.95,
  sameSimulationSimilarityThreshold: 0.92,
  noveltyCheckTopK: 5,
  // The grader scores whole numbers 0-100; anchors show what 20, 40, 60, 80 and 100 look like.
  // There is no 0 anchor: a response worse than the lowest one (blank, off-topic) simply scores
  // below it, and a 0 anchor would cost a generated response to illustrate an obvious floor.
  anchorScorePoints: [20, 40, 60, 80, 100],
};

export const gradingConfig = {
  // Anchor generate-then-critique loop cap (grading/anchors/anchor-generation.service.ts) —
  // mirrors generationConfig.maxCriticAttempts. On exhaustion the last attempt is persisted
  // anyway (grading must not be permanently blocked by one bad question) and
  // question_bank.anchorsNeedReview is set true for admin follow-up.
  maxAnchorAttempts: 3,
  // BullMQ attempts per grading job. After the last one fails the submission is marked
  // GRADING_FAILED (see GradingProcessor).
  maxJobAttempts: 10,
  // How many times a stalled grading job (its worker died mid-grading) is queued again before the
  // submission is reported as GRADING_FAILED. Separate from the attempts above: BullMQ fails a
  // stalled job without using them.
  maxStallRecoveries: 3,
  // Base delay for the exponential retry backoff of an ordinary grading failure.
  retryBackoffBaseMs: 15_000,
  // Base and cap for the (longer) backoff used when the failure is an API rate limit / quota
  // error and the provider didn't say how long to wait.
  rateLimitBackoffBaseMs: 60_000,
  rateLimitBackoffMaxMs: 30 * 60_000,
  // The stuck-submission sweeper (GradingSweeperService) runs this often and re-queues any
  // submitted PENDING/GRADING submission untouched for longer than the threshold that has no
  // live queue job.
  sweepIntervalMs: 10 * 60_000,
  stuckThresholdMs: 30 * 60_000,
  // Category weights are not configured here: each role's anchor config owns them
  // (grading/roles/*.anchor-config.ts) and the roll-up reads the submission's role.
};
