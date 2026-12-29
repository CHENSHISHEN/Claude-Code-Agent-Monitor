# Changelog

User-facing changes to the dashboard. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/). This file starts at 2.6.0; earlier
releases have no entry here.

## [Unreleased]

### Security

- Dependency upgrades that clear every critical and high Dependabot alert. Major bumps: `tar` 7 to 8
  (archive import, monitoring installer, desktop build), `zod` 3 to 4 (MCP server), `vitest` 3 to 4
  (client tests), and `vsce` replaced by its official successor `@vscode/vsce` (extension packaging).
- MCP tool input schemas no longer advertise `additionalProperties: false`, and argument validation
  errors use zod 4 wording. Unknown arguments are still dropped, as before.
- Building the desktop app now needs Node.js 22.22.2+, 24.15+, or 26+ (required by `node-gyp` 13).

### Changed

- `DASHBOARD_UPDATE_CHECK=0` now turns off every automatic update check, not only the scheduler.
  `GET /api/updates/status`, which a dashboard tab calls when it loads, answers at once with
  `update_check_disabled: true` instead of running `git fetch`, and the sidebar button reads "Update
  checks disabled" until a check runs. Manual checks still work: `POST /api/updates/check`, the
  **Check for updates** button, `ccam updates check`, and the `dashboard_check_for_updates` MCP tool.

### Security

- Browser API writes, the `/api/run` routes, WebSocket upgrades and CORS share one origin check.
  The browser source must match the request's scheme, host and port, or a full origin listed in the
  new `DASHBOARD_ALLOWED_ORIGINS`. Command-line and server-to-server clients that send no browser
  source headers keep working. Behind a TLS-terminating proxy, set `DASHBOARD_ALLOWED_ORIGINS` to
  the public HTTPS origin and preserve the browser-facing `Host`.
- `POST /api/settings/clear-data` requires `{"confirm":"CLEAR_ALL_DATA"}` and deletes in one
  transaction, so a failed delete leaves the captured data untouched. The dashboard UI,
  `ccam clear-data` and the MCP tool send the confirmation themselves; a script that called the
  route without a body now gets `400 CONFIRMATION_REQUIRED`.

### Fixed

- The VAPID key file is written atomically with mode `0600`, so two starting processes no longer
  leave a partial file behind.

### Changed

- `npm run test:server` keeps the dashboard data directory away from the real one
  (`server/__tests__/isolate-data`).

## [2.6.2] - 2026-12-06

### Merged from upstream

Everything in upstream `master` as of 2026-12-05 (`4bb688f3`), the fixes made there since v2.5.0,
merged without conflicts:

- Codex sessions without hooks are no longer shown as "Interrupted" while their rollout is still
  being written; an interrupted session whose rollout changed within the working-idle window goes
  back to working and keeps its real activity time.
- Reading a live Codex rollout's tool events touches `updated_at` only for an active session, so
  the working-idle watchdog does not misfire; historical backfills leave it as it was.
- Importing a subagent's recorded tool events reads them once instead of probing each call, so an
  import no longer grows with the square of the number of tool calls.

### Fixed

- The local release bump (`npm run release:bump`) no longer stops on version numbers that are
  deliberate references: the entries of this file and the third-party action pinned in
  `.github/workflows/cla.yml`.

## [2.6.1] - 2026-12-06

### Added

- **A second Codex home on a remote source** (`remote_codex_home_alt`). A source can mirror the
  `~/.codex` of another OS user on the same machine, the same way it mirrors its main Codex home,
  and the result counts as Codex sessions of that source. Off until set. Set it in Settings →
  Remote Data Sources or through `POST`/`PATCH /api/remote-sources`; `ccam sources` lists it.
- **OpenCode as a provider** (`opencode`), collected by a remote source through
  `remote_opencode_home`: the OpenCode data directory of the machine's login user, usually
  `~/.local/share/opencode`. A read-only program sent over the SSH connection and run by the
  remote `python3` — nothing is installed there — reads session titles, directories, token usage
  per model, the user's prompts and tool-call summaries into a snapshot. Model replies, tool
  inputs and outputs, and account tables never leave the machine. OpenCode sessions show on the
  Sessions page, in the provider filter and in event grouping, and report through
  `opencode_status` and `last_sync_counts.providers.opencode`; they never decide whether a sync
  succeeds.
