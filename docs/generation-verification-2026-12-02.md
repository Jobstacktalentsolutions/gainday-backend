# Generation verification, 2 December 2026

## Assessment

The generation graph completes and persists its output reliably in this sample. The outputs are not yet consistently suitable for unattended publication. Seniority produces visibly shorter, simpler entry-level tasks and denser senior tasks, but some senior difficulty is decorative stakeholder pressure rather than a well-supported decision. Missing evidence and incorrect technical claims can still pass the critic.

This is a bounded sample, not a statistical quality or fairness certification. Four role families and all four seniority levels were represented; every role/level combination was not tested. Seniority separation was assessed by human inspection of the generated material, without a blind judge or candidate timing study.

## Method and isolation

- Real configured chat provider: OpenRouter, `openai/gpt-oss-120b`. Real configured Gemini embeddings.
- Real `GenerationService.runGeneration`, LangGraph extraction/planning/generation/critic/repair/retry/persistence, and PostgreSQL database.
- Each case used a dedicated PostgreSQL connection and an explicit transaction. Synthetic employer/job fixtures remained uncommitted. After inspecting inserted question-bank rows and extraction, the transaction was rolled back and a query confirmed the job was absent.
- No jobs were published, no migrations or resets ran, and no emails or payments were sent.
- Queue and cache collaborators were guarded unused boundaries for the initial matrix. The `runTestGeneration` check simulated cache invalidation rather than invalidating the shared cache.
- These checks did not exercise HTTP validation/authentication, BullMQ processing, frontend rendering, candidate submission or grading.
- Artifacts and temporary harnesses are under ignored `tmp/verification-2026-12-02/`. They contain synthetic task text and transient identifiers, not credentials.

The initial process retained its imported source snapshot while controller fixes were developed. Targeted retests used fresh processes. Initial-matrix rates must not be presented as rates after every fix.

## Initial full-graph matrix

Every row produced four tasks, four corresponding question-bank records and one job extraction. All rollback and post-rollback absence checks passed.

| Role | Seniority | Seconds | Critic evaluations | Failed evaluations | Tasks retained for review |
|---|---|---:|---:|---:|---:|
| Sales / SDR | Entry | 62.6 | 6 | 3 | 1 |
| Sales / SDR | Senior | 64.6 | 5 | 1 | 0 |
| Finance / Accounting | Junior | 39.1 | 4 | 0 | 0 |
| Finance / Accounting | Senior | 40.9 | 4 | 0 | 0 |
| Customer Service | Entry | 60.5 | 7 | 4 | 1 |
| Customer Service | Mid | 36.8 | 4 | 0 | 0 |
| Generic / Frontend Engineering | Entry | 99.3 | 8 | 4 | 0 |
| Generic / Frontend Engineering | Senior | 111.6 | 9 | 6 | 1 |
| Total | | 515.4 combined case-seconds | 47 | 18 | 3 |

There were 32 finalized tasks and 15 additional critic evaluations beyond one per task. Eighteen evaluations failed; three final failures exhausted the cap and were retained for review. No provider transport, schema, quota or rate-limit failures were observed in this matrix. The retries came from content and critic/validator decisions.

The real candidate sanitization function was applied to all 32 outputs. No objective answer-key or rubric fields remained. This checks the serialization boundary; it does not establish that candidate-visible prose contains no answers.

## Retry causes and quality findings

### Ranking names: repeated false rejection

Sales Entry's inbox task used labels such as `Hot prospect reply` while its scenario said a hot prospect replied. The ranking validator required a contiguous matching name. Three attempts failed despite the same items clearly being described, and the last draft was retained for review. Generic Senior had the same failure for fix labels.

The controller aligned generation and repair guidance with the existing validator: give each item a short name and use it verbatim in both the label and candidate context. Two fresh repairs of the original Sales Entry failure passed the length/context checks and critic. This verifies the sampled repairs, not a universal semantic-matching guarantee.

