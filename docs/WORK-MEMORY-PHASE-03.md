# Work Memory analysis

Work Memory can suggest links from verified local evidence to work items. Analysis starts off. Review the source scope and choose a local adapter before starting. The configured call limit applies to the local analysis worker. It does not report a provider subscription balance.

## Evidence and review

- Whole-turn links require a complete, verified turn. A compound prompt can produce exact selections when each task and its item reference are identifiable. Uncovered or conflicting requests enter unassigned review.
- Work-item ownership is checked separately from topic similarity. A named project must match a recorded project on the selected item. References used only for comparison do not change task ownership. A project-qualified split requires all targets to resolve, and the write transaction rechecks them.
- A continuation may inherit a verified, adjacent decision in the same session, agent, and scope. Pending, rejected, stale, or ambiguous evidence cannot become an automatic continuation.
- The worker checks candidate versions, authorization, and overlapping manual decisions before writing. An accepted or rejected review remains authoritative across adapter changes. An outdated decision request returns a conflict.
- Pausing or restarting retains checkpoints. Reauthorization is explicit when source ownership changes. Revocation and clearing prevent previously read content from appearing in scoped results.
- Export and handoff use only current linked evidence and redact common credential formats by default. Original links retain the verified message revision and UTF-16 selection.

## Privacy and startup

The migration is additive. The analysis queue, grants, and analysis item search index start empty. Analysis uses a local adapter and never contacts an external model. First authorization prepares retrieval from the local work-item catalog. With `DASHBOARD_AUTO_HISTORY_SCAN=0`, startup and periodic corpus passes leave enrolled transcript sources alone. Already indexed data, event-level updates for opted-in sources, and explicit indexing remain available.

## Verification

The synthetic matrix contains 115 prompts. It exercises scope and project ownership, multiline intent, manual decisions, and exact splits. The local worker produced 28 whole-turn links, 21 splits, 58 expected reviews, and eight additional reviews, with zero wrong links in this fixture. Those eight reviews remain a coverage follow-up. This work was accepted by the local operator. The synthetic scores and counts do not measure real-model accuracy.

Run the synthetic worker test and the full checks from an isolated workspace.

```sh
node --test server/__tests__/work-memory-analysis-worker.test.js
npm run verify
npm run build
bash .claude/skills/i18n-parity/scripts/i18n-audit.sh
```

The integrated build was checked through the HTTP entry point and component tests. Desktop and 412 px interactions were not rerun on the final integrated build.