- **Token usage for Antigravity sessions, read by magpie.** Antigravity's own store has no token
  counts. With `remote_magpie_bin` a source runs that user's
  `magpie sessions --json --limit 5000` and adds the result to its Antigravity sessions by id.
  The dashboard does the same for this machine in the background: `DASHBOARD_MAGPIE_BIN` (defaults
  to the binary bundled with the macOS app, off when none is found) and `DASHBOARD_MAGPIE_SYNC_MS`
  (default `60000`; the first run is three seconds after startup, `0` turns it off). A sync
  reports the result in `last_sync_counts.magpie`.
- **Token usage and cost from magpie gateways on the Analytics page.**
  `DASHBOARD_MAGPIE_GATEWAY_PORTS` (default `3425`) names the loopback ports of this machine's
  magpie gateways and `remote_magpie_gateways` those of a remote source. Each sync copies every
  request they metered into the new `gateway_usage` table, and Claude Code, Codex and OpenCode
  then report tokens and cost from these rows instead of from transcripts: every request the
  agent made, at the cost the gateway billed, where transcripts only hold the successful main
  requests that their retention still keeps. A provider read this way carries no estimate
  (`estimated_tokens` is 0) and its sessions and archives are no longer read for the statistics;
  Antigravity keeps its session usage. `GET /api/analytics` returns a `gateway_usage` block
  (`applies`, `stale`, one entry per source with its gateways) and a sync reports each read in
  `last_sync_counts.magpie_gateways`. The page says so beneath the stat cards, in red when a read
  is overdue: the last read failed, or none succeeded in the last 15 minutes.
  `DASHBOARD_GATEWAY_USAGE=0` reads transcripts only and syncs no gateway.

### Changed

- After the upgrade the Analytics numbers of a dashboard with magpie gateways rise by the
  requests transcripts never held. A dashboard without a gateway reports what it did before.
- `POST`/`PATCH /api/remote-sources` accept `remote_codex_home_alt`, `remote_opencode_home`,
  `remote_magpie_bin` and `remote_magpie_gateways`. `INVALID_REMOTE_HOME` now also covers the new
  home and binary fields, and the new `INVALID_REMOTE_MAGPIE_GATEWAYS` rejects anything but `null`
  or a list of ports between 1 and 65535, like `"3425,3426"`. Deleting a source also deletes the
  usage copied from its gateways.
- New event types `opencode_user_message` and `opencode_tool_call`.
- Schema: four columns on `remote_sources` (the fields above); new tables `gateway_usage`,
  `gateway_sync_state` and `token_usage_pre_repair_v3`; a `codex_ingest_state.opening_unrepaired`
  column.
- The token reconciliation of `scripts/import-history.js` can be narrowed to named sessions,
  falls back to the transcript path stored on a session row, and skips inherited usage like the
  live parser does.

### Fixed

- **Codex counted usage twice in resumed and forked threads.** A rollout that continues another
  thread opens with the cumulative counters of that thread, and live ingestion and the dated
  reads took them for new usage. Only `last_token_usage` of that opening record counts now.
  Rollout files whose name carries a `_<segment uuid>` suffix were not recognised as archives
  either, which kept their calls out of the dated reads and left the usage estimated.
- **Claude Code counted inherited usage twice.** A resumed or forked session copies the usage
  records of the session it continues; they now count once wherever usage is read: live parsing,
  history import and the dated reads.
- **A one-time repair settles stored totals.** It removes from `token_usage` what the two fixes
  above stop at the source. It runs once per database, 30 seconds after startup, copies the rows
  to `token_usage_pre_repair_v3` before changing them and leaves the marker
  `.token-repair-v3.done`; it waits while another dashboard shares the data directory. It shares
  the `DASHBOARD_TOKEN_REPAIR` switch with the earlier pass (`0` skips both), and
  `npm run repair-tokens` re-runs the Claude Code part by hand. Live ingestion marks a rollout
  whose opening snapshot it could not settle with `codex_ingest_state.opening_unrepaired`; the
  repair re-reads those rollouts.
- **Remote source cards** showed a wrong magpie status and "0 sessions" for OpenCode after a sync
  that changed nothing; both now read the fields the server writes.
- The first-run dialog and Settings listed the products without OpenCode, in every language.
- Chinese copy: the gateway status line in Settings uses the colon of the lines around it, and
  the gateway note on the Analytics page separates list items the Chinese way.

### Docs

- `README-EN.md` with its four translations, `ARCHITECTURE.md`, `docs/API.md`, `docs/DATABASE.md`,
  `server/README.md`, `.env.example`, the wiki and `openapi.yaml` describe the fields, variables,
  event types, tables and error codes above.