### Finished answers in evidence: caught and repaired

Sales Senior generated a `Prioritized Items` tab containing an already ordered inbox. The critic rejected it and repair replaced it with unordered evidence. Generic Senior generated a finished Markdown review inside a placeholder; two repairs were needed before a blank placeholder passed.

### Handoff evidence: repeated false rejection

Customer Service Entry's fixed `Handoff brief` tab contained a receiving team, deadline and facts. It did not contain a complete addressed handoff with the requested approval ask. The critic nevertheless treated it as the completed answer on all three attempts. Customer Service Mid passed the same template shape without a retry.

The controller renamed the tab to `Case facts` without removing evidence. A separate tester reported baseline false rejection in 3/3 replays and none in 3/3 label-only replays. That is small-sample evidence of label sensitivity, not proof that the critic can always distinguish notes from a finished answer.

### Spec-backed diagnostic instructions: missing control request

An Entry diagnostic task asked only for a written message despite displaying a multi-select control. The critic rejected the first draft, then accepted a repair that still omitted the selection request. The spec-backed generation path had not applied the shared objective instruction.

After the controller routed spec-backed questions through that helper, two fresh diagnostic generations explicitly requested selection and passed the critic. The hidden-answer validity concern below remains separate.

### Finance chart: schema wording alone did not fix incorrect keys

The initial journal template mapped every expense to `Repairs and maintenance expense`, including internet service, printer ink and office supplies. Its candidate table could include an ambiguous transaction excluded from the journal-entry references while asking for entries for every transaction.

A first fix constrained model input descriptions to fit the narrow chart. Human review found the mismatch persisted in 3/4 fresh probes despite all four passing the critic. The controller then changed the generic expense account to `Operating expenses`. Four final fresh probes used that chart consistently for sampled running costs; three passed the critic outright, while one received the unrelated false control complaint below. This is evidence for the broad account correction. It does not certify all accounting judgments or model-generated policy statements.

The controller subsequently added a deterministic `Payment` column identifying `Paid from Cash at bank`. That column was covered by a separate focused regression; the four live probes predate it.

### Critic control inference: inconsistent false positives

Generic Senior's critic claimed a ranking control did not exist because the interface was named `TEXT_AREA`, despite an explicit `answerControls` list. A final finance probe similarly called a read-only evidence table an unusable answer control because the question did not ask the candidate to fill it.

An A/B replay used the exact failed generic draft, same current prompt/model/settings and three repetitions per variant. Baseline and a variant removing interface names both passed 3/3. The original failure was not reproduced; there is no demonstrated benefit supporting removal of interface labels from this experiment.

### Generic role quality: severe misses despite successful completion

- Senior task 1 referred to a diff and requested a merge recommendation, but contained no diff or reference tabs. Its plain rich-text interface only supplied an answer field.
- Senior task 4 requested exact code changes but supplied no code. Its scenario ended mid-attribute at `missing ARIA role=`. The critic passed it.
- Senior ranking text asserted browser/CSS causes without sufficient technical evidence. Such domain claims need review, independently of whether the answer widget works.
- Entry generated three button failures among four tasks. Different task types did not guarantee varied work scenarios.
- The generic extracted intent demanded code review, diagnosis, prioritization and a Markdown comment. The planner selected action/ranking/workflow tasks; the critic then rejected some for not fulfilling that whole intent, driving most of the Generic Entry retries.

## Test-entrypoint isolation check

The existing test service changed successful synthetic jobs to `ACTIVE`, making a local test capable of publishing into the shared database. The controller changed success to `DRAFT`.

Two full real-model `runTestGeneration` calls ran inside rollback transactions. Both ended `DRAFT`, produced four persisted tasks, called the fake cache boundary once, and left no job after rollback. The first temporary harness inspected extraction using its own seed-job ID rather than the service-created ID; that test-harness error was corrected and the check repeated. The corrected second run took 38.3 seconds and confirmed extraction persistence as well.

