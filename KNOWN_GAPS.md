# Known gap: duplicate/novelty checks embed narrative text only

**Where:** `src/modules/generation/utils/embedding.util.ts`, consumed by the critic's novelty and duplicate checks.

`taskContentToEmbeddingText` embeds only `title`, `scenarioDescription`, and `questionPrompt`. It omits `objectiveComponent` and `openEndedComponent`.

Different narratives can therefore hide equivalent tasks, while similar narratives can make tasks with different structured components look like duplicates. Role-scoped searches do not address this limitation of the embedded content.

Revisit if these cases accumulate in the question bank. Including relevant structured task content would increase embedding input size and cost. Anchors are generated later during grading and are unavailable to this check.

# Known gap: exhausted retries retain only the final draft for review

**Where:** `src/modules/generation/nodes/admin-review-flag.node.ts`.

When critic attempts are exhausted, the review record contains the current draft and its failure reasons as a single attempt. That draft is also retained in the simulation with `inReview: true`. Earlier drafts are not compared to select the best attempt.

The earlier ranking-placeholder report is partly resolved: length feedback now identifies the field, measured length and limit, asks repairs to preserve real item names, rejects positional labels, and checks whether ranking items are named in candidate-visible context. The context check flags a task when at least half its items are unmatched; it does not require every ranking item to match or validate classification items this way.

# Known gap: staged chats are not scored

**Where:** `src/modules/grading/task-eligibility.ts`, `src/modules/submissions/staged-chat/staged-chat.service.ts`.

Grading skips `STAGED_CHAT` tasks. Replies are saved and `getFinishedTranscript` returns the transcript with its checkpoints, but nothing calls it. The overall score is averaged over the other tasks. `docs/gainday-tasks-and-interfaces-guide.html` (and its PDF) says the transcript is graded.

Fix: add a transcript grader and feed its result into the roll-up.

# Known gap: scoring is not calibrated

**Where:** `src/modules/grading/roles/*.anchor-config.ts`, `src/modules/grading/task-category-scores.ts`.

Role weights and the 50/50 blend of answer-key and written scores are starting choices. They have not been compared with human marking.

# Known gap: generated facts have no external source

**Where:** `src/modules/generation/`.

Rules, policies and industry claims in tasks come from the model's own knowledge. Nothing checks them against an outside source.

# Known gap: tasks in one simulation can share a theme

**Where:** `src/modules/generation/critic/duplicate-check.ts`, thresholds in `src/config/ai.config.ts`.

The duplicate check only blocks very close matches (0.92 within a simulation, 0.95 against the bank), so near-lookalike scenarios pass. See also the embedding gap above and `generation-prompt-changelog.md` (open issue: novelty).

# Known gap: no admin actions for doubtful anchors or failed grading

**Where:** `src/modules/grading/anchors/anchor-generation.service.ts`, `src/modules/grading/grading.service.ts`.

`question_bank.anchorsNeedReview` has no admin screen, and a `GRADING_FAILED` submission has no retry action. Both need a developer.
