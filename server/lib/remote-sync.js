/**
 * @file remote-sync.js
 * @description Pull Claude Code, Codex, and Antigravity (agy) session history
 * from remote machines over SSH so one dashboard can monitor usage collected
 * elsewhere (e.g. a dev box or cloud VM the user drives over SSH while running
 * CCAM on their laptop).
 *
 * Design (see repo issue "Live remote/multi-machine data collection"):
 *   1. Authentication ALWAYS defers to the host's own SSH stack — ~/.ssh/config,
 *      ssh-agent, keys, known_hosts. This module stores and handles NO secrets;
 *      a source's `host` is just an ssh destination (user@host or a config alias)
 *      and `identity_file` is at most a path to a key the user already controls.
 *   2. Provider trees are mirrored into isolated staging dirs and published
 *      atomically (rename + `.previous` rollback). When BOTH ends have rsync,
 *      recursive trees transfer incrementally via
 *      `rsync -a --link-dest=<published tree>` — unchanged files hardlink to
 *      the previous generation so only changed bytes cross the wire. Without
 *      rsync the transport is a plain `scp -r` re-copy, fine for LAN-scale
 *      histories. Codex also receives its lightweight native title index
 *      without copying credentials or unrelated config. Antigravity mirrors
 *      only its two small summary files (`conversation_summaries.db` +
 *      optional `history.jsonl`) — its multi-GB conversations/ protobuf tree
 *      is never pulled. Only OpenSSH is required on the remote; rsync is an
 *      optional accelerator.
 *   3. The SAME provider importer the dashboard uses locally parses the mirror,
 *      so remote sessions, agents, tokens, costs, lifecycle state, and native
 *      Codex rename titles line up with local history. Imported rows are then
 *      tagged with the source id.
 *   4. Optional collectors ride along with a sync when configured (see
 *      `remote_opencode_home` / `remote_magpie_bin` / `remote_magpie_gateways`):
 *      an OpenCode store is read remotely into a small snapshot over SSH
 *      (opencode-snapshot.js), the login user's `magpie` binary supplies the
 *      token usage of that machine's Antigravity sessions, and the machine's
 *      magpie gateways supply the usage they metered per request
 *      (gateway-usage.js). Each records its own result and never changes the
 *      provider legs' status.
 *
 * Security posture: every external command runs via child_process with an
 * ARGUMENT ARRAY and no shell (`shell` is never set), so user-controlled values
 * are never interpolated into a shell line. On top of that, host / path / port /
 * identity-file inputs are validated against strict allowlists BEFORE they reach
 * any command (see validateSourceInput). StrictHostKeyChecking is left at the
 * SSH default — an unknown host key fails the sync rather than being trusted
 * blindly, so the user must have connected once manually (host in known_hosts).
 *
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const { createHash } = require("node:crypto");
const { spawn, execFileSync } = require("child_process");

const { getDataDir } = require("./claude-home");
const { importFromDirectory, collectJsonlFiles } = require("../../scripts/import-history");
const { findCodexTranscripts } = require("./codex-ingest");
const { importCodexFromDirectory, getCodexTranscriptSessionId } = require("./codex-import");
const { syncAgySessions, countAgySummaryRows } = require("./agy-ingest");
const { SNAPSHOT_SCRIPT, parseSnapshotOutput } = require("./opencode-snapshot");
const { syncOpencodeSessions } = require("./opencode-ingest");
const { syncMagpieUsage, MAGPIE_SESSIONS_ARGS } = require("./magpie-usage");
const {
  PERIODS,
  REMOTE_GATEWAY_SCRIPT,
  formatGatewayPorts,
  gatewayUsageEnabled,
  parseGatewayCapture,
  parseGatewayPorts,
  syncGatewayUsage,
} = require("./gateway-usage");

const REMOTE_PROVIDERS = ["claude", "codex", "agy"];
// The OpenCode collector reports through the same per-provider result shape,
// but is opt-in per source, so it is not part of the provider vocabulary above.
const COLLECTOR_PROVIDERS = ["opencode"];

// Per-source sync timeout. A first sync of a large history can take a while;
// keep it generous but bounded so a hung SSH never wedges the poller.
const SYNC_TIMEOUT_MS = parseInt(process.env.DASHBOARD_REMOTE_SYNC_TIMEOUT_MS || "600000", 10);
// Connection-test timeout — short; this is a liveness probe, not a transfer.
const TEST_TIMEOUT_MS = parseInt(process.env.DASHBOARD_REMOTE_TEST_TIMEOUT_MS || "15000", 10);
// A remote session is treated as still-active while its mirrored transcript was
// modified within this window. scp preserves remote mtimes — the same
// "recently touched ⇒ probably running" signal as local import
// (scripts/import-history.js RECENT_THRESHOLD_MS). Once the mirror stops
// advancing (the remote session ended), the session flips to completed on the
// next sync. Configurable for slow links / long-idle turns.
const REMOTE_ACTIVE_WINDOW_MS = parseInt(
  process.env.DASHBOARD_REMOTE_ACTIVE_WINDOW_MS || "600000",
  10
);
// The optional collectors run one short SSH command each. Both stay bounded so
// a hung remote program or an oversized store cannot wedge the poller.
const OPENCODE_SNAPSHOT_TIMEOUT_MS = 120_000;
const OPENCODE_MAX_BYTES = 128 * 1024 * 1024;
const MAGPIE_TIMEOUT_MS = 60_000;
const MAGPIE_MAX_BYTES = 16 * 1024 * 1024;
const GATEWAY_TIMEOUT_MS = 180_000;
const GATEWAY_MAX_BYTES = 64 * 1024 * 1024;

// In-flight source ids, so a manual "Sync now" and the background poller can't
// run two syncs against the same source (and the same staging dir) at once.
const inFlight = new Set();

// ── Validation ──────────────────────────────────────────────────────────────

// SSH destination: [user@]host or a ~/.ssh/config alias. Allowlist only chars
// that legitimately appear in those; critically, forbid a leading '-' so the
// value can never be mistaken for an ssh option (OpenSSH has no `--` end-of-
// options terminator), and forbid whitespace / shell metacharacters / ':'
// (which would break scp's host:path parsing), whitespace, and metachars.
const HOST_RE = /^[A-Za-z0-9][A-Za-z0-9._@-]*$/;
// Remote path (the remote CLAUDE_HOME). POSIX absolute, ~-rooted, Windows
// `C:/...`, WSL `wsl:~/.claude` / `wsl:/home/user/.claude`, or a UNC path
// such as `//wsl.localhost/Ubuntu/home/user/.claude` (forward slashes only).
const REMOTE_PATH_RE =
  /^(wsl:(~[A-Za-z0-9._/~-]*|\/[A-Za-z0-9._/~-]*)|~[A-Za-z0-9._/~-]*|\/[A-Za-z0-9._/~-]*|[A-Za-z]:\/[A-Za-z0-9._/~-]*|\/\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._/~-]*)*)$/;
// Whitespace + control chars (space, tab, newline, DEL, all C0 controls).
// eslint-disable-next-line no-control-regex -- intentional control-char reject
const CONTROL_OR_SPACE_RE = /[\x00-\x20\x7f]/;

class ValidationError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * Validate + normalize raw source config from the API into the shape the DB and
 * command builders expect. Throws ValidationError (with a stable `code`) on any
 * malformed field so the route can return a structured 400.
 *
 * @param {object} input raw body
 * @param {boolean} [partial] when true (PATCH), only validate provided fields
 * @returns {{label?:string,host?:string,sshPort?:number|null,identityFile?:string|null,remoteHome?:string|null,remoteCodexHome?:string|null,enabled?:number}}
 */