Counting these service-entrypoint calls, this lane executed 10 full graph runs and generated 40 tasks, all rolled back. The main comparison matrix remains the eight runs and 32 tasks above. Additional task-level probes generated or repaired 12 drafts, and the interface-label A/B made six critic calls.

## Final focused checks

The controller added an explicit evidence prerequisite to the actual critic request: material that the question requires must be available to the candidate. A separate tester replayed five controls against the updated source. The missing-diff and missing/truncated-code cases were rejected, a task with supplied code was accepted, the original leaked-email case was rejected, and the handoff with its tab renamed `Case facts` was accepted. Artifacts: `final-critic-controls.json` in the ignored verification directory. These are focused real-critic replays, not another full matrix or proof that repair will always provide the missing evidence.

Controller-reported final verification: backend 154 tests across 29 suites passed, TypeScript check passed, and frontend 19 tests across eight files passed. Those results supplement the real graph/provider evidence; none establishes an HTTP, worker or browser journey.

Commands from `gainday-backend`:

```powershell
pnpm exec jest --runInBand --testPathPatterns='modules/generation|jobs.publication|simulations/candidate-task|grading/objective' --silent
pnpm exec tsc --noEmit -p tsconfig.build.json
```

Command from `gainday-frontend`:

```powershell
pnpm exec vitest run src/features/candidate/components/TaskResponseInput.test.tsx src/features/candidate/components/interfaceAnswers src/features/candidate/components/objectiveAnswers src/features/candidate/utils/responseLimits.test.ts src/features/candidate/staged-chat/ReplyBox.test.tsx
```

Live harness commands from `gainday-backend` (temporary scripts and their synthetic artifacts are ignored):

```powershell
pnpm exec node tmp/verification-2026-12-02/live-matrix.cjs
pnpm exec node tmp/verification-2026-12-02/live-matrix.cjs --endpoint
pnpm exec node tmp/verification-2026-12-02/retest-fixes.cjs --serial
pnpm exec node tmp/verification-2026-12-02/retest-fixes.cjs --finance
pnpm exec node tmp/verification-2026-12-02/critic-interface-ab.cjs
```

Re-running these scripts uses the current source, providers and existing question bank, so it will not reproduce the initial source snapshot or exact stochastic outputs.

## Deferred backlog and limits

1. Continue monitoring missing-evidence and truncated-content generation. The updated critic rejected the saved failures in focused replays, but the generator still produced them in the initial matrix. Verify that repairs supply the evidence without diluting the intended work.
2. Decide whether each generic task must fulfill the entire extracted intent or whether the simulation covers it collectively. Align planning and criticism to that decision.
3. Validate objective diagnostic keys against information candidates actually receive. The current template derives the best question pair from hidden cause/response data; a mathematically unique pair can still be an arbitrary real-world choice to the candidate.
4. Replace decorative seniority complexity with decision-relevant facts. Some Finance Senior cases mention operating floors, policy thresholds or funding ceilings without supplying their values. A senior task should expose meaningful uncertainty rather than expect invented facts.
5. Review technical claims in generic tasks. The critic's relevance and presentation checks are not a reliable domain-correctness check.
6. Clarify journal task scope: the ambiguous transaction is written-only. Avoid asking for a structured entry for every visible transaction or inventing account codes that are absent from the supplied account list.
7. Continue measuring critic false positives for factual evidence and control metadata. A read-only table is evidence, not a structured answer that must be requested.
8. Repeated work scenarios, full role-by-level coverage, staged-chat generation and interaction, real queue progress, HTTP/API contracts and browser rendering remain unverified by this lane. No generated staged-chat case appeared in the bounded matrix.
9. Historical shared-database data and existing generated tasks were not modified. Fixes do not retroactively correct old tasks or grading anchors.

No source changes were made by the live tester. Controller fixes and other testers' regressions must be assessed together with this live evidence before a release claim.