## [2.6.0] - 2026-12-01

### Added

- **Antigravity as a provider** (`agy`). Antigravity has no hooks, so a read-only poller mirrors
  its summary database (`~/.gemini/antigravity-cli/conversation_summaries.db`, plus
  `history.jsonl` for start times and prompt previews) into the dashboard. `DASHBOARD_AGY_HOME`
  names the data home and `DASHBOARD_AGY_SYNC_MS` the poll interval; `GET`/`PUT
  /api/settings/agy-home` repoint the home at runtime. Antigravity has its own card in the
  data-scope picker and in Settings → Info, is a provider in every filter, and is a third
  provider in Run Agent next to Claude Code and Codex.
- **Antigravity on remote sources.** `remote_agy_home` (default `~/.gemini/antigravity-cli`) syncs
  only the two small summary files over SSH, never the conversations tree. `remote_agy_home_alt`
  folds a second Antigravity home on the same machine — another OS user's — into the same source.
- **Incremental remote mirrors.** When both ends have rsync, each sync hardlinks unchanged files
  against the published tree with `rsync --link-dest` and moves only what changed; without rsync
  the scp transport is used as before. `DASHBOARD_REMOTE_RSYNC_BIN` pins or disables the local
  binary. Because size and time stamps can drift, every source re-transfers its whole tree once
  per local day, in the first sync after midnight (`DASHBOARD_REMOTE_DAILY_FULL=0` opts out).
- **Machine data scope.** A bar above the page content switches every scoped page between all
  machines, this machine and a single source, and the Sessions list badges local rows with their
  machine too. The alert feed accepts the same `sources=` filter.
- **Token analytics** on the Analytics page (`GET /api/analytics`): hour, day, week and month
  series as stacked bars or lines, an agent-to-model treemap, a searchable model ranking and a
  53-week calendar, plus a heatmap toggle between events and tokens. A time-range selector — today
  by default, 24 hours, 7 days, 30 days, all time or a custom window — narrows every metric, and
  `GET /api/pricing/cost` honours it.
- **Session execution graph** on the Session Detail page: a turn rail with a hover preview of the
  conversation and, per turn, a graph of the user's input, model replies, ReAct iterations, tool
  batches and parallel branches. Filter by skills, MCP, hooks, sandbox policy, approvals and
  subagents, and jump between matches.
- **Orchestration coverage** on the Workflows page: the execution coverage of the current scope
  as a graph, the execution graph of any single session behind a picker, and recorded model
  delegation highlighted.
- **Agent Config** with one layout for Claude Code, Codex and Antigravity: viewers and editors
  that scale with the viewport, local subagent definitions, local slash-command history, and a
  read-only Antigravity tab (settings summary, MCP servers, built-in skills).
- **Run Agent:** a saved conversation opens with an empty prompt, so that its history can be read
  before a follow-up is sent.

### Changed

- The language switcher moved from the sidebar footer to a Settings section, the sidebar collapses
  through a handle on the layout border, and Run Agent no longer shows beta labels.

### Fixed

- Tokens and cost are bucketed by the time of each call; usage without a call time falls back to
  the session start and is reported as estimated. Compressed local Codex rollouts count once,
  whether a session is active or archived, and checkpoints that replay a declared ancestor are
  skipped.
- Workflow analytics:
  - Live tool calls are counted per call.
  - Workflow patterns are deduplicated per session, so a percentage can no longer exceed 100.
  - Compaction pseudo-agents are left out of subagent totals, types, edges and patterns.
  - Tokens recovered are summed over the sessions that actually compacted.
  - Session durations come from the last event, not from the import or sync time.
  - Co-occurrence counts distinct sessions per ordered type pair.
  - Cancelled, timed-out and aborted runs count as errors, and unknown states as working.
  - Provider and source filters apply to `GET /api/workflows/runs`.
- The Tokens tab stays reachable after switching analytics tabs, and trend bars keep one width
  across granularities.
- Codex injected content no longer counts as a user turn, and compound commands record skill
  reads and structured MCP calls.
- A user skill installed through a directory link could not be opened; its `SKILL.md` can be
  previewed now and stays read-only. Skill and profile counts follow symlinks.
- The Sessions project filter no longer repeats source badges.
- Deleting a session's snapshots no longer fails on a directory symlink under Node 24 and later:
  the link is removed and its target is left untouched.