function validateSourceInput(input, partial = false) {
  const out = {};
  // `null` is an intentional clear for nullable settings in a PATCH (for
  // example, reverting a custom remote Codex home to ~/.codex). Distinguish it
  // from an absent property, which must preserve the stored value.
  const has = (k) => Object.hasOwn(input, k) && input[k] !== undefined;

  if (!partial || has("label")) {
    const label = typeof input.label === "string" ? input.label.trim() : "";
    if (!label) throw new ValidationError("INVALID_LABEL", "`label` is required");
    if (label.length > 100)
      throw new ValidationError("INVALID_LABEL", "`label` must be 100 characters or fewer");
    out.label = label;
  }

  if (!partial || has("host")) {
    const host = typeof input.host === "string" ? input.host.trim() : "";
    if (!host) throw new ValidationError("INVALID_HOST", "`host` is required");
    if (host.length > 255 || !HOST_RE.test(host)) {
      throw new ValidationError(
        "INVALID_HOST",
        "`host` must be an ssh destination (user@host or a ~/.ssh/config alias); no spaces or shell characters, cannot start with '-'"
      );
    }
    out.host = host;
  }

  if (has("ssh_port")) {
    if (input.ssh_port === null) {
      out.sshPort = null;
    } else {
      const port = Number(input.ssh_port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new ValidationError("INVALID_PORT", "`ssh_port` must be an integer 1-65535");
      }
      out.sshPort = port;
    }
  } else if (!partial) {
    out.sshPort = null;
  }

  if (has("identity_file")) {
    if (input.identity_file === null) {
      out.identityFile = null;
    } else {
      const raw = String(input.identity_file).trim();
      if (!raw) {
        out.identityFile = null;
      } else {
        // Expand ~ and normalize slashes for the local OS (Windows accepts C:/ or C:\).
        let expanded = raw.startsWith("~") ? path.join(os.homedir(), raw.slice(1)) : raw;
        if (process.platform === "win32") expanded = expanded.replace(/\//g, "\\");
        if (CONTROL_OR_SPACE_RE.test(expanded)) {
          throw new ValidationError(
            "INVALID_IDENTITY_FILE",
            "`identity_file` must be a path with no spaces or control characters"
          );
        }
        if (!path.isAbsolute(expanded)) {
          throw new ValidationError(
            "INVALID_IDENTITY_FILE",
            "`identity_file` must be an absolute path"
          );
        }
        out.identityFile = expanded;
      }
    }
  } else if (!partial) {
    out.identityFile = null;
  }

  const validateRemoteHome = (field, outputKey, defaultExample) => {
    if (!has(field)) {
      if (!partial) out[outputKey] = null;
      return;
    }
    if (input[field] === null) {
      out[outputKey] = null;
      return;
    }
    const rh = String(input[field]).trim();
    if (rh.includes("..") || !REMOTE_PATH_RE.test(rh)) {
      throw new ValidationError(
        "INVALID_REMOTE_HOME",
        `\`${field}\` must be a POSIX path (\`${defaultExample}\` or \`/opt/agent-home\`), a Windows path (\`C:/Users/you/.agent-home\`), a WSL path (\`wsl:${defaultExample}\`), or a UNC path; no spaces or \`..\``
      );
    }
    out[outputKey] = rh;
  };

  validateRemoteHome("remote_home", "remoteHome", "~/.claude");
  validateRemoteHome("remote_codex_home", "remoteCodexHome", "~/.codex");
  validateRemoteHome("remote_agy_home", "remoteAgyHome", "~/.gemini/antigravity-cli");
  // Optional second Antigravity home on the same machine (e.g. another OS
  // user's CLI install) — merged into the same source. No default: unset = off.
  validateRemoteHome("remote_agy_home_alt", "remoteAgyHomeAlt", "~/.gemini/antigravity-cli");
  // Optional second Codex home on the same machine (e.g. another OS user's CLI
  // install) — merged into the same source's Codex result. No default: unset = off.
  validateRemoteHome("remote_codex_home_alt", "remoteCodexHomeAlt", "/home/other/.codex");
  // Optional OpenCode store on the same machine. It is read remotely into a
  // snapshot of its local database. No default: unset = not collected.
  validateRemoteHome("remote_opencode_home", "remoteOpencodeHome", "~/.local/share/opencode");
  // Optional path to the login user's magpie binary, which records the token
  // usage of this machine's Antigravity sessions. Unset = not collected.
  validateRemoteHome("remote_magpie_bin", "remoteMagpieBin", "~/.local/bin/magpie");
  // Optional loopback ports of this machine's magpie gateways, which meter
  // every request their agents make. Unset = not collected.
  if (has("remote_magpie_gateways")) {
    if (input.remote_magpie_gateways === null) {
      out.remoteMagpieGateways = null;
    } else {
      const ports = parseGatewayPorts(String(input.remote_magpie_gateways ?? "").trim());
      if (!ports) {
        throw new ValidationError(
          "INVALID_REMOTE_MAGPIE_GATEWAYS",
          "`remote_magpie_gateways` must be loopback ports, like `3425` or `3425,3426`"
        );
      }
      out.remoteMagpieGateways = formatGatewayPorts(ports);
    }
  } else if (!partial) {
    out.remoteMagpieGateways = null;
  }

  if (has("enabled")) {
    out.enabled = input.enabled ? 1 : 0;
  }

  return out;
}

// ── Command building ──────────────────────────────────────────────────────────

/** Strip ANSI color / style escapes from command stderr (common on Windows shells). */
function stripAnsi(text) {
  return String(text || "").replace(/\u001b\[[0-9;]*m/g, "");
}

/**
 * Best-effort `SSH_AUTH_SOCK` for GUI/desktop launches that omit it. Never
 * guesses Secretive — that comes only from the user's `ssh -G` / `~/.ssh/config`.
 */
function discoverSshAuthSock() {
  if (process.env.SSH_AUTH_SOCK && fs.existsSync(process.env.SSH_AUTH_SOCK)) {
    return process.env.SSH_AUTH_SOCK;
  }
  if (process.platform === "darwin") {
    try {
      const sock = execFileSync("launchctl", ["getenv", "SSH_AUTH_SOCK"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      if (sock && fs.existsSync(sock)) return sock;
    } catch {
      /* no launchd agent — file-based keys or IdentityAgent from ssh -G */
    }
  }
  // Windows OpenSSH agent service (optional — file keys still work without it).
  if (process.platform === "win32") {
    return "\\\\.\\pipe\\openssh-ssh-agent";
  }
  return null;
}

/**
 * Environment passed to every `ssh`/`scp` child. GUI/desktop launches often omit
 * `HOME` and `SSH_AUTH_SOCK`; file-based keys need `HOME`, ssh-agent users need
 * the socket, and Secretive/1Password users get `IdentityAgent` from `ssh -G`.
 */
function buildSshChildEnv() {
  const env = { ...process.env };
  const home = os.homedir();
  if (!env.HOME) env.HOME = home;
  if (!env.USERPROFILE) env.USERPROFILE = home;
  if (process.platform === "win32") {
    if (!env.SYSTEMROOT && process.env.SystemRoot) env.SYSTEMROOT = process.env.SystemRoot;
    if (!env.USER && process.env.USERNAME) env.USER = process.env.USERNAME;
  }
  if (!env.SSH_AUTH_SOCK) {
    const sock = discoverSshAuthSock();
    if (sock) env.SSH_AUTH_SOCK = sock;
  }
  return env;
}

/** Expand `~` in paths from `ssh -G` (IdentityAgent, etc.). */
function expandSshConfigPath(p) {
  const raw = String(p || "")
    .trim()
    .replace(/^"|"$/g, "");
  if (!raw || raw === "none" || raw === "SSH_AUTH_SOCK") return raw;
  if (raw.startsWith("~/")) return path.join(os.homedir(), raw.slice(2));
  if (raw === "~") return os.homedir();
  return raw;
}

/** Explicit user config so ssh/scp match the interactive shell even when env is sparse. */
function sshConfigFileArgs() {
  const cfg = path.join(os.homedir(), ".ssh", "config");
  return fs.existsSync(cfg) ? ["-F", cfg] : [];
}

function parseSshGOutput(stdout) {
  const out = {};
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const idx = line.indexOf(" ");
    if (idx === -1) continue;
    out[line.slice(0, idx)] = line.slice(idx + 1);
  }
  return out;
}

/** Cache `ssh -G` identity-agent resolution per host. */
const sshExtraOptionsCache = new Map();

/**
 * Build `-o IdentityAgent=…` only when `ssh -G` names a concrete socket path
 * (Secretive, 1Password, custom agent). `SSH_AUTH_SOCK` / `none` → rely on env
 * or file-based keys — never force Secretive when the user's config does not.
 */
function identityAgentArgsFromConfig(identityagent) {
  const agent = expandSshConfigPath(identityagent);
  if (agent && agent !== "none" && agent !== "SSH_AUTH_SOCK") {
    return ["-o", `IdentityAgent=${agent}`];
  }
  return [];
}

/**
 * Match the interactive `ssh` stack: read effective config via `ssh -G` and
 * forward `IdentityAgent` only when config names a concrete agent socket.
 */
async function resolveExtraSshOptions(source) {
  const cacheKey = `${source.host}\0${source.ssh_port ?? ""}\0${source.identity_file ?? ""}`;
  if (sshExtraOptionsCache.has(cacheKey)) return sshExtraOptionsCache.get(cacheKey);

  const probeArgs = [
    "-G",
    ...sshConfigFileArgs(),
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=10",
  ];
  if (source.ssh_port) probeArgs.push("-p", String(source.ssh_port));
  if (source.identity_file) {
    probeArgs.push("-i", source.identity_file, "-o", "IdentitiesOnly=yes");
  }
  probeArgs.push(source.host);

  let extra = [];
  try {
    const { code, stdout } = await runCommand(resolveSshBinary("ssh"), probeArgs, {
      timeoutMs: 10000,
      env: buildSshChildEnv(),
    });
    if (code === 0) {
      extra = identityAgentArgsFromConfig(parseSshGOutput(stdout).identityagent);
    }
  } catch {
    /* no extra options — OpenSSH will use file keys or SSH_AUTH_SOCK from env */
  }

  sshExtraOptionsCache.set(cacheKey, extra);
  return extra;
}

/**
 * Resolve OpenSSH client binaries (`ssh`, `scp`). Prefer PATH so we use the same
 * build as the user's shell (Git for Windows vs System32). On Windows, fall back
 * to the built-in OpenSSH install when PATH has no match.
 */
function resolveSshBinary(tool) {
  const exe = process.platform === "win32" ? `${tool}.exe` : tool;
  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const full = path.join(dir, exe);
    try {
      if (fs.existsSync(full)) return full;
    } catch {
      /* try next PATH entry */
    }
  }
  const winDir = process.env.WINDIR || process.env.SystemRoot;
  if (process.platform === "win32" && winDir) {
    const system32 = path.join(winDir, "System32", "OpenSSH", exe);
    if (fs.existsSync(system32)) return system32;
  }
  return exe;
}

/**
 * SSH options shared by the connection test and the scp transport. BatchMode
 * fails fast instead of hanging on a password prompt; ConnectTimeout bounds a
 * dead host. Host-key policy is left at the SSH default on purpose (see file
 * header). Returned as a flat arg array — never a shell string.
 */
async function sshOptionArgs(source) {
  const args = [...sshConfigFileArgs(), "-o", "BatchMode=yes", "-o", "ConnectTimeout=10"];
  if (source.ssh_port) args.push("-p", String(source.ssh_port));
  if (source.identity_file) args.push("-i", source.identity_file, "-o", "IdentitiesOnly=yes");
  args.push(...(await resolveExtraSshOptions(source)));
  return args;
}

/** `scp` shares most SSH options but uses `-P` (capital) for the port. */
async function scpOptionArgs(source) {
  const args = [...sshConfigFileArgs(), "-o", "BatchMode=yes", "-o", "ConnectTimeout=10"];
  if (source.ssh_port) args.push("-P", String(source.ssh_port));
  if (source.identity_file) args.push("-i", source.identity_file, "-o", "IdentitiesOnly=yes");
  args.push(...(await resolveExtraSshOptions(source)));
  return args;
}

/**
 * Resolve the local rsync binary for the incremental transport. Honors
 * DASHBOARD_REMOTE_RSYNC_BIN: an explicit path pins a build (e.g. Homebrew
 * rsync when the OS ships an unsuitable one), while "none"/"0"/"false" forces
 * the scp transport (tests use this for determinism). Without the override the
 * PATH is scanned; Windows has no fallback because rsync is not part of
 * Windows OpenSSH. Returns null when unavailable.
 */
let rsyncBinaryCache;
function resolveRsyncBinary() {
  const override = process.env.DASHBOARD_REMOTE_RSYNC_BIN;
  if (override) {
    const trimmed = override.trim();
    return /^(none|0|false)$/i.test(trimmed) ? null : trimmed;
  }
  if (rsyncBinaryCache !== undefined) return rsyncBinaryCache;
  const exe = process.platform === "win32" ? "rsync.exe" : "rsync";
  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  rsyncBinaryCache = null;
  for (const dir of pathDirs) {
    try {
      const full = path.join(dir, exe);
      if (fs.existsSync(full)) {
        rsyncBinaryCache = full;
        break;
      }
    } catch {
      /* try next PATH entry */
    }
  }
  return rsyncBinaryCache;
}

/** Shell-quote one token of the `-e` remote-shell command rsync re-parses. */
function shellQuoteArg(arg) {
  return /^[A-Za-z0-9@%+=:,./_-]*$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

function assertProvider(provider) {
  if (!REMOTE_PROVIDERS.includes(provider)) {
    throw new Error(`Unsupported remote provider: ${provider}`);
  }
}

function providerName(provider) {
  if (provider === "codex") return "Codex";
  if (provider === "agy") return "Antigravity";
  return "Claude Code";
}

function providerHomeField(provider) {
  if (provider === "codex") return "remote_codex_home";
  if (provider === "agy") return "remote_agy_home";
  return "remote_home";
}

function providerDefaultHome(provider) {
  if (provider === "codex") return "~/.codex";
  if (provider === "agy") return "~/.gemini/antigravity-cli";
  return "~/.claude";
}

/**
 * History subdirectory under the provider home. Antigravity keeps both files it
 * shares (conversation_summaries.db, history.jsonl) at the home root, so `agy`
 * has no segment — remoteHistoryPath returns the home itself for it.
 */
function providerHistorySegment(provider) {
  if (provider === "codex") return "sessions";
  if (provider === "agy") return null;
  return "projects";
}

/** Effective provider home from a source row (`~/.claude` / `~/.codex`). */
function normalizedRemoteHome(source, provider = "claude") {
  assertProvider(provider);
  const home = source[providerHomeField(provider)];
  return home && home.trim() ? home.trim() : providerDefaultHome(provider);
}

/** `<agent_home>/<history-dir>` inside a WSL distro (no `wsl:` prefix). */
function wslHistoryPathFromHome(wslHome, provider = "claude") {
  assertProvider(provider);
  const segment = providerHistorySegment(provider);
  const base = wslHome.replace(/\/+$/, "");
  return segment ? `${base}/${segment}` : base;
}

/** Backwards-compatible Claude helper retained for existing integrations/tests. */
function wslProjectsPathFromHome(wslHome) {
  return wslHistoryPathFromHome(wslHome, "claude");
}

/** True when `remote_home` targets Claude Code inside WSL on a Windows SSH host. */
function isWslRemoteHome(home) {
  return typeof home === "string" && home.startsWith("wsl:");
}

/** True when the user may rely on automatic WSL fallback (blank or default home). */
function allowsWslAutoFallback(source, provider = "claude") {
  const home = normalizedRemoteHome(source, provider);
  return home === providerDefaultHome(provider) && !isWslRemoteHome(home);
}

/** Remote provider transcript directory to mirror (default ~/.claude/projects). */
function remoteHistoryPath(source, provider = "claude") {
  const home = normalizedRemoteHome(source, provider);
  if (isWslRemoteHome(home)) {
    return `wsl:${wslHistoryPathFromHome(home.slice(4), provider)}`;
  }
  const segment = providerHistorySegment(provider);
  const history = segment ? `${home.replace(/\/+$/, "")}/${segment}` : home.replace(/\/+$/, "");
  // scp host:path uses forward slashes even for Windows remotes.
  return history.replace(/\\/g, "/");
}

/** Remote Claude projects directory to mirror (default ~/.claude/projects). */
function remoteProjectsPath(source) {
  return remoteHistoryPath(source, "claude");
}

/** Remote Codex rollout directory to mirror (default ~/.codex/sessions). */
function remoteCodexSessionsPath(source) {
  return remoteHistoryPath(source, "codex");
}

/** `host:path/.` spec for recursive scp (validated path — no shell interpolation). */
function scpRemoteSpec(source, provider = "claude") {
  return `${source.host}:${remoteHistoryPath(source, provider)}/.`;
}

/**
 * Remote shell probes for testConnection. Order: POSIX `sh` (Linux/macOS +
 * Git-Bash-on-Windows), PowerShell (Windows OpenSSH + ~ home), WSL when the
 * default home is used, then cmd.exe for explicit `C:/` or UNC homes. Paths are
 * validation-sanitized before embedding.
 */
function connectionProbeCommands(source, provider = "claude") {
  const home = normalizedRemoteHome(source, provider);
  const probes = [];

  // Antigravity's mirror root is a FILE (conversation_summaries.db) at the home
  // root, not a history subdirectory, and the CLI only ships POSIX installs —
  // probe it directly and skip the PowerShell/WSL variants entirely.
  if (provider === "agy") {
    const summaryDb = `${home.replace(/\/+$/, "")}/conversation_summaries.db`;
    let probe = `sh -c 'test -f ${summaryDb}`;
    const altHome = source.remote_agy_home_alt
      ? String(source.remote_agy_home_alt).trim().replace(/\/+$/, "")
      : null;
    if (altHome) probe += ` && test -f ${altHome}/conversation_summaries.db`;
    probes.push(`${probe} && echo CCAM_OK || echo CCAM_NO_DIR'`);
    return probes;
  }

  if (isWslRemoteHome(home)) {
    const history = wslHistoryPathFromHome(home.slice(4), provider);
    probes.push(`wsl.exe -e sh -c 'test -d ${history} && echo CCAM_OK || echo CCAM_NO_DIR'`);
    return probes;
  }

  const remoteHistory = remoteHistoryPath(source, provider);

  if (/^\/\//.test(home)) {
    const winPath = remoteHistory.replace(/\//g, "\\");
    probes.push(`cmd /c "if exist ${winPath} (echo CCAM_OK) else (echo CCAM_NO_DIR)"`);
    probes.push(
      `powershell.exe -NoProfile -Command "if (Test-Path -LiteralPath '${remoteHistory}') { 'CCAM_OK' } else { 'CCAM_NO_DIR' }"`
    );
    return probes;
  }

  if (/^[A-Za-z]:\//.test(home)) {
    const winPath = remoteHistory.replace(/\//g, "\\");
    probes.push(`cmd /c "if exist ${winPath} (echo CCAM_OK) else (echo CCAM_NO_DIR)"`);
    return probes;
  }

  const shProbe = `sh -c 'test -d ${remoteHistory} && echo CCAM_OK || echo CCAM_NO_DIR'`;
  probes.push(shProbe);

  if (home.startsWith("~")) {
    const tail = home.replace(/^~/, "").replace(/\/+$/, "").replace(/\//g, "\\");
    const history = providerHistorySegment(provider);
    const rel = tail
      ? `${tail}\\${history}`
      : `.${provider === "codex" ? "codex" : "claude"}\\${history}`;
    probes.push(
      `powershell.exe -NoProfile -Command "if (Test-Path -LiteralPath (Join-Path $env:USERPROFILE '${rel}')) { 'CCAM_OK' } else { 'CCAM_NO_DIR' }"`
    );
    // Agent CLIs on Windows often keep their state inside WSL while SSH lands
    // in Windows. Probe the provider's matching history directory there too.
    probes.push(`wsl.exe -e sh -c 'test -d ${remoteHistory} && echo CCAM_OK || echo CCAM_NO_DIR'`);
  }
  return probes;
}

/** `ssh` remote command that streams a provider history tar from WSL. */
function wslTarRemoteCmd(wslHome, provider = "claude") {
  const history = wslHistoryPathFromHome(wslHome, provider);
  if (provider === "claude") return `wsl.exe -e sh -c 'tar -cC ${history} .'`;
  // Codex's title index lives next to `sessions`, not inside it. The conditional
  // keeps it when available without failing a valid history-only installation.
  const home = wslHome.replace(/\/+$/, "");
  return `wsl.exe -e sh -c 'cd ${home} && (test -f session_index.jsonl && tar -c sessions session_index.jsonl || tar -c sessions)'`;
}

/** Whether a provider's history dir exists inside the given WSL home. */
async function wslPathExists(source, wslHome, timeoutMs, provider = "claude") {
  const history = wslHistoryPathFromHome(wslHome, provider);
  const { code, stdout } = await runSsh(
    source,
    `wsl.exe -e sh -c 'test -d ${history} && echo CCAM_OK || echo CCAM_NO_DIR'`,
    timeoutMs
  );
  return code === 0 && stripAnsi(stdout).includes("CCAM_OK");
}

function shouldTryWslFallback(source, err, provider = "claude") {
  if (!allowsWslAutoFallback(source, provider)) return false;
  const msg = String((err && err.message) || err || "").toLowerCase();
  return (
    msg.includes("no such file") ||
    msg.includes("not found") ||
    msg.includes("missing") ||
    msg.includes("does not exist")
  );
}

/**
 * Pipe one child-process stream into another without leaving either endpoint's
 * `error` event unhandled. In particular, local `tar` can close stdin while
 * SSH is still producing archive bytes; Node then emits EPIPE on the pipe
 * destination. Without this boundary that routine transfer failure becomes an
 * uncaught exception and takes down the entire dashboard during a dev reload.
 */
function pipeChildStreams(source, destination, onError) {
  let reported = false;
  const handleError = (error) => {
    try {
      source.unpipe(destination);
    } catch {
      /* the streams may already be detached */
    }
    if (reported) return;
    reported = true;
    onError(error);
  };
  source.on("error", handleError);
  destination.on("error", handleError);
  source.pipe(destination);
  return () => {
    source.removeListener("error", handleError);
    destination.removeListener("error", handleError);
  };
}

/** Sandboxed local staging dir for one source/provider mirror. */
function stagingDir(sourceId, provider = "claude", slot = null) {
  assertProvider(provider);
  const base = path.join(
    getDataDir(),
    "remote-sources",
    sourceId,
    provider === "codex" ? "codex" : provider === "agy" ? "agy" : "projects"
  );
  // A second home of the same provider mirrors beside the main tree, so each
  // one publishes and recovers on its own.
  return slot ? `${base}-${slot}` : base;
}

/** Local calendar day stamp (YYYY-MM-DD) for the daily full-mirror marker. */
function localDayStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Daily corrective full mirror, once per source per local day. Incremental
 * rsync trusts size+mtime, so the first sync after local midnight re-transfers
 * the whole tree with `--link-dest` suppressed. Attempt-based: the day is
 * marked when the full starts, success or not. DASHBOARD_REMOTE_DAILY_FULL=0
 * disables it (scp-only remotes are already full on every sync).
 */
function dailyFullDue(sourceId) {
  const enabled = (process.env.DASHBOARD_REMOTE_DAILY_FULL ?? "1").trim();
  if (/^(0|false|no|off)$/i.test(enabled)) return false;
  const marker = path.join(getDataDir(), "remote-sources", sourceId, ".last-full-day");
  const today = localDayStamp();
  let last = null;
  try {
    last = fs.readFileSync(marker, "utf8").trim();
  } catch {
    /* no full recorded yet */
  }
  if (last === today) return false;
  try {
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(marker, today);
  } catch {
    /* best-effort marker — the full attempt still proceeds */
  }
  return true;
}

/**
 * Run a command with an argument array and no shell. Resolves with
 * {code, stdout, stderr}; rejects on spawn error or timeout. Never interpolates
 * arguments into a shell line.
 */
function runCommand(cmd, args, { timeoutMs, env } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(cmd, args, { shell: false, env: env || process.env });
    } catch (err) {
      reject(err);
      return;
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer =
      timeoutMs && timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill("SIGKILL");
          }, timeoutMs)
        : null;
    // Cap captured output so a chatty remote can't balloon memory.
    child.stdout.on("data", (d) => {
      if (stdout.length < 65536) stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      if (stderr.length < 65536) stderr += d.toString();
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      if (err && err.code === "ENOENT") {
        const tool = path.basename(cmd);
        reject(
          new Error(
            `${tool} not found — install the OpenSSH client (macOS/Linux: openssh-client; Windows: Optional Features → OpenSSH Client)`
          )
        );
        return;
      }
      reject(err);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`${path.basename(cmd)} timed out after ${timeoutMs}ms`));
        return;
      }
      resolve({ code, stdout, stderr });
    });
  });
}

