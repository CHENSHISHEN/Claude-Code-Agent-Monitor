/**
 * @file Builds a minimal, read-only snapshot of OpenCode's local SQLite store on
 * a remote machine. A small Python program — sent over SSH on stdin, so nothing
 * is installed or left behind on that machine — copies just what the dashboard
 * needs into an in-memory database and prints its bytes: session titles and
 * directories, per-message token usage, the user's prompts and tool-call
 * summaries. Model replies, tool inputs and outputs, and the account and
 * credential tables stay where they are. The first line of output is the
 * store's file signature, so an unchanged store is skipped remotely on the
 * next sync.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const SQLITE_HEADER = "SQLite format 3\0";
const SIGNATURE_RE = /^[\d:|-]*$/;

// Runs as `python3 - <OpenCode data directory> <last signature>`. Exit codes: 0
// with no output when the store is unchanged, 3 when the directory holds no
// store, 1 with the reason on stderr for anything else.
const SNAPSHOT_SCRIPT = `import json, os, sqlite3, sys, tempfile

path = os.path.join(os.path.expanduser(sys.argv[1]), "opencode.db")
seen = sys.argv[2] if len(sys.argv) > 2 else ""
if not os.path.exists(path):
    sys.exit(3)


def stamp():
    # A running OpenCode appends to its WAL, so a change to either file means
    # the store has new data.
    parts = []
    for suffix in ("", "-wal"):
        try:
            info = os.stat(path + suffix)
            parts.append("%d:%d" % (info.st_mtime_ns, info.st_size))
        except OSError:
            parts.append("-")
    return "|".join(parts)


def decode(value):
    try:
        parsed = json.loads(value)
    except ValueError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def compact(value):
    return json.dumps(value, ensure_ascii=False)


signature = stamp()
if signature == seen:
    sys.exit(0)

src = sqlite3.connect("file:%s?mode=ro" % path, uri=True)
for table in ("session", "message", "part"):
    if not src.execute("PRAGMA table_info(%s)" % table).fetchone():
        sys.exit("OpenCode store has no %s table" % table)

out = sqlite3.connect(":memory:")
out.executescript(
    "CREATE TABLE session (id TEXT PRIMARY KEY, parent_id TEXT, directory TEXT, title TEXT,"
    " time_created INTEGER, time_updated INTEGER, time_archived INTEGER);"
    "CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER,"
    " time_updated INTEGER, data TEXT);"
    "CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT,"
    " time_created INTEGER, time_updated INTEGER, data TEXT);"
)

# One read transaction: all three tables come from the same moment.
src.execute("BEGIN")
out.executemany(
    "INSERT INTO session VALUES (?, ?, ?, ?, ?, ?, ?)",
    src.execute(
        "SELECT id, parent_id, directory, title, time_created, time_updated, time_archived"
        " FROM session"
    ),
)

messages = []
typed_by_user = set()
for id_, session_id, created, updated, data in src.execute(
    "SELECT id, session_id, time_created, time_updated, data FROM message"
):
    info = decode(data)
    role = info.get("role")
    if role == "user":
        typed_by_user.add(id_)
    # Assistant messages carry the per-model usage; prompt text lives in parts.
    keep = {"role": role, "time": info.get("time")}
    if role == "assistant":
        keep["modelID"] = info.get("modelID")
        keep["tokens"] = info.get("tokens")
    messages.append((id_, session_id, created, updated, compact(keep)))
out.executemany("INSERT INTO message VALUES (?, ?, ?, ?, ?)", messages)


def kept_parts():
    for id_, message_id, session_id, created, updated, data in src.execute(
        "SELECT id, message_id, session_id, time_created, time_updated, data FROM part"
    ):
        info = decode(data)
        if info.get("type") == "text":
            # Only what the user typed; assistant and synthetic text stays behind.
            if message_id not in typed_by_user or info.get("synthetic") or info.get("ignored"):
                continue
            keep = {"type": "text", "text": info.get("text")}
        elif info.get("type") == "tool":
            state = info.get("state") if isinstance(info.get("state"), dict) else {}
            keep = {
                "type": "tool",
                "callID": info.get("callID"),
                "tool": info.get("tool"),
                "state": {
                    "status": state.get("status"),
                    "title": state.get("title"),
                    "time": state.get("time"),
                    "error": str(state["error"])[:500] if state.get("error") else None,
                },
            }
        else:
            continue
        yield id_, message_id, session_id, created, updated, compact(keep)


def image():
    # Python 3.11+ hands out the in-memory database as bytes. Older versions
    # cannot, so there the bytes take a detour through a private temporary
    # file that is deleted as soon as it has been read.
    if hasattr(out, "serialize"):
        return out.serialize()
    fd, name = tempfile.mkstemp(prefix="opencode-snapshot-")
    os.close(fd)
    try:
        copy = sqlite3.connect(name)
        try:
            out.backup(copy)
        finally:
            copy.close()
        with open(name, "rb") as handle:
            return handle.read()
    finally:
        os.unlink(name)


out.executemany("INSERT INTO part VALUES (?, ?, ?, ?, ?, ?)", kept_parts())
src.rollback()
out.commit()
sys.stdout.buffer.write(signature.encode("ascii") + b"\\n" + image())
`;

/**
 * Split a snapshot's output into its signature line and database bytes.
 * Returns null when the output is not a snapshot (truncated, or a shell
 * message instead of the program's output).
 *
 * @param {Buffer} buffer raw stdout of the snapshot program
 * @returns {{signature:string, bytes:Buffer}|null}
 */
function parseSnapshotOutput(buffer) {
  const newline = buffer.indexOf(10);
  if (newline <= 0) return null;
  const signature = buffer.subarray(0, newline).toString("utf8").trim();
  const bytes = buffer.subarray(newline + 1);
  if (!SIGNATURE_RE.test(signature)) return null;
  if (bytes.subarray(0, 16).toString("latin1") !== SQLITE_HEADER) return null;
  return { signature, bytes };
}

module.exports = {
  SNAPSHOT_SCRIPT,
  parseSnapshotOutput,
};
