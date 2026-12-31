# Work Memory index and Overview

Work Memory indexes human messages from explicitly enrolled sources. Search results carry the current source, message identity, revision and bounded context. The combined dashboard retains Monitor, Workbench, Health and Overview.

## Provider boundaries

- Claude Code reads native user and assistant records, including verifiable queued prompts. Compact summaries, harness instructions and tool output do not count as human input.
- Codex uses native turn and message identities where available. Omitted or ambiguous boundaries stop whole-turn captures.
- Remote evidence uses an existing local mirror or snapshot. Work Memory does not retrieve missing original text directly over SSH.
- Unsupported formats, unavailable originals and uncertain origin report separate states. Equal prompt text does not establish a shared message identity.

## Index and privacy

The additive SQLite projection stores indexed human text in scoped tables. A bounded query returns literal matches from the FTS candidate set. Original reads verify the file, scoped native identity and revision. Byte-block checks preserve incremental append semantics and detect rewritten input. Incomplete writes remain resumable. Explicit directory exclusions and source ownership changes revoke affected text.

`DASHBOARD_AUTO_HISTORY_SCAN=0` suppresses startup and periodic transcript sweeps while retaining explicitly requested imports, original reads, and event-level updates for enrolled sources. Clearing or revoking the derived index retains manual item decisions without exposing stale text.

Synthetic regressions are in `server/__tests__/fixtures/work-memory/`. The HTTP suite covers compressed snapshots, unchanged and rewritten input, concurrency, source changes, pagination and precise original anchors.