function formatTransferError(tool, { code, stderr }) {
  const detail = stripAnsi((stderr || "").trim() || `exit ${code}`).slice(0, 400);
  return new Error(`${tool} failed (exit ${code}): ${detail}`);
}

async function runSsh(source, remoteCmd, timeoutMs) {
  const args = [...(await sshOptionArgs(source)), source.host, remoteCmd];
  return runCommand(resolveSshBinary("ssh"), args, {
    timeoutMs,
    env: buildSshChildEnv(),
  });
}

// Remote rsync availability, cached per host key with a TTL so an rsync
// installed later is picked up without a dashboard restart. Probed over plain
// SSH; Windows default shells reject `command -v` and fall through to scp.
const remoteRsyncCache = new Map();
const RSYNC_PROBE_TTL_MS = 600_000;

async function remoteRsyncAvailable(source) {
  const key = `${source.host}\0${source.ssh_port ?? ""}\0${source.identity_file ?? ""}`;
  const hit = remoteRsyncCache.get(key);
  if (hit && Date.now() - hit.at < RSYNC_PROBE_TTL_MS) return hit.available;
  let available = false;
  try {
    const probe = await runSsh(source, "command -v rsync", TEST_TIMEOUT_MS);
    const found = probe.stdout.trim();
    available = probe.code === 0 && !!found && !/\s/.test(found);
  } catch {
    /* unreachable remote or non-POSIX shell — scp transport */
  }
  remoteRsyncCache.set(key, { available, at: Date.now() });
  return available;
}

async function runScpCopy(source, remoteSpec, dest, timeoutMs, { legacy = false, recursive } = {}) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const args = recursive ? ["-r", "-p"] : ["-p"];
  if (legacy) args.push("-O");
  args.push(...(await scpOptionArgs(source)), remoteSpec, dest);
  return runCommand(resolveSshBinary("scp"), args, {
    timeoutMs,
    env: buildSshChildEnv(),
  });
}

function isLegacyScpProtocolError(stderr) {
  const s = stripAnsi(stderr || "").toLowerCase();
  return (
    s.includes("sftp") ||
    s.includes("subsystem") ||
    s.includes("protocol error") ||
    s.includes("remote side closed")
  );
}

async function copyViaScp(source, remoteSpec, dest, timeoutMs, options = {}) {
  let scpResult = await runScpCopy(source, remoteSpec, dest, timeoutMs, options);
  if (scpResult.code !== 0 && isLegacyScpProtocolError(scpResult.stderr)) {
    scpResult = await runScpCopy(source, remoteSpec, dest, timeoutMs, {
      ...options,
      legacy: true,
    });
  }
  return scpResult;
}

/** True when the remote rsync is missing or too old for our options — scp applies. */
function isRsyncUnavailableResult(result) {
  const detail = stripAnsi(result?.stderr || "").toLowerCase();
  return (
    detail.includes("command not found") ||
    detail.includes("unknown option") ||
    detail.includes("invalid option") ||
    detail.includes("protocol version")
  );
}

function rsyncUnavailableError(detail) {
  const err = new Error(`rsync unusable on remote: ${detail || "unspecified failure"}`);
  err.code = "RSYNC_UNAVAILABLE";
  return err;
}

/**
 * Pull `remoteSpec` (`host:path/.`) into `destDir` with rsync. `linkDest` —
 * the currently published tree, when one exists — makes the new generation
 * hardlink unchanged files instead of re-transferring them, so a steady-state
 * sync moves only the bytes that changed remotely. Publication stays atomic:
 * the staging dir is disposable until the rename, exactly like the scp path.
 */
async function runRsyncCopy(source, remoteSpec, destDir, linkDest, timeoutMs) {
  const bin = resolveRsyncBinary();
  if (!bin) throw new Error("rsync not available locally");
  const args = ["-a"];
  if (linkDest) args.push(`--link-dest=${linkDest}`);
  const sshCommand = [resolveSshBinary("ssh"), ...(await sshOptionArgs(source))]
    .map(shellQuoteArg)
    .join(" ");
  args.push("-e", sshCommand, remoteSpec, destDir);
  return runCommand(bin, args, { timeoutMs, env: buildSshChildEnv() });
}

function isMissingRemotePathResult(result) {
  const detail = stripAnsi((result?.stderr || "").trim()).toLowerCase();
  return detail.includes("no such file") || detail.includes("not found");
}

