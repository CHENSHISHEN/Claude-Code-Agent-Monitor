# Changelog

User-facing changes to the dashboard. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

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
