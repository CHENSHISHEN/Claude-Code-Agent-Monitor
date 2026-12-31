# Work Memory Phase 2

## Baseline and operating boundaries

Database, browser, and performance checks used generated transcripts and an isolated home and data directory. The test server was bound to loopback. Phase 2 creates items only through deliberate user actions and makes no model requests.

## Local G2 acceptance

| Area | Evidence |
| --- | --- |
| Items, turns and segments | A single prompt contributed two exact UTF-16 selections to two items. An item also linked a frozen turn from a second session and showed both sessions chronologically. Original-message links carried the recorded revision, scope and selection. |
| Manual decisions and audit | Test requests exercised create, edit, reject, unlink, restore, move, split, merge and undo. Two concurrent writes with the same version produced one accepted edit and one 409. A recorded refusal survived relinking and merging. |
| Scope and retention | Tests checked scoped listing, detail, audit and export, and separately confirmed newly enrolled pairs and revoked histories. A stale authorization preview returned 409. Revocation, ownership changes and derived-index clearing preserved manual decisions without returning the old anchor or text. Item evidence tables store references. |
| Appends and original availability | A generated transcript with 10,003 records received 24 rapid appends with concurrent reads. Reads exposed temporary verification and then recovered. A subsequent deletion reported the evidence unavailable and retained its link. The API distinguishes verifying, ambiguous, changed, stale and unavailable states. |
| Human, scheduled and delegated activity | A synthetic set of 100 runs created zero work items. Evidence distinguishes scheduled templates and run IDs. Child evidence kept the exact parent and was excluded from human-input exports. Orca association uses explicit linkage or an already cached exact Workbench match. |
| Timeline, export and handoff | HTTP tests checked Markdown, JSON, human-input and handoff modes, including exclusion of unrelated content and scope-hidden evidence. The bounded endpoint returns 413 if a complete export would exceed its limit. A component test checked the exact handoff clipboard payload using a stubbed clipboard. |

### Browser and upgrade regression

A synthetic database with legacy Workbench project and review rows, usage, and two indexed sessions was first opened by the accepted G1 integration. Opening it with Phase 2 preserved those legacy rows and all four original message IDs and revisions. SQLite integrity and foreign-key checks passed.

In Chrome on macOS, the running dashboard found a Chinese prompt, created an item, attached a selected phrase, attached a separate session turn, and opened the highlighted original. Returning to the item and rejecting then restoring the evidence updated the timeline. Markdown and JSON exports through the running server contained the selected phrase and the second turn reply. The unrelated parts of the first turn were absent.

### Automated verification

- `npm run verify` passed, including headers, formatting, and frontend type checking. The server reported 2,035 passed, zero failed, and one existing platform-specific SIGTERM skip. The frontend reported 617 passed across 62 files.
- The verification suite included eight two-character Chinese search requests paired with status requests during a 35,000-message backfill. Observed search times in the recorded run were 16–24 ms on this test machine.
- `npm run build`, five-language parity (173 checks), wiki sizing and `git diff --check` passed. The build reported the existing Vite chunk-size and Browserslist data-age warnings.
- A separate loopback HTTP smoke test forced the Node SQLite fallback, then verified database startup, work-item creation, listing and versioned edit.



## Independent G2 review remediation