function missingHistoryError(source, provider) {
  const historyPath = remoteHistoryPath(source, provider);
  const homeField = providerHomeField(provider);
  return new Error(
    `Remote ${providerName(provider)} history directory missing (${historyPath}). Install ${providerName(provider)} on the remote or set ${homeField}.`
  );
}

/**
 * Mirror one provider's history into `dest` via scp. Codex receives its
 * `sessions` tree plus the optional sibling `session_index.jsonl`, which holds
 * native `/rename` titles and contains no credentials.
 */
async function mirrorViaScp(source, dest, timeoutMs, provider = "claude") {
  assertProvider(provider);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });

  if (provider === "agy") {
    // Antigravity shares exactly two small files at its home root; the 7.7 GB
    // conversations/ protobuf tree is deliberately never mirrored. The summary
    // db is required; history.jsonl only enriches titles/prompts and may be
    // absent on a fresh remote install.
    const home = normalizedRemoteHome(source, "agy").replace(/\/+$/, "");
    const summaryDb = await copyViaScp(
      source,
      `${source.host}:${home}/conversation_summaries.db`,
      path.join(dest, "conversation_summaries.db"),
      timeoutMs,
      { recursive: false }
    );
    if (summaryDb.code !== 0) {
      if (isMissingRemotePathResult(summaryDb)) throw missingHistoryError(source, "agy");
      throw formatTransferError("scp", summaryDb);
    }
    const history = await copyViaScp(
      source,
      `${source.host}:${home}/history.jsonl`,
      path.join(dest, "history.jsonl"),
      timeoutMs,
      { recursive: false }
    );
    const titleIndexWarning =
      history.code === 0
        ? null
        : stripAnsi((history.stderr || "").trim()).slice(0, 400) ||
          "Antigravity history.jsonl was unavailable";

    // Optional second Antigravity home on the same machine (another OS user).
    // Its summary db is required once the home is configured; history.jsonl
    // stays optional. Files land in an `alt/` subdir of the stage, and
    // ingestStagedAgy folds them into the same source id.
    const altHome = source.remote_agy_home_alt
      ? String(source.remote_agy_home_alt).trim().replace(/\/+$/, "")
      : null;
    if (altHome) {
      const altDest = path.join(dest, "alt");
      fs.mkdirSync(altDest, { recursive: true });
      const altDb = await copyViaScp(
        source,
        `${source.host}:${altHome}/conversation_summaries.db`,
        path.join(altDest, "conversation_summaries.db"),
        timeoutMs,
        { recursive: false }
      );
      if (altDb.code !== 0) {
        if (isMissingRemotePathResult(altDb)) {
          throw new Error(
            `Remote Antigravity secondary history directory missing (${altHome}). Clear remote_agy_home_alt or fix the path.`
          );
        }
        throw formatTransferError("scp", altDb);
      }
      await copyViaScp(
        source,
        `${source.host}:${altHome}/history.jsonl`,
        path.join(altDest, "history.jsonl"),
        timeoutMs,
        { recursive: false }
      );
    }
    return { titleIndexWarning };
  }

  if (provider === "codex") {
    const sessionsDest = path.join(dest, "sessions");
    fs.mkdirSync(sessionsDest, { recursive: true });
    const sessions = await copyViaScp(
      source,
      scpRemoteSpec(source, "codex"),
      sessionsDest,
      timeoutMs,
      { recursive: true }
    );
    if (sessions.code !== 0) {
      if (isMissingRemotePathResult(sessions)) throw missingHistoryError(source, "codex");
      throw formatTransferError("scp", sessions);
    }

    // A remote may not have renamed any session yet, so a missing index is not
    // an import failure. Any other error stays non-blocking because rollouts are
    // authoritative, but the omitted title index is reported in the result.
    const home = normalizedRemoteHome(source, "codex").replace(/\/+$/, "");
    const titleIndex = await copyViaScp(
      source,
      `${source.host}:${home}/session_index.jsonl`,
      path.join(dest, "session_index.jsonl"),
      timeoutMs,
      { recursive: false }
    );
    return {
      titleIndexWarning:
        titleIndex.code === 0
          ? null
          : stripAnsi((titleIndex.stderr || "").trim()).slice(0, 400) ||
            "Codex title index was unavailable",
    };
  }

  const scpResult = await copyViaScp(source, scpRemoteSpec(source, "claude"), dest, timeoutMs, {
    recursive: true,
  });
  if (scpResult.code !== 0) {
    if (isMissingRemotePathResult(scpResult)) throw missingHistoryError(source, "claude");
    throw formatTransferError("scp", scpResult);
  }
  return { titleIndexWarning: null };
}

/**
 * Mirror one provider tree with rsync (`-a --link-dest`). Same contract as
 * mirrorViaScp, plus `published` — the live tree unchanged files hardlink
 * against. Codex's tiny title index keeps its single-file scp so the optional
 * file's absence semantics stay identical.
 */
async function mirrorViaRsync(
  source,
  dest,
  published,
  timeoutMs,
  provider = "claude",
  full = false
) {
  assertProvider(provider);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });

  if (provider === "codex") {
    const sessionsDest = path.join(dest, "sessions");
    fs.mkdirSync(sessionsDest, { recursive: true });
    const publishedSessions = path.join(published, "sessions");
    const sessionsLink = !full && fs.existsSync(publishedSessions) ? publishedSessions : null;
    const sessions = await runRsyncCopy(
      source,
      scpRemoteSpec(source, "codex"),
      sessionsDest,
      sessionsLink,
      timeoutMs
    );
    if (sessions.code !== 0) {
      // "command not found" must win over the broader missing-path match.
      if (isRsyncUnavailableResult(sessions)) {
        throw rsyncUnavailableError(stripAnsi((sessions.stderr || "").trim()).slice(0, 200));
      }
      if (isMissingRemotePathResult(sessions)) throw missingHistoryError(source, "codex");
      throw formatTransferError("rsync", sessions);
    }
    const home = normalizedRemoteHome(source, "codex").replace(/\/+$/, "");
    const titleIndex = await copyViaScp(
      source,
      `${source.host}:${home}/session_index.jsonl`,
      path.join(dest, "session_index.jsonl"),
      timeoutMs,
      { recursive: false }
    );
    return {
      titleIndexWarning:
        titleIndex.code === 0
          ? null
          : stripAnsi((titleIndex.stderr || "").trim()).slice(0, 400) ||
            "Codex title index was unavailable",
    };
  }

  const linkDest = !full && fs.existsSync(published) ? published : null;
  const result = await runRsyncCopy(
    source,
    scpRemoteSpec(source, "claude"),
    dest,
    linkDest,
    timeoutMs
  );
  if (result.code !== 0) {
    // "command not found" must win over the broader missing-path match.
    if (isRsyncUnavailableResult(result)) {
      throw rsyncUnavailableError(stripAnsi((result.stderr || "").trim()).slice(0, 200));
    }
    if (isMissingRemotePathResult(result)) throw missingHistoryError(source, "claude");
    throw formatTransferError("rsync", result);
  }
  return { titleIndexWarning: null };
}

/**
 * Pull a WSL-hosted provider tree over SSH by streaming `tar` from `wsl.exe`.
 * Used when a provider runs inside WSL but SSH lands in Windows.
 */
function mirrorViaWslTar(source, wslHome, dest, timeoutMs, provider = "claude") {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });

  return new Promise((resolve, reject) => {
    let sshChild;
    let tarChild;
    let timedOut = false;
    let settled = false;
    let stderr = "";
    let detachPipeHandlers = () => {};
    const remoteCmd = wslTarRemoteCmd(wslHome, provider);

    const timer =
      timeoutMs && timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            try {
              sshChild?.kill("SIGKILL");
            } catch {
              /* ignore */
            }
            try {
              tarChild?.kill("SIGKILL");
            } catch {
              /* ignore */
            }
          }, timeoutMs)
        : null;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      reject(err);
    };

    try {
      tarChild = spawn("tar", ["-xf", "-", "-C", dest], {
        shell: false,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch {
      fail(
        new Error(
          `tar not found — required to pull ${providerName(provider)} history from WSL over SSH (install tar or use a UNC remote home path)`
        )
      );
      return;
    }

    sshOptionArgs(source)
      .then((opts) => {
        const args = [...opts, source.host, remoteCmd];
        try {
          sshChild = spawn(resolveSshBinary("ssh"), args, {
            shell: false,
            env: buildSshChildEnv(),
            stdio: ["ignore", "pipe", "pipe"],
          });
        } catch (err) {
          try {
            tarChild.kill();
          } catch {
            /* ignore */
          }
          fail(err);
          return;
        }

        const onStderr = (d) => {
          if (stderr.length < 65536) stderr += d.toString();
        };
        sshChild.stderr.on("data", onStderr);
        tarChild.stderr.on("data", onStderr);
        detachPipeHandlers = pipeChildStreams(sshChild.stdout, tarChild.stdin, (error) => {
          const code = error?.code || error?.message || "stream error";
          if (stderr.length < 65536) stderr += `\narchive stream: ${code}`;
          // Stop both producers promptly. Most importantly, the stream error is
          // now contained inside this one source sync instead of surfacing as
          // an uncaught EPIPE that terminates the dashboard process.
          try {
            sshChild?.kill("SIGTERM");
          } catch {
            /* already stopped */
          }
          try {
            tarChild?.kill("SIGTERM");
          } catch {
            /* already stopped */
          }
          fail(new Error(`WSL archive transfer stream failed: ${code}`));
        });

        let sshCode;
        let tarCode;
        let pending = 2;
        const done = () => {
          if (--pending > 0) return;
          detachPipeHandlers();
          if (timer) clearTimeout(timer);
          if (settled) return;
          if (timedOut) {
            fail(new Error(`WSL transfer timed out after ${timeoutMs}ms`));
            return;
          }
          if (sshCode !== 0) {
            const detail = stripAnsi(stderr.trim()).toLowerCase();
            if (detail.includes("wsl") && detail.includes("not recognized")) {
              fail(
                new Error(
                  `WSL is not available on the remote Windows host — install WSL, SSH directly into the Linux distro, or set ${provider === "codex" ? "remote_codex_home" : "remote_home"} to a UNC path such as //wsl.localhost/Ubuntu/home/you/${provider === "codex" ? ".codex" : ".claude"}`
                )
              );
              return;
            }
            fail(formatTransferError("ssh", { code: sshCode, stderr }));
            return;
          }
          if (tarCode !== 0) {
            fail(
              new Error(
                `tar extract failed (exit ${tarCode}): ${stripAnsi(stderr).trim().slice(0, 400)}`
              )
            );
            return;
          }
          settled = true;
          resolve({ titleIndexWarning: null });
        };

        sshChild.on("close", (code) => {
          sshCode = code;
          done();
        });
        tarChild.on("close", (code) => {
          tarCode = code;
          done();
        });
        sshChild.on("error", fail);
        tarChild.on("error", fail);
      })
      .catch(fail);
  });
}

/**
 * Mirror one remote provider tree into `dest`. Uses scp for native paths; when
 * its remote home is `wsl:…` or the default home is missing on Windows but
 * present in WSL, streams a tar archive from `wsl.exe` instead.
 */
async function mirrorRemoteTree(source, dest, timeoutMs, provider = "claude", opts = {}) {
  // Keep the last complete tree readable while a new rsync/scp/tar generation
  // is in flight. A failed transfer is never eligible for ingestion. This does
  // not resume transfer bytes; incremental rsync recovers the waste instead.
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  recoverPublishedTree(dest);
  const incoming = fs.mkdtempSync(`${dest}.incoming-${process.pid}-`);
  try {
    const result = await transferRemoteTree(
      source,
      incoming,
      timeoutMs,
      provider,
      dest,
      opts.full === true
    );
    if (opts.beforePublish) opts.beforePublish();
    publishMirroredTree(incoming, dest);
    return result;
  } finally {
    removeMirrorTree(incoming);
  }
}

