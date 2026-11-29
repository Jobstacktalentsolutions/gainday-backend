# Known gap: duplicate/novelty checks embed narrative text only

**Where:** `src/modules/generation/utils/embedding.util.ts`, consumed by the critic's novelty and duplicate checks.

`taskContentToEmbeddingText` embeds only `title`, `scenarioDescription`, and `questionPrompt`. It omits `objectiveComponent` and `openEndedComponent`.

Different narratives can therefore hide equivalent tasks, while similar narratives can make tasks with different structured components look like duplicates. Role-scoped searches do not address this limitation of the embedded content.

Revisit if these cases accumulate in the question bank. Including relevant structured task content would increase embedding input size and cost. Anchors are generated later during grading and are unavailable to this check.

# Known gap: exhausted retries retain only the final draft for review

**Where:** `src/modules/generation/nodes/admin-review-flag.node.ts`.

When critic attempts are exhausted, the review record contains the current draft and its failure reasons as a single attempt. That draft is also retained in the simulation with `inReview: true`. Earlier drafts are not compared to select the best attempt.

The earlier ranking-placeholder report is partly resolved: length feedback now identifies the field, measured length and limit, asks repairs to preserve real item names, rejects positional labels, and checks whether ranking items are named in candidate-visible context. The context check flags a task when at least half its items are unmatched; it does not require every ranking item to match or validate classification items this way.