| Finding | Permanent regression and observed result |
| --- | --- |
| P0-1 · Unsafe whole-turn boundaries | A separate stream projection records turn openings and uncertain boundaries. The HTTP regression checks image-only input, input over 256 KiB, an invalid message shape, malformed JSON and an explicit parent branch. In all five cases the export stopped at the verified prefix, marked the evidence incomplete and excluded the next reply. |
| P0-2 · Source rebinding | Search, pending selections, original links and export references carry the source identity bound to the session, stream and ownership epoch. A changed registration with the same session, native UUID and prompt produced a distinct identity. The old and unstamped links and the old pending request failed closed. A fresh link resolved the replacement's distinct reply. |
| P0-3 · Revocation during export | Before an export is delivered, Work Memory rechecks every artifact stamp, participating stream and the index read generation. A deterministic HTTP regression held the second artifact open, cleared the scoped index, then exercised the final response. It returned 409 without either session's text. |
| P1-1 · Stable rejection | Whole-turn refusals apply to the opening identity and selection refusals apply to the message and range. A late reply could not bypass a refusal. An explicit restore lifted it. |
| P1-2 · Metadata scope | Item metadata keeps its source and provider scope. Cross-scope merge returned 409, and metadata from a multi-source item stayed out of a narrower list and detail. |
| P1-3 · Bot and child-agent entry | A scoped Conversation picker exposes original-message anchors for Bot and subagent records. The human search stayed empty for those inputs. The regressions linked both kinds through the public picker and preserved run and parent metadata. |
| P1-4 · Large evidence detail | Evidence cards and message pages have separate budgets. The 4,105-reference regression could list and page all five cards and split a card. An oversized complete export still returned 413. |
| P1-5 · Export and handoff redaction | Default Markdown, JSON and copied handoff context mask common credential formats in content and metadata. A selection containing only part of a credential was masked based on the full original message. Preview reports scope, incomplete and unavailable entries, and detected matches. Unmasked download requires an explicit request and confirmation. |

The final `npm run verify` passed with 2,041 server tests and 618 frontend tests, zero failures, and one existing platform-specific SIGTERM skip. The 21 Work Memory HTTP tests passed. Eight two-character Chinese searches during backfill completed in 16–25 ms on this machine. Production build, five-language parity (173 checks), Wiki sizing and the Git whitespace check passed. Build warnings identify the existing Vite chunk size and Browserslist data age.

A copy of the preceding synthetic Phase 2 database upgraded from item schema 1 to 3. The migration preserved one item, its version, two evidence decisions, four message IDs and revisions. SQLite integrity and foreign-key checks passed. Scope and authorization tests use isolated databases. Previously captured whole turns without boundary verification stay incomplete until safely recaptured. Older deep links without source identity need to be regenerated from search or Conversation.

An isolated headless Chrome profile used the built dashboard through its loopback production entry. It opened Conversation, browsed Bot evidence, followed a source-stamped anchor, linked it to an item, opened the export preview and verified the redacted JSON from the running server. Clipboard behavior was covered by a stubbed frontend test. Live Orca, other operating systems and desktop packaging were outside the run. The redaction rules cover recognized credential formats and cannot identify arbitrary confidential text.

## Second independent review remediation

- The Codex index reads native task and turn metadata before filtering message text. A verified completion ends that turn. An unexplained switch or a filtered opening stops capture and marks the bounded evidence incomplete. Regressions cover incremental lifecycle records, a changed native ID on an assistant response or event, and an excluded AGENTS user message. Full exports and handoff exclude the next turn.
- Item schema 4 rebuilds the Codex boundary projection through the opt-in worker. It holds previously captured Codex whole turns until their exact references can be verified by recapture. The migration keeps stored references and decisions. A legacy snapshot with a next-turn reply stayed incomplete after a correctly bounded recapture created a separate evidence link.
- A rejection now applies to the source-scoped turn opening or the exact message and range. Existing linked siblings become unlinked. Move into a rejected identity fails, and either merge direction preserves the refusal. Explicit restore acts on the rejected entry, and undo restores the preceding eligible decisions. Regressions cover distinct turn snapshots, revised selections, neighboring selections, migration of legacy conflicts, move, both merge directions, restore, and undo.

Full `npm run verify` passed with 2,045 server tests, 619 frontend tests, zero failures, and one existing platform-specific SIGTERM skip. Work Memory had 25 focused cases, including the schema migration. Eight concurrent two-character Chinese searches during backfill took 14–28 ms on this machine. Production build, five-language parity (173 checks), Wiki sizing and `git diff --check` passed. The build retained the existing Vite chunk-size and Browserslist warnings.

The production entry served an isolated headless Chrome profile at loopback. The browser opened two Codex captures, copied scoped handoff through a test clipboard, rejected one capture and verified that both were suppressed, then restored the explicitly selected capture. The previous synthetic schema 3 database was also copied and upgraded to schema 4. The live migration retained three evidence decisions and all six message IDs and revisions, and passed SQLite integrity and foreign-key checks. Production data and desktop packaging were outside this run.