/** Recover a crash between the two portable directory renames used for publication. */
function recoverPublishedTree(dest) {
  // Reclaim crashed attempts only when their owning process is demonstrably gone.
  // Signal 0 probes existence; it does not signal/terminate the other process.
  const prefix = `${path.basename(dest)}.incoming-`;
  let cleaned = 0;
  for (const name of fs.readdirSync(path.dirname(dest))) {
    if (!name.startsWith(prefix)) continue;
    const match = /^(\d+)-[A-Za-z0-9]{6}$/.exec(name.slice(prefix.length));
    if (!match) continue;
    const owner = Number(match[1]);
    if (!Number.isSafeInteger(owner) || owner <= 0 || owner > 2147483647) continue;
    try {
      process.kill(owner, 0);
    } catch (err) {
      if (err.code !== "ESRCH") continue;
      removeMirrorTree(path.join(path.dirname(dest), name));
      if (++cleaned >= 32) break;
    }
  }
  const previous = `${dest}.previous`;
  if (!fs.existsSync(previous)) return;
  if (!fs.existsSync(dest)) fs.renameSync(previous, dest);
  else removeMirrorTree(previous);
}

/** Replace a complete generation, restoring its predecessor if publication fails. */
function publishMirroredTree(incoming, dest) {
  const previous = `${dest}.previous`;
  if (fs.existsSync(dest)) fs.renameSync(dest, previous);
  try {
    fs.renameSync(incoming, dest);
  } catch (err) {
    if (!fs.existsSync(dest) && fs.existsSync(previous)) fs.renameSync(previous, dest);
    throw err;
  }
  // Cleanup failure must not turn a successfully published generation into an import failure.
  try {
    removeMirrorTree(previous);
  } catch {
    /* Recover/clean the retained predecessor on the next attempt. */
  }
}

/** SCP/tar may preserve read-only modes; relax only a disposable local mirror on cleanup failure. */
function removeMirrorTree(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
    return;
  } catch (error) {
    if (!fs.existsSync(dir)) return;
    if (!["EACCES", "EPERM", "ENOTEMPTY"].includes(error.code)) throw error;
  }
  const makeWritable = (entry) => {
    const stat = fs.lstatSync(entry);
    if (stat.isSymbolicLink()) return;
    fs.chmodSync(entry, stat.mode | (stat.isDirectory() ? 0o700 : 0o600));
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(entry)) makeWritable(path.join(entry, name));
    }
  };
  makeWritable(dir);
  fs.rmSync(dir, { recursive: true, force: true });
}

/** Transfer into an unpublished, disposable directory using the existing OpenSSH paths. */
async function transferRemoteTree(source, dest, timeoutMs, provider, published, full = false) {
  // Antigravity is POSIX-only and mirrors two flat files; scp is its whole story.
  if (provider === "agy") {
    return mirrorViaScp(source, dest, timeoutMs, provider);
  }
  const home = normalizedRemoteHome(source, provider);
  if (isWslRemoteHome(home)) {
    return mirrorViaWslTar(source, home.slice(4), dest, timeoutMs, provider);
  }

  // Incremental fast path: both ends must have rsync (probed over SSH; Windows
  // default shells reject `command -v` and fall through to scp). A `full`
  // transfer suppresses link-dest so every byte is re-sent for correction.
  if (resolveRsyncBinary() && (await remoteRsyncAvailable(source))) {
    try {
      return await mirrorViaRsync(source, dest, published, timeoutMs, provider, full);
    } catch (err) {
      // Remote rsync vanished or is too old for our options — rebuild the
      // generation with the always-available scp transport instead.
      if (err?.code !== "RSYNC_UNAVAILABLE") throw err;
    }
  }

  try {
    return await mirrorViaScp(source, dest, timeoutMs, provider);
  } catch (err) {
    if (
      shouldTryWslFallback(source, err, provider) &&
      (await wslPathExists(source, providerDefaultHome(provider), TEST_TIMEOUT_MS, provider))
    ) {
      return mirrorViaWslTar(source, providerDefaultHome(provider), dest, timeoutMs, provider);
    }
    throw err;
  }
}

// ── Public operations ─────────────────────────────────────────────────────────

/**
 * User-facing copy after a successful provider-history probe.
 * Distinguishes explicit `wsl:` homes from auto-detected WSL fallback.
 */
function connectionSuccessMessage(source, remoteCmd, provider = "claude") {
  const home = normalizedRemoteHome(source, provider);
  const name = providerName(provider);
  if (isWslRemoteHome(home)) {
    return `Connected. ${name} history found in WSL (${home}).`;
  }
  if (remoteCmd.includes("wsl.exe")) {
    return `Connected. ${name} history found in WSL (auto-detected). Set ${provider === "codex" ? "remote Codex home" : "remote Claude home"} to wsl:${providerDefaultHome(provider)} to sync WSL instead of Windows.`;
  }
  return `Connected. Remote ${name} history found.`;
}

// First tail window read by lastTranscriptActivityMs; doubled while no timestamped line fits.
const TRANSCRIPT_TAIL_BYTES = 64 * 1024;

/**
 * Best-effort "last activity" for a mirrored transcript. Prefer the newest
 * event timestamp inside the JSONL over filesystem mtime so a touched-but-stale
 * seed file (or scp preserving an old tree) does not look still-running.
 */
function lastTranscriptActivityMs(filePath) {
  let mtimeMs = null;
  try {
    mtimeMs = fs.statSync(filePath).mtimeMs;
  } catch {
    return null;
  }

  // Only the newest timestamp matters, and this runs for every staged file on
  // every sync tick — normally read just the tail (TRANSCRIPT_TAIL_BYTES), not
  // the whole (possibly hundreds of MiB) transcript. One record (a large tool
  // result) can exceed the window; then the window doubles until a timestamped
  // line is parsed or the read reaches byte 0. Mirror mtime stays the fallback
  // when no timestamp can be parsed or the read fails (e.g. one record beyond
  // V8's maximum string length).
  let contentMs = null;
  let fd = null;
  try {
    fd = fs.openSync(filePath, "r");
    const size = fs.fstatSync(fd).size;
    for (let window = TRANSCRIPT_TAIL_BYTES; contentMs == null; window *= 2) {
      const start = Math.max(0, size - window);
      const buf = Buffer.alloc(size - start);
      let got = 0;
      while (got < buf.length) {
        const n = fs.readSync(fd, buf, got, buf.length - got, start + got);
        if (n <= 0) break;
        got += n;
      }
      const lines = buf.toString("utf8", 0, got).split(/\n/);
      // A tail that starts mid-file begins inside a line: drop that fragment.
      if (start > 0) lines.shift();
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].trim()) continue;
        try {
          const row = JSON.parse(lines[i]);
          const raw = row.timestamp || row.ts;
          if (!raw) continue;
          const ms = new Date(raw).getTime();
          if (!Number.isNaN(ms)) {
            contentMs = ms;
            break;
          }
        } catch {
          /* skip malformed tail line */
        }
      }
      if (start === 0) break;
    }
  } catch {
    /* unreadable — fall back to mtime */
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }

  if (contentMs != null) return contentMs;
  return mtimeMs;
}

/**
 * Probe one provider's remote history after SSH authentication succeeds.
 */
async function testProviderConnection(source, provider) {
  const remoteHistory = remoteHistoryPath(source, provider);
  const probes = connectionProbeCommands(source, provider);
  let lastMessage = "";
  let unavailableMessage = "";

  for (const remoteCmd of probes) {
    const { code, stdout, stderr } = await runSsh(source, remoteCmd, TEST_TIMEOUT_MS);
    const out = stripAnsi(stdout);
    if (out.includes("CCAM_OK")) {
      return {
        status: "ok",
        message: connectionSuccessMessage(source, remoteCmd, provider),
        path: remoteHistory,
      };
    }
    if (out.includes("CCAM_NO_DIR")) {
      // A default home can be checked through several remote shells: POSIX,
      // PowerShell, and WSL. A missing path in the first shell is not decisive
      // (for example, Windows SSH often reaches a WSL-hosted CLI), so let each
      // compatible probe run before declaring this provider unavailable.
      unavailableMessage = `${remoteHistory} does not exist on the remote.`;
      continue;
    }
    lastMessage = stripAnsi(stderr.trim() || `ssh exited with code ${code}`).slice(0, 500);
  }

  return {
    status: unavailableMessage ? "unavailable" : "error",
    message:
      unavailableMessage ||
      lastMessage ||
      `Remote ${providerName(provider)} history could not be verified.`,
    path: remoteHistory,
  };
}

/**
 * Probe a source: authenticate once, then check both provider homes. A machine
 * can legitimately use only one CLI, so one available provider is a successful
 * source test while the structured provider results make the other absence clear.
 */
async function testConnection(source) {
  const remoteProjects = remoteProjectsPath(source);
  const remoteCodexSessions = remoteCodexSessionsPath(source);

  try {
    const auth = await runSsh(source, "echo CCAM_AUTH", TEST_TIMEOUT_MS);
    const authOut = stripAnsi(auth.stdout);
    if (auth.code !== 0 || !authOut.includes("CCAM_AUTH")) {
      const msg = stripAnsi(auth.stderr.trim() || `ssh exited with code ${auth.code}`).slice(
        0,
        500
      );
      return {
        ok: false,
        message: msg || "SSH authentication failed.",
        remoteProjects,
        remoteCodexSessions,
        providers: Object.fromEntries(
          REMOTE_PROVIDERS.map((provider) => [
            provider,
            {
              status: "error",
              message: msg || "SSH authentication failed.",
              path: remoteHistoryPath(source, provider),
            },
          ])
        ),
      };
    }

    const providers = {};
    for (const provider of REMOTE_PROVIDERS) {
      providers[provider] = await testProviderConnection(source, provider);
    }
    const available = REMOTE_PROVIDERS.filter((provider) => providers[provider].status === "ok");
    return {
      ok: available.length > 0,
      message:
        available.length > 0
          ? `Connected. ${available.map(providerName).join(", ")} history available.`
          : "SSH connected, but no Claude Code, Codex, or Antigravity history could be found.",
      remoteProjects,
      remoteCodexSessions,
      providers,
    };
  } catch (err) {
    const message = stripAnsi(err.message).slice(0, 500);
    return {
      ok: false,
      message,
      remoteProjects,
      remoteCodexSessions,
      providers: Object.fromEntries(
        REMOTE_PROVIDERS.map((provider) => [
          provider,
          { status: "error", message, path: remoteHistoryPath(source, provider) },
        ])
      ),
    };
  }
}

/**
 * Session ids present in a mirrored provider staging tree. Claude Code session
 * files live at `<projects>/<encoded-cwd>/<sessionId>.jsonl`; Codex rollouts
 * encode the native thread UUID and use the same resolver as its importer.
 */
function stagedSessionIds(dir, provider = "claude") {
  assertProvider(provider);
  const ids = new Set();
  if (provider === "agy") {
    // Session ids come from the mirrored summary db itself (ingestStagedAgy
    // consumes them via syncAgySessions); there are no transcript files to scan.
    return [...ids];
  }
  if (provider === "codex") {
    for (const file of findCodexTranscripts(dir)) {
      const id = getCodexTranscriptSessionId(file);
      if (id) ids.add(id);
    }
    return [...ids];
  }
  for (const f of collectJsonlFiles(dir)) {
    const base = path.basename(f, ".jsonl");
    if (base.startsWith("agent-")) continue;
    if (path.basename(path.dirname(f)) === "subagents") continue;
    ids.add(base);
  }
  return [...ids];
}

/**
 * Reconcile the live status of a source's sessions from its mirrored transcripts.
 *
 * Remote sessions get NO live hooks and are excluded from every local liveness /
 * staleness heuristic (the process probe, the watchdog transcript scan, the
 * startup + periodic stale sweeps — all gated on `source = 'local'`). The scp
 * mirror is therefore the single source of truth for whether a remote session is
 * still running: a transcript file touched within REMOTE_ACTIVE_WINDOW_MS means
 * the remote CLI is still writing to it (⇒ active); once it stops advancing the
 * session has ended (⇒ completed). The shared importer only sets status when it
 * FIRST inserts a session, so this pass is what keeps an already-imported remote
 * session's status correct on every subsequent sync (and self-heals any session
 * a pre-fix build wrongly completed).
 *
 * @param {object} dbModule require("../db")
 * @param {object} source remote_sources row (needs `id`)
 * @param {string} dest staging dir mirrored for this source
 * @param {Function} [broadcast] websocket broadcaster
 */
