# Generation verification backlog

Historical audit: 2 December 2026. These findings describe stored output, not verified failures of the latest engine. No live-generation fix is claimed here.

## Evidence and limits

Read-only queries against the configured database found 67 simulations containing 257 tasks, and 67 generation-review records, 63 pending. The newest persisted simulation was generated on 29 November. A bounded sample of the latest 40 simulations included 22 from 27 November onward, containing 85 tasks, 15 marked for review. Three of those simulations contained only three tasks.

Review records retain exhausted attempts, not a complete history of successful retries. The retained development logs cover 28 November to 2 December and include 34 repair-node log events and nine exhausted-review warnings. Neither source establishes an overall retry or success rate.

The configured database contains existing historical data and has not been established as an isolated test database. Inspection used a read-only transaction. Fresh verification must use identifiable test records and must not reset or overwrite existing jobs, simulations, reviews, or queue work.

Local ignored evidence: `tmp/history-audit-report.txt`, `tmp/history-audit.json`, and `tmp/history-log-summary.json`. Raw snapshots are not intended for commit.

## Historical quality cases requiring fresh regression checks

- **Reference material reveals the answer.** Simulation `4130d114-eb64-4b84-b8f2-68636d8c1e4e`, task 4, generated 29 November, was accepted despite an email-writing task supplying a complete response in an Email Draft reference tab. Verify that reference material provides evidence rather than the requested deliverable.
- **Repair removes the work instead of supplying missing evidence.** Simulation `fc70593e-b1e0-4fdd-968a-7138511c8398`, task 2, generated 29 November: the critic correctly identified a missing leave-balance table. The final accepted task instead says the table is not shown and asks for a generic audit procedure. Verify that repairs preserve the planned skill and required evidence.
- **Policy and keyed answer conflict.** The same simulation's task 1 selects an interview slot inconsistent with a three-full-day notice rule; its weekday/date statements are also inconsistent. Verify that every keyed choice satisfies all supplied constraints.
- **A single sequence key overstates the policy.** The same simulation's task 4 orders orientation before benefits although both merely require an active HR record. Decide whether to constrain generation to total orders or support multiple valid topological orders. Until then, require an explicit dependency for every forced ordering.
- **Missing generation slots.** Simulation `50db700e-c706-4b3f-9228-ec3da45131a7`, generated 29 November, contains three tasks after an empty staged-chat customer message exhausted generation. Two sampled engineering simulations from 27 November also contain three tasks. Verify the current completion and publication rules for incomplete simulations.

## Retry causes to compare with fresh runs

- **False interface rejection:** logs on 29 November at 11:16:06, 11:16:15 and 11:33:27 UTC treat read-only reference tabs as unusable answer controls. At 11:48:01 UTC the critic incorrectly assumes a text-area interface cannot coexist with a separately rendered option-selection widget. Review records also claim table interfaces cannot capture written explanations. Current presentation contracts describe these fields and separate structured controls; current prompt edits still require live verification.
- **Valid content rejection:** historical reviews include ranking labels absent from context, reading/length budget overruns, invalid derived data and empty staged-chat turns. Keep these distinct from critic false positives when measuring retries.
- **Repair drift:** compare original and repaired task purpose, not only whether the final critic passes.

## Product decisions

- **Policy provenance:** the accepted email task presents an unverified regulator rule identifier and fine as authoritative. Decide how generated policies should be labeled fictional and when real-world regulatory assertions require sourced evidence. This audit does not establish the legal accuracy of those assertions.
- **Review history observability:** decide whether to retain each attempt, its reason, timings, model configuration and final resolution so retry rates and improvements can be measured reliably across versions.

## Fresh live verification follow-up, 2 December 2026

See `generation-verification-2026-12-02.md` for the eight-case comparison matrix, fixes and retests. These items extend the historical findings above rather than treating old rows as failures of the updated engine.

- **Generic planning and intent contract.** The planner selected allowed action/ranking/workflow types; the critic rejected them because the extracted intent required each task to include code review and a Markdown comment. Decide whether intent coverage applies to each task or to the simulation collectively, then align both stages.
- **Hidden diagnostic keys.** A uniquely separating question pair is derived from synthetic cause/answer data hidden from candidates. Decide what observable facts make that pair objectively preferable before scoring other reasonable diagnostic questions as wrong.
- **Decision-relevant seniority complexity.** Some senior tasks cite unspecified policy thresholds, operating floors or funding ceilings and multiple stakeholders without giving the facts needed to weigh them. Tune for meaningful uncertainty and trade-offs; do not equate stakeholder count with difficulty.
- **Domain correctness and scenario variety.** Generic Senior output contained unsupported browser/CSS causal claims. Generic Entry reused button failures in three tasks. Vary real work contexts and assess technical accuracy separately from schema validity and interface fit.
- **Journal scope and invented account codes.** Some questions request journal entries for every transaction even though the ambiguous case is written-only. A fresh final probe invented account codes not present in the supplied chart. The broad `Operating expenses` fix addresses the earlier repairs-account mismatch; it does not resolve these instruction issues.
- **Fresh confirmation of critic false positives.** The initial matrix reproduced the historical control-inference issue, and one final finance probe called a read-only evidence table an unusable answer control. An interface-name A/B did not reproduce the generic failure, so removing those names is not justified by that experiment.
- **Missing-evidence repair and truncation.** The updated actual critic rejected saved missing-diff and absent/truncated-code failures. Still verify that the complete repair loop restores the evidence without replacing the task with generic advice. Historical repair drift above remains relevant.
- **Coverage still outstanding.** This lane verified graph/service integration with real models and PostgreSQL transactions. HTTP validation/authentication, BullMQ workers/progress, staged-chat interaction, browser renderability and the complete role-by-seniority matrix still need their own checks. Historical rows and grading anchors were left unchanged.