function reconcileRemoteSessionStatus(dbModule, source, dest, broadcast, provider = "claude") {
  const { stmts } = dbModule;
  const now = Date.now();

  // Newest transcript activity per top-level session id (content timestamp preferred
  // over mirror mtime — see lastTranscriptActivityMs).
  const mtimeById = new Map();
  const files = provider === "codex" ? findCodexTranscripts(dest) : collectJsonlFiles(dest);
  for (const f of files) {
    const base = provider === "codex" ? getCodexTranscriptSessionId(f) : path.basename(f, ".jsonl");
    if (!base) continue;
    if (provider === "claude" && base.startsWith("agent-")) continue;
    if (provider === "claude" && path.basename(path.dirname(f)) === "subagents") continue;
    const activityMs = lastTranscriptActivityMs(f);
    if (activityMs == null) continue;
    if (!mtimeById.has(base) || activityMs > mtimeById.get(base)) mtimeById.set(base, activityMs);
  }

  for (const [id, mtimeMs] of mtimeById) {
    const sess = stmts.getSession.get(id);
    // Only touch sessions this source actually owns — never reinterpret a local
    // (or other-source) row that happens to share an id.
    if (!sess || sess.source !== source.id || sess.provider !== provider) continue;
    const active = now - mtimeMs < REMOTE_ACTIVE_WINDOW_MS;

    if (active && sess.status !== "active") {
      // Heal a session the mirror shows is still running. Mirror the importer's
      // fresh-import shape: session active, main agent back to waiting (we can't
      // know from a mirror whether it's mid-turn; waiting matches import).
      stmts.reactivateSession.run(id);
      const main = dbModule.db
        .prepare("SELECT * FROM agents WHERE session_id = ? AND type = 'main' LIMIT 1")
        .get(id);
      if (main && main.status !== "working" && main.status !== "waiting") {
        stmts.updateAgent.run(null, "waiting", null, null, null, null, main.id);
      }
      if (broadcast) {
        broadcast("session_updated", stmts.getSession.get(id));
        const refreshed = main ? stmts.getAgent.get(main.id) : null;
        if (refreshed) broadcast("agent_updated", refreshed);
      }
    } else if (!active && sess.status === "active") {
      // Mirror stopped advancing ⇒ the remote session ended. Land it in the same
      // terminal state a real SessionEnd produces (agents completed, ended_at
      // stamped). Leave error/completed/abandoned rows untouched.
      const ts = new Date().toISOString();
      stmts.updateSession.run(null, "completed", ts, null, id);
      const agents = stmts.listAgentsBySession.all(id);
      for (const a of agents) {
        if (a.status !== "completed" && a.status !== "error") {
          stmts.updateAgent.run(null, "completed", null, null, ts, null, a.id);
        }
      }
      if (broadcast) {
        broadcast("session_updated", stmts.getSession.get(id));
        for (const a of agents) {
          const refreshed = stmts.getAgent.get(a.id);
          if (refreshed) broadcast("agent_updated", refreshed);
        }
      }
    }
  }
}

/**
 * Sync one source: mirror its remote history, import it, tag the imported
 * sessions with the source id, and record status. Returns import counters.
 * Guarded against concurrent runs of the same source.
 *
 * @param {object} dbModule require("../db")
 * @param {object} source remote_sources row
 * @param {{onProgress?:Function, broadcast?:Function}} [opts]
 */
function isUnavailableHistoryError(err) {
  return /history directory missing|does not exist on the remote/i.test(
    String(err?.message || err || "")
  );
}

/**
 * Versioned origin mark for the logical configured collector, not a physical
 * machine identity or resolved SSH configuration. The JSON tuple preserves
 * SSH user/host case and absent port (SSH config may select a non-default port),
 * and binds both provider homes and the configured identity path without reading
 * key material. Source ids remain authoritative while registered; only an exact
 * v2 mark permits orphan re-adoption. Legacy host-only marks fail closed.
 * Stored as `metadata.origin_host` on every row this source imports.
 */
function sourceOriginKey(source) {
  const collector = JSON.stringify([
    String(source.host || "").trim(),
    source.ssh_port ?? null,
    source.identity_file ?? null,
    source.remote_home ?? null,
    source.remote_codex_home ?? null,
    source.remote_agy_home ?? null,
    source.remote_agy_home_alt ?? null,
  ]);
  return `collector-v2:${createHash("sha256").update(collector).digest("hex")}`;
}

function rowOriginKey(row) {
  if (!row || !row.metadata) return null;
  try {
    const meta = JSON.parse(row.metadata);
    return meta && typeof meta.origin_host === "string" ? meta.origin_host : null;
  } catch {
    return null;
  }
}

/**
 * Does `row` belong to this source? Its `source` column says so, or — when the
 * column fell back to `local` (source deleted without purge, or a crash left the
 * stamp unwritten) — its recorded v2 origin names the same configured collector. A row pointing at
 * ANOTHER registered source, and a row with no origin mark, is never ours.
 */
function isOwnedBySource(row, source, originKey) {
  if (!row) return false;
  const current = row.source || "local";
  if (current === source.id) return true;
  return current === "local" && rowOriginKey(row) === originKey;
}

function summarizeProviderCounters(counters, ids, mirror) {
  return {
    imported: counters.imported || 0,
    skipped: counters.skipped || 0,
    backfilled: counters.backfilled || 0,
    errors: counters.errors || 0,
    sessions_seen: counters.sessionsSeen || 0,
    sessions_tagged: ids.length,
    // Unique main-session ids left out because another source owns them; subagent
    // files counted apart; the id list is capped (first 50).
    sessions_excluded: counters.excluded || 0,
    subagent_files_excluded: counters.excludedSubagentFiles || 0,
    excluded_ids: (counters.excludedIds || []).slice(0, 50),
    ...(mirror?.titleIndexWarning ? { title_index_warning: mirror.titleIndexWarning } : {}),
  };
}

/**
 * Import a staged Antigravity mirror. Unlike the transcript providers, agy has
 * no JSONL to reparse: `syncAgySessions` reads the mirrored summary db (and
 * optional history.jsonl), upserts sessions already tagged with this source id,
 * and derives live status from the summary rows themselves — so the transcript
 * tagging/reconciliation machinery does not apply.
 */
async function ingestStagedAgy(dbModule, source, dest) {
  const dbPath = path.join(dest, "conversation_summaries.db");
  if (!fs.existsSync(dbPath)) {
    throw missingHistoryError(source, "agy");
  }
  // One summary-store pass: read counts, upsert, and collect changed rows.
  const ingestStore = (storeDir) => {
    const storeDb = path.join(storeDir, "conversation_summaries.db");
    const storeHistory = fs.existsSync(path.join(storeDir, "history.jsonl"))
      ? path.join(storeDir, "history.jsonl")
      : null;
    const sessionsSeen = countAgySummaryRows(storeDb);
    const changed = syncAgySessions(dbModule, {
      dbPath: storeDb,
      historyPath: storeHistory,
      source: source.id,
    });
    return { sessionsSeen, changed };
  };
  const passes = [ingestStore(dest)];
  // Optional secondary Antigravity home (staged under alt/) shares the same
  // source id, so both machines' summaries land under this one source.
  if (fs.existsSync(path.join(dest, "alt", "conversation_summaries.db"))) {
    passes.push(ingestStore(path.join(dest, "alt")));
  }
  const changed = passes.flatMap((p) => p.changed);
  const sessionsSeen = passes.reduce((sum, p) => sum + p.sessionsSeen, 0);
  const created = changed.filter((row) => row.created);
  const counters = {
    imported: created.length,
    skipped: Math.max(0, sessionsSeen - changed.length),
    backfilled: 0,
    errors: 0,
    sessionsSeen,
    excluded: 0,
    excludedSubagentFiles: 0,
    excludedIds: [],
  };
  const ids = changed.map((row) => row.session.id);
  const preExisting = new Set(changed.filter((row) => !row.created).map((row) => row.session.id));
  return { provider: "agy", status: "ok", counters, ids, preExisting };
}

async function ingestStagedProvider(dbModule, source, provider, dest, opts = {}) {
  const { stmts } = dbModule;
  // A network transfer passes its registration snapshot. Direct staging imports
  // retain their existing helper contract and resolve the registered source when present.
  if (opts.expectedSource) assertSourceConfiguration(dbModule, opts.expectedSource);
  source = opts.expectedSource || stmts.getRemoteSource.get(source.id) || source;
  if (provider === "agy") {
    return ingestStagedAgy(dbModule, source, dest);
  }
  const originSource = { id: source.id, key: sourceOriginKey(source) };
  const preExisting = new Set();
  // Ids whose row belongs to a DIFFERENT source (a NULL/empty source is `local`).
  // The mirror is a copy of another machine's history, not the truth about a
  // session this dashboard owns: those transcripts are excluded from the import
  // entirely (events, tokens, snapshot) and never re-tagged to this source.
  const isExcludedSession = (id) => {
    if (
      opts.expectedSource &&
      !sourceConfigurationMatches(source, stmts.getRemoteSource.get(source.id))
    )
      return true;
    const row = stmts.getSession.get(id);
    return (
      !!row &&
      ((row.provider || "claude") !== provider || !isOwnedBySource(row, source, originSource.key))
    );
  };
  try {
    for (const id of stagedSessionIds(dest, provider)) {
      const row = stmts.getSession.get(id);
      if (!row) continue;
      if (!isExcludedSession(id)) preExisting.add(id);
    }
  } catch {
    /* staging dir may not exist yet */
  }

  const onProgress =
    typeof opts.onProgress === "function"
      ? (progress) => opts.onProgress({ ...progress, provider, source: "remote" })
      : undefined;
  const counters =
    provider === "codex"
      ? await importCodexFromDirectory(dest, {
          onProgress,
          retainLivePath: false,
          isExcludedSession,
          originSource,
        })
      : await importFromDirectory(dbModule, dest, { onProgress, isExcludedSession, originSource });

  const ids = [];
  // Cached legacy rows may never re-enter the parser. Normalize only absent
  // metadata, preserving object fields and leaving nonempty malformed or
  // nonobject bytes untouched. CASE guards every JSON operation explicitly.
  const tagOrigin = dbModule.db.prepare(
    `UPDATE sessions SET metadata = json_set(
      CASE WHEN metadata IS NULL OR trim(metadata) = '' THEN '{}'
        WHEN json_valid(metadata) THEN
          CASE WHEN json_type(metadata) = 'object' THEN metadata END
      END, '$.origin_host', ?)
    WHERE id = ? AND CASE
      WHEN metadata IS NULL OR trim(metadata) = '' THEN 1
      WHEN json_valid(metadata) THEN CASE WHEN json_type(metadata) = 'object'
        THEN COALESCE(json_extract(metadata, '$.origin_host'), '') != ?
        ELSE 0 END
      ELSE 0 END`
  );
  const tag = dbModule.db.transaction((sessionIds) => {
    for (const id of sessionIds) {
      const row = stmts.getSession.get(id);
      if (!row || isExcludedSession(id)) continue;
      stmts.setSessionSource.run(source.id, id);
      tagOrigin.run(originSource.key, id, originSource.key);
      ids.push(id);
    }
  });
  tag(stagedSessionIds(dest, provider));
  if (opts.expectedSource) assertSourceConfiguration(dbModule, source);

  try {
    reconcileRemoteSessionStatus(dbModule, source, dest, opts.broadcast, provider);
  } catch {
    /* Status reconciliation must never turn a valid transcript import into a failure. */
  }

  return {
    provider,
    status: "ok",
    counters: summarizeProviderCounters(counters, ids, opts.mirror),
    ids,
    preExisting,
  };
}

/** Mirror a provider's remote tree, then ingest the resulting isolated stage. */
async function importMirroredProvider(dbModule, source, provider, opts = {}) {
  assertSourceConfiguration(dbModule, source);
  // A second home of the same provider transfers into its own tree
  // (`opts.stage`). Only the transfer reads the overridden home: ownership,
  // configuration checks and the origin key stay with the registered source.
  const transferSource = opts.homeOverride
    ? { ...source, [providerHomeField(provider)]: opts.homeOverride }
    : source;
  const dest = opts.stage || stagingDir(source.id, provider);
  const mirror = await mirrorRemoteTree(transferSource, dest, SYNC_TIMEOUT_MS, provider, {
    beforePublish: () => assertSourceConfiguration(dbModule, source),
    full: opts.full === true,
  });
  return ingestStagedProvider(dbModule, source, provider, dest, {
    ...opts,
    mirror,
    expectedSource: source,
  });
}

/** A transfer belongs to its original registration settings, never to a later PATCH. */
function sourceConfigurationMatches(source, current) {
  if (!current) return false;
  return [
    "id",
    "host",
    "ssh_port",
    "identity_file",
    "remote_home",
    "remote_codex_home",
    "remote_codex_home_alt",
    "remote_agy_home",
    "remote_agy_home_alt",
    "remote_opencode_home",
    "remote_magpie_bin",
    "remote_magpie_gateways",
    "enabled",
  ].every((key) => (source[key] ?? null) === (current[key] ?? null));
}

function assertSourceConfiguration(dbModule, source) {
  if (!sourceConfigurationMatches(source, dbModule.stmts.getRemoteSource.get(source.id))) {
    const error = new Error(
      "Remote source configuration changed during sync; retry with its current settings."
    );
    error.code = "SOURCE_CHANGED";
    throw error;
  }
}

/** Recover abandoned in-process sync flags without altering the last import receipt. */
function recoverInterruptedSyncs(dbModule) {
  const rows = dbModule.db
    .prepare(
      "SELECT id FROM remote_sources WHERE status = 'syncing' OR claude_status = 'syncing' OR codex_status = 'syncing' OR agy_status = 'syncing' OR opencode_status = 'syncing'"
    )
    .all();
  const update = dbModule.db.prepare(`UPDATE remote_sources SET
    status = 'error',
    claude_status = CASE WHEN claude_status = 'syncing' THEN 'error' ELSE claude_status END,
    codex_status = CASE WHEN codex_status = 'syncing' THEN 'error' ELSE codex_status END,
    agy_status = CASE WHEN agy_status = 'syncing' THEN 'error' ELSE agy_status END,
    opencode_status = CASE WHEN opencode_status = 'syncing' THEN 'error' ELSE opencode_status END,
    last_error = COALESCE(last_error, 'Sync interrupted when the monitor stopped; previously imported history is preserved.'),
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`);
  let changes = 0;
  for (const row of rows) if (!inFlight.has(row.id)) changes += update.run(row.id).changes;
  return changes;
}

/**
 * Retry startup recovery independently from poller creation. Recovery is
 * conservative: it only runs after the caller proves exclusive ownership of
 * the shared data directory, and transient database failures never escape.
 */
function startInterruptedSyncRecovery(dbModule, options = {}) {
  const canRecover = options.canRecover || (() => true);
  const recover = options.recover || recoverInterruptedSyncs;
  const schedule = options.schedule || setTimeout;
  const clearSchedule = options.clearSchedule || clearTimeout;
  const warn = options.warn || ((message) => console.warn(message));
  const retryMs = Number.isFinite(options.retryMs) && options.retryMs > 0 ? options.retryMs : 5_000;
  let stopped = false;
  let timer = null;

  const retry = () => {
    if (stopped) return;
    timer = schedule(attempt, retryMs);
    if (timer?.unref) timer.unref();
  };
  const attempt = () => {
    if (stopped) return;
    timer = null;
    let exclusive = false;
    try {
      exclusive = canRecover();
    } catch {
      exclusive = false;
    }
    if (!exclusive) {
      retry();
      return;
    }
    try {
      recover(dbModule);
    } catch (error) {
      warn(`interrupted remote sync recovery failed: ${error?.message || error}`);
      retry();
    }
  };

  attempt();
  return () => {
    stopped = true;
    if (timer !== null) clearSchedule(timer);
    timer = null;
  };
}

function sumProviderResults(results) {
  const totals = {
    imported: 0,
    skipped: 0,
    backfilled: 0,
    errors: 0,
    sessions_seen: 0,
    sessions_tagged: 0,
    sessions_excluded: 0,
    subagent_files_excluded: 0,
    excluded_ids: [],
    providers: {},
  };
  for (const provider of [...REMOTE_PROVIDERS, ...COLLECTOR_PROVIDERS]) {
    const result = results[provider];
    if (!result) continue;
    if (result.status === "ok") {
      Object.assign(totals.providers, {
        [provider]: { status: result.state || "ok", ...result.counters },
      });
      for (const key of [
        "imported",
        "skipped",
        "backfilled",
        "errors",
        "sessions_seen",
        "sessions_tagged",
        "sessions_excluded",
        "subagent_files_excluded",
      ]) {
        totals[key] += result.counters[key] || 0;
      }
      for (const id of result.counters.excluded_ids || []) {
        if (totals.excluded_ids.length < 50 && !totals.excluded_ids.includes(id))
          totals.excluded_ids.push(id);
      }
    } else {
      Object.assign(totals.providers, {
        [provider]: { status: result.status, error: result.error },
      });
    }
  }
  return totals;
}

/** Counter keys summed when a source's two Codex homes fold into one result. */
const FOLDED_COUNTER_KEYS = [
  "imported",
  "skipped",
  "backfilled",
  "errors",
  "sessions_seen",
  "sessions_tagged",
  "sessions_excluded",
  "subagent_files_excluded",
];

/**
 * Fold a source's main and second Codex homes into one provider result. Each
 * leg is either a successful import or a `{ status, error }` failure. The
 * import counts as soon as one leg succeeded (`status: "ok"` keeps its
 * sessions in the sync's changed set); `state` is the leg that failed, if any,
 * and is what the provider's durable status shows.
 */
function foldCodexLegs(main, alt) {
  const legs = [main, alt].filter(Boolean);
  const imported = legs.filter((leg) => leg.status === "ok");
  const failed = legs.find((leg) => leg.status !== "ok");
  const state = failed ? failed.status : "ok";
  if (imported.length === 0) {
    return {
      provider: "codex",
      status: state,
      state,
      error: legs
        .map((leg) => leg.error)
        .filter(Boolean)
        .join(" | "),
      ids: [],
      preExisting: new Set(),
    };
  }
  const counters = {
    excluded_ids: imported.flatMap((leg) => leg.counters.excluded_ids || []).slice(0, 50),
  };
  for (const key of FOLDED_COUNTER_KEYS) {
    counters[key] = imported.reduce((sum, leg) => sum + (leg.counters[key] || 0), 0);
  }
  const warning = imported.find((leg) => leg.counters.title_index_warning);
  if (warning) counters.title_index_warning = warning.counters.title_index_warning;
  if (failed) counters.error = failed.error;
  return {
    provider: "codex",
    status: "ok",
    state,
    counters,
    ids: imported.flatMap((leg) => leg.ids),
    preExisting: new Set(imported.flatMap((leg) => [...leg.preExisting])),
  };
}

// ── Optional collectors ─────────────────────────────────────────────────────

/** Staging dir of a source's OpenCode snapshot (`opencode.db` + `.signature`). */
function opencodeStageDir(sourceId) {
  return path.join(getDataDir(), "remote-sources", sourceId, "opencode");
}

/** A configured collector that the remote machine cannot serve right now. */
function unavailableError(message) {
  const error = new Error(message);
  error.code = "UNAVAILABLE";
  return error;
}

/** One line of a failed remote program's stderr, for the sync error text. */
function remoteFailureDetail(stderr) {
  return stripAnsi((stderr || "").trim() || "no error output").slice(0, 400);
}

/**
 * Run one command on the source's machine, with a program on stdin, and keep
 * its stdout as bytes. Unlike runCommand this preserves binary output and
 * enforces its own size limit. Rejects on a spawn error or timeout.
 */
async function runSshCapture(source, remoteCmd, { input = null, timeoutMs, maxBytes } = {}) {
  const args = [...(await sshOptionArgs(source)), source.host, remoteCmd];
  return new Promise((resolve, reject) => {
    const child = spawn(resolveSshBinary("ssh"), args, {
      shell: false,
      env: buildSshChildEnv(),
      stdio: ["pipe", "pipe", "pipe"],
    });
    const chunks = [];
    let stderr = "";
    let size = 0;
    let aborted = null;
    const timer = setTimeout(() => {
      aborted = `ssh timed out after ${timeoutMs}ms`;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        aborted = `remote output exceeded ${maxBytes} bytes`;
        child.kill("SIGKILL");
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 65536) stderr += chunk.toString();
    });
    // A remote that exits before reading the program closes stdin; `close` reports it.
    child.stdin.on("error", () => {});
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (aborted) {
        reject(new Error(aborted));
        return;
      }
      resolve({ code, stdout: Buffer.concat(chunks), stderr });
    });
    child.stdin.end(input || "");
  });
}

/**
 * Refresh the staged snapshot of a source's OpenCode store. The remote program
 * compares the store's file signature with the last one received and prints
 * nothing when nothing changed, so a quiet store costs one short SSH command.
 */
async function mirrorOpencodeSnapshot(source, home, stage) {
  const signatureFile = path.join(stage, ".signature");
  let seen = "";
  try {
    seen = fs.readFileSync(signatureFile, "utf8").trim();
  } catch {
    /* first snapshot */
  }
  const result = await runSshCapture(
    source,
    `python3 - ${shellQuoteArg(home)} ${shellQuoteArg(seen)}`,
    {
      input: SNAPSHOT_SCRIPT,
      timeoutMs: OPENCODE_SNAPSHOT_TIMEOUT_MS,
      maxBytes: OPENCODE_MAX_BYTES,
    }
  );
  if (result.code === 3) throw unavailableError(`OpenCode store is missing (${home})`);
  if (result.code === 127) {
    throw unavailableError("python3 is not installed on the remote machine");
  }
  if (result.code !== 0) {
    throw new Error(
      `OpenCode snapshot failed (exit ${result.code}): ${remoteFailureDetail(result.stderr)}`
    );
  }
  // Nothing printed: the store still matches the staged snapshot.
  if (result.stdout.length === 0) return 0;
  const snapshot = parseSnapshotOutput(result.stdout);
  if (!snapshot) throw new Error("OpenCode snapshot output is not a SQLite database");
  fs.mkdirSync(stage, { recursive: true });
  const dbPath = path.join(stage, "opencode.db");
  fs.writeFileSync(`${dbPath}.tmp`, snapshot.bytes);
  fs.renameSync(`${dbPath}.tmp`, dbPath);
  fs.writeFileSync(signatureFile, snapshot.signature);
  return snapshot.bytes.length;
}

/** Import the staged OpenCode snapshot in the same result shape as a provider leg. */
function ingestStagedOpencode(dbModule, source, stage) {
  const result = syncOpencodeSessions(dbModule, {
    dbPath: path.join(stage, "opencode.db"),
    source: source.id,
    originKey: sourceOriginKey(source),
    activeWindowMs: REMOTE_ACTIVE_WINDOW_MS,
  });
  const ids = [...result.created, ...result.updated];
  return {
    provider: "opencode",
    status: "ok",
    // Counter keys match the other legs, which is what `sumProviderResults` sums.
    counters: {
      imported: result.created.length,
      skipped: result.skipped,
      backfilled: 0,
      errors: result.errors,
      sessions_seen: result.seen,
      // Every session in the snapshot is this source's unless another source
      // owns it, so all of those count: only the ones a sync wrote would read
      // as "0 sessions" as soon as the store stopped changing.
      sessions_tagged: result.seen - result.excluded.length,
      sessions_excluded: result.excluded.length,
      subagent_files_excluded: 0,
      excluded_ids: result.excluded.slice(0, 50),
    },
    ids,
    preExisting: new Set(result.updated),
  };
}

/**
 * Stamp magpie's per-model token usage onto this source's Antigravity
 * sessions. Antigravity's summary store has no token counts; magpie, the local
 * gateway those sessions ran through, keeps them per session id.
 */
async function fetchMagpieSessions(source, bin) {
  // `~/…` is the login user's home on that machine; only its shell knows it.
  const program = bin.startsWith("~/")
    ? `"$HOME"/${shellQuoteArg(bin.slice(2))}`
    : shellQuoteArg(bin);
  const result = await runSshCapture(source, `${program} ${MAGPIE_SESSIONS_ARGS.join(" ")}`, {
    timeoutMs: MAGPIE_TIMEOUT_MS,
    maxBytes: MAGPIE_MAX_BYTES,
  });
  if (result.code !== 0) {
    throw new Error(`magpie failed (exit ${result.code}): ${remoteFailureDetail(result.stderr)}`);
  }
  return result.stdout.toString("utf8");
}

async function applyMagpieUsage(dbModule, source, bin) {
  const json = await fetchMagpieSessions(source, bin);
  // The list belongs to the settings it was requested under.
  assertSourceConfiguration(dbModule, source);
  const originKey = sourceOriginKey(source);
  const usage = syncMagpieUsage(dbModule, {
    json,
    isOwned: (row) => isOwnedBySource(row, source, originKey),
  });
  return { status: "ok", sessions_updated: usage.sessions };
}

/**
 * Read a source's gateways with one read-only program over ssh. The program
 * answers for each gateway by itself, so one that is down does not hide the
 * others.
 */
async function readRemoteGateways(source, requests) {
  if (requests.some(({ port, period }) => !Number.isInteger(port) || !PERIODS.has(period))) {
    throw new Error("Invalid gateway request");
  }
  const specs = requests.map(({ port, period }) => `${port}:${period}`);
  const result = await runSshCapture(source, `python3 - ${specs.join(" ")}`, {
    input: REMOTE_GATEWAY_SCRIPT,
    timeoutMs: GATEWAY_TIMEOUT_MS,
    maxBytes: GATEWAY_MAX_BYTES,
  });
  if (result.code === 127) {
    throw unavailableError("python3 is not installed on the remote machine");
  }
  if (result.code !== 0) {
    throw new Error(
      `Gateway usage read failed (exit ${result.code}): ${remoteFailureDetail(result.stderr)}`
    );
  }
  return parseGatewayCapture(result.stdout.toString("utf8"));
}

/**
 * Sync both provider histories for one source. A source can have only Claude
 * Code or only Codex installed; successful discovery of either is therefore a
 * healthy sync, while each provider's durable status keeps lifecycle fallback
 * correct for data from the unavailable half.
 */
async function syncSource(dbModule, source, opts = {}) {
  const { stmts } = dbModule;
  const { onProgress, broadcast } = opts;
  if (inFlight.has(source.id)) return { skipped: true, reason: "already-syncing" };
  inFlight.add(source.id);

  const emitStatus = (status, error, providerStates = null, extra = {}) => {
    const current = stmts.getRemoteSource.get(source.id);
    if (!sourceConfigurationMatches(source, current)) return;
    // A retry is not a successful connection: keep the last failure visible
    // until a completed attempt supplies a new result.
    const reportedError = status === "syncing" ? current.last_error || null : error || null;
    try {
      if (providerStates) {
        stmts.setRemoteSourceProviderStatus.run(
          status,
          reportedError,
          providerStates.claude || null,
          providerStates.codex || null,
          providerStates.agy || null,
          source.id
        );
        // The OpenCode collector is optional; its state has its own column and
        // is only written while the collector is part of this sync.
        if (providerStates.opencode) {
          stmts.setRemoteSourceOpencodeStatus.run(providerStates.opencode, source.id);
        }
      } else {
        stmts.setRemoteSourceStatus.run(status, reportedError, source.id);
      }
    } catch {
      /* Remote state reporting must never block a future sync retry. */
    }
    if (broadcast) {
      broadcast("remote_source.status", {
        id: source.id,
        status,
        error: reportedError,
        ...(providerStates ? { providers: providerStates } : {}),
        ...extra,
      });
    }
  };

  const results = {};
  const providerStates = { claude: "syncing", codex: "syncing", agy: "syncing" };
  // Once per local day the first sync re-mirrors the full tree (corrective);
  // explicit callers (tests, manual overrides) pass opts.full themselves.
  const full = opts.full ?? dailyFullDue(source.id);
  try {
    emitStatus("syncing", null, providerStates);

    const importProvider = opts.importProvider || importMirroredProvider;
    for (const provider of REMOTE_PROVIDERS) {
      try {
        results[provider] = await importProvider(dbModule, source, provider, {
          onProgress,
          broadcast,
          full,
        });
        providerStates[provider] = "ok";
      } catch (err) {
        if (err?.code === "SOURCE_CHANGED") throw err;
        const error = (err?.message || String(err)).slice(0, 500);
        const status = isUnavailableHistoryError(err) ? "unavailable" : "error";
        results[provider] = { provider, status, error, ids: [], preExisting: new Set() };
        providerStates[provider] = status;
      }
      // Report the completed half immediately instead of leaving both providers
      // 'syncing' until the other provider's possibly slow transfer finishes.
      emitStatus("syncing", null, providerStates);
    }

    // Optional second Codex home on the same machine (another OS user's CLI
    // install). It mirrors into its own tree and folds into this source's
    // Codex result, so the main home's import stands when the second one fails.
    const codexAltHome = source.remote_codex_home_alt
      ? String(source.remote_codex_home_alt).trim()
      : null;
    if (codexAltHome) {
      try {
        results.codex = foldCodexLegs(
          results.codex,
          await importProvider(dbModule, source, "codex", {
            onProgress,
            broadcast,
            full,
            homeOverride: codexAltHome,
            stage: stagingDir(source.id, "codex", "alt"),
          })
        );
      } catch (err) {
        if (err?.code === "SOURCE_CHANGED") throw err;
        // A configured home that cannot be read is a setup error, not a
        // provider this machine merely lacks.
        const error = (err?.message || String(err)).slice(0, 500);
        results.codex = foldCodexLegs(results.codex, {
          provider: "codex",
          status: "error",
          error: `second Codex home (${codexAltHome}): ${error}`,
        });
      }
      providerStates.codex = results.codex.state;
      emitStatus("syncing", null, providerStates);
    }

    // Optional collectors. OpenCode reports like a provider leg, with its own
    // durable status; magpie only attaches usage to this source's Antigravity
    // sessions, so its outcome never changes any provider's status.
    const opencodeHome = source.remote_opencode_home
      ? String(source.remote_opencode_home).trim()
      : null;
    if (opencodeHome) {
      providerStates.opencode = "syncing";
      try {
        const stage = opencodeStageDir(source.id);
        await mirrorOpencodeSnapshot(source, opencodeHome, stage);
        // The snapshot belongs to the settings it was requested under.
        assertSourceConfiguration(dbModule, source);
        results.opencode = ingestStagedOpencode(dbModule, source, stage);
        providerStates.opencode = "ok";
      } catch (err) {
        if (err?.code === "SOURCE_CHANGED") throw err;
        const error = (err?.message || String(err)).slice(0, 500);
        const status = err?.code === "UNAVAILABLE" ? "unavailable" : "error";
        results.opencode = { provider: "opencode", status, error, ids: [], preExisting: new Set() };
        providerStates.opencode = status;
      }
      emitStatus("syncing", null, providerStates);
    }
    const magpieBin = source.remote_magpie_bin ? String(source.remote_magpie_bin).trim() : null;
    let magpieResult = null;
    if (magpieBin) {
      try {
        magpieResult = await applyMagpieUsage(dbModule, source, magpieBin);
      } catch (err) {
        if (err?.code === "SOURCE_CHANGED") throw err;
        magpieResult = { status: "error", error: (err?.message || String(err)).slice(0, 500) };
      }
    }

    // The machine's gateways meter every request their agents make. Their rows
    // stand in for token usage read from transcripts on the Analytics page.
    const gatewayPorts = gatewayUsageEnabled()
      ? parseGatewayPorts(source.remote_magpie_gateways)
      : [];
    let gatewaysResult = null;
    if (gatewayPorts?.length) {
      try {
        gatewaysResult = await syncGatewayUsage(dbModule, {
          source: source.id,
          gateways: gatewayPorts,
          read: (requests) => readRemoteGateways(source, requests),
          assertCurrent: () => assertSourceConfiguration(dbModule, source),
        });
      } catch (err) {
        if (err?.code === "SOURCE_CHANGED") throw err;
        gatewaysResult = { status: "error", error: (err?.message || String(err)).slice(0, 500) };
      }
    }

    const successful = [...REMOTE_PROVIDERS, ...COLLECTOR_PROVIDERS].filter(
      (provider) => results[provider]?.status === "ok"
    );
    const result = sumProviderResults(results);
    if (successful.length === 0) {
      const detail = REMOTE_PROVIDERS.map(
        (provider) => `${providerName(provider)}: ${results[provider]?.error || "unavailable"}`
      ).join(" | ");
      throw new Error(detail);
    }
    if (magpieResult) result.magpie = magpieResult;
    if (gatewaysResult) result.magpie_gateways = gatewaysResult;

    const now = new Date().toISOString();
    assertSourceConfiguration(dbModule, source);
    try {
      stmts.setRemoteSourceSyncResult.run(
        "ok",
        null,
        now,
        JSON.stringify(result),
        providerStates.claude,
        providerStates.codex,
        providerStates.agy,
        source.id
      );
    } catch {
      /* A valid import stays valid even if status persistence is temporarily unavailable. */
    }

    emitStatus("ok", null, providerStates, { last_sync_at: now });
    if (broadcast) {
      const changed = new Map();
      for (const provider of successful) {
        for (const id of results[provider].ids) {
          changed.set(id, results[provider].preExisting.has(id));
        }
      }
      for (const [id, existed] of changed) {
        const row = stmts.getSession.get(id);
        if (!row) continue;
        broadcast(existed ? "session_updated" : "session_created", row);
        try {
          const mainAgent = dbModule.db
            .prepare("SELECT * FROM agents WHERE session_id = ? AND type = 'main' LIMIT 1")
            .get(id);
          if (mainAgent) broadcast(existed ? "agent_updated" : "agent_created", mainAgent);
        } catch {
          /* Best-effort UI fast path; `remote_data.updated` still causes a refetch. */
        }
      }
      broadcast("import.progress", {
        importId: `remote-${source.id}`,
        phase: "complete",
        source: "remote",
        counters: result,
      });
      broadcast("remote_data.updated", {
        sourceId: source.id,
        source: source.id,
        label: source.label,
        counters: result,
        providers: providerStates,
        last_sync_at: now,
      });
    }
    return result;
  } catch (err) {
    const message = (err?.message || String(err)).slice(0, 500);
    for (const provider of [...REMOTE_PROVIDERS, "opencode"]) {
      if (providerStates[provider] === "syncing") providerStates[provider] = "error";
    }
    emitStatus("error", message, providerStates);
    throw err;
  } finally {
    inFlight.delete(source.id);
  }
}

/**
 * Sync every enabled source sequentially (one SSH connection at a time — avoids
 * a connection storm on the local box and on any shared bastion). Per-source
 * failures are isolated: one bad source never aborts the rest. Returns a
 * per-source summary array.
 */
async function syncAllEnabled(dbModule, opts = {}) {
  const sources = dbModule.stmts.listEnabledRemoteSources.all();
  const results = [];
  for (const source of sources) {
    try {
      const r = await syncSource(dbModule, source, opts);
      results.push({ id: source.id, ok: true, ...r });
    } catch (err) {
      results.push({ id: source.id, ok: false, error: err.message });
    }
  }
  return results;
}

module.exports = {
  recoverInterruptedSyncs,
  startInterruptedSyncRecovery,
  validateSourceInput,
  ValidationError,
  testConnection,
  syncSource,
  syncAllEnabled,
  importMirroredProvider,
  ingestStagedProvider,
  normalizedRemoteHome,
  remoteHistoryPath,
  remoteCodexSessionsPath,
  wslProjectsPathFromHome,
  wslHistoryPathFromHome,
  isWslRemoteHome,
  allowsWslAutoFallback,
  wslTarRemoteCmd,
  wslPathExists,
  mirrorViaWslTar,
  mirrorViaScp,
  mirrorViaRsync,
  dailyFullDue,
  mirrorRemoteTree,
  recoverPublishedTree,
  publishMirroredTree,
  sourceConfigurationMatches,
  stagingDir,
  opencodeStageDir,
  remoteProjectsPath,
  stagedSessionIds,
  reconcileRemoteSessionStatus,
  // exported for tests
  sshOptionArgs,
  scpOptionArgs,
  connectionProbeCommands,
  connectionSuccessMessage,
  testProviderConnection,
  lastTranscriptActivityMs,
  stripAnsi,
  resolveSshBinary,
  buildSshChildEnv,
  expandSshConfigPath,
  identityAgentArgsFromConfig,
  sshConfigFileArgs,
  scpRemoteSpec,
  providerDefaultHome,
  providerHistorySegment,
  parseSshGOutput,
  isLegacyScpProtocolError,
  pipeChildStreams,
  HOST_RE,
  REMOTE_PATH_RE,
  // Provider vocabulary — reused by routes/hooks.js's remote-push ingest route
  // (POST /api/hooks/ingest-batch) so a third ingestion path (roaming/NAT'd
  // machines that push over HTTPS instead of being SSH-pulled) validates its
  // `provider` field against the same "claude" | "codex" vocabulary as the
  // pull path instead of inventing new provider terms.
  REMOTE_PROVIDERS,
  assertProvider,
};
