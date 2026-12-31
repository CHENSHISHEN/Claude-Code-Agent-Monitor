/**
 * @file Checkpointed local transcript indexing, rewrite reconciliation and artifact validation.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const files = require("node:fs/promises");
const { createHash, randomUUID } = require("node:crypto");
const { setImmediate: yieldLoop } = require("node:timers/promises");
const { createTranscriptReadStream } = require("../snapshot-store");
const { canReadDirectory, currentExclusions } = require("./privacy");
const {
  COMPRESSED,
  SUPPORTED,
  codexOrigin,
  codexTurn,
  discover,
  isUserBoundary,
  normalize,
  sessionOrigin,
} = require("./adapters");

const CHUNK = 64 * 1024;
const MAX_LINE = 16 * 1024 * 1024;
const MAX_TEXT = 256 * 1024;
const LEASE_MS = 120_000;

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function revision(message) {
  return hash(
    JSON.stringify([
      message.role,
      message.origin,
      message.timestamp,
      message.nativeId,
      message.parentId,
      message.text,
    ])
  );
}

function fileIdentity(stat) {
  return {
    id: `${stat.dev}:${stat.ino}`,
    stamp: `${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`,
    size: Number(stat.size),
  };
}

async function currentFile(file) {
  if (!file) return null;
  try {
    const stat = await files.stat(file, { bigint: true });
    return stat.isFile() ? fileIdentity(stat) : null;
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes(error.code)) return null;
    throw error;
  }
}

async function readBytes(handle, start, length) {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(buffer, offset, length - offset, start + offset);
    if (!bytesRead) break;
    offset += bytesRead;
  }
  return buffer.subarray(0, offset);
}

async function* readFileWindow(handle, start, end) {
  for (let offset = start; offset < end; ) {
    const buffer = await readBytes(handle, offset, Math.min(CHUNK, end - offset));
    if (!buffer.length) return;
    yield buffer;
    offset += buffer.length;
  }
}

async function readDigest(handle, start, length) {
  const bytes = await readBytes(handle, start, length);
  return bytes.length === length ? hash(bytes) : null;
}

async function* completeLines(stream, offset, progress) {
  let fragments = [];
  let length = 0;
  let start = offset;
  for await (const input of stream) {
    const chunk = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
    progress.end += chunk.length;
    let from = 0;
    while (from < chunk.length) {
      const newline = chunk.indexOf(10, from);
      const end = newline < 0 ? chunk.length : newline;
      length += end - from;
      if (length <= MAX_LINE) fragments.push(chunk.subarray(from, end));
      else fragments = [];
      if (newline < 0) break;
      yield {
        start,
        length,
        completeAt: start + length + 1,
        buffer: fragments.length ? Buffer.concat(fragments, length) : null,
      };
      start += length + 1;
      fragments = [];
      length = 0;
      from = end + 1;
    }
  }
}

function recordFrom(buffer) {
  if (!buffer) return null;
  const line = buffer.toString("utf8").trim();
  if (!line) return {};
  const value = JSON.parse(line);
  return value && typeof value === "object" ? value : null;
}

function uid(stream, nativeId) {
  if (!nativeId) return `wm1_${randomUUID()}`;
  return `wm1_${hash(
    JSON.stringify([
      stream.source,
      stream.provider,
      stream.session_id,
      stream.agent_id,
      stream.run_id,
      nativeId,
    ])
  )}`;
}

function isCodexTwin(previous, message, number) {
  return (
    previous?.kind === "response" &&
    message.kind === "event" &&
    message.turnId &&
    previous.turn_id === message.turnId &&
    previous.line === number - 1 &&
    previous.text_revision === hash(message.text) &&
    previous.origin === message.origin
  );
}

function createIndexer(db) {
  const ensure = db.prepare(`
    INSERT OR IGNORE INTO wm_streams(session_id, source, provider, agent_id, run_id)
    VALUES (?, ?, ?, ?, ?)
  `);
  const byId = db.prepare("SELECT * FROM wm_streams WHERE id = ?");
  const find = db.prepare(`
    SELECT * FROM wm_streams WHERE session_id = ? AND source = ? AND provider = ?
      AND agent_id = ? AND run_id = ?
  `);
  const enrolled = db.prepare(`
    SELECT s.cwd FROM sessions s JOIN wm_enrollment e USING (source, provider)
    WHERE s.id = ? AND s.source = ? AND s.provider = ? AND e.paused = 0
      AND NOT EXISTS (SELECT 1 FROM wm_blocked_sessions b WHERE b.session_id = s.id)
      AND (s.source = 'local' OR EXISTS (SELECT 1 FROM remote_sources r WHERE r.id = s.source))
  `);
  function allowed(sessionId, source, provider) {
    const row = enrolled.get(sessionId, source, provider);
    return row && canReadDirectory(row.cwd, currentExclusions(db));
  }
  const blockInsert = db.prepare(`
    INSERT INTO wm_blocks (stream_id, generation, byte_start, byte_length, digest)
    VALUES (?, ?, ?, ?, ?)
  `);
  const blockPage = db.prepare(`
    SELECT byte_start, byte_length, digest FROM wm_blocks
    WHERE stream_id = ? AND generation = ? AND byte_start >= ?
    ORDER BY byte_start LIMIT 32
  `);
  const dropBlocks = db.prepare("DELETE FROM wm_blocks WHERE stream_id = ? AND generation <> ?");
  const insertBoundary = db.prepare("INSERT INTO wm_turn_boundaries VALUES (?, ?, ?, ?, ?)");
  const dropBoundaries = db.prepare(
    "DELETE FROM wm_turn_boundaries WHERE stream_id = ? AND generation <> ?"
  );
  const insert = db.prepare(`
    INSERT INTO wm_records (
      stream_id, generation, line, uid, revision, fallback_key, role, origin, timestamp,
      byte_start, byte_length, body, kind, turn_id, text_revision
    ) VALUES (
      @stream_id, @generation, @line, @uid, @revision, @fallback_key, @role, @origin, @timestamp,
      @byte_start, @byte_length, @body, @kind, @turn_id, @text_revision
    )
  `);
  const lastRecord = db.prepare(`
    SELECT * FROM wm_records WHERE stream_id = ? AND generation = ? ORDER BY line DESC LIMIT 1
  `);
  const writeCheckpoint = db.prepare(`
    UPDATE wm_streams SET byte_offset = @byte_offset, line = @line, guard = @guard,
      origin = @origin, gaps = @gaps, last_native_id = @last_native_id,
      native_turn_id = @native_turn_id, lease_until = @lease_until
    WHERE id = @id AND lease_owner = @lease_owner
  `);
  const claim = db.prepare(`
    UPDATE wm_streams SET lease_owner = ?, lease_until = ?
    WHERE id = ? AND (lease_owner IS NULL OR lease_until < ?)
  `);
  const release = db.prepare(`
    UPDATE wm_streams SET lease_owner = NULL, lease_until = NULL WHERE id = ? AND lease_owner = ?
  `);
  const dropStaging = db.prepare("DELETE FROM wm_records WHERE stream_id = ? AND generation <> ?");
  const start = db.prepare(`
    UPDATE wm_streams SET path = @path, file_id = @file_id, file_stamp = @file_stamp,
      file_size = @file_size, generation = @generation, byte_offset = @byte_offset,
      line = @line, guard = @guard, origin = @origin, seed_origin = @seed_origin, audit_line = @audit_line,
      gaps = @gaps, has_boundaries = 1, last_native_id = @last_native_id,
      native_turn_id = @native_turn_id, state = 'reading'
    WHERE id = @id AND lease_owner = @lease_owner
  `);
  const saveBatch = db.transaction((stream, records, blocks, boundaries) => {
    if (!allowed(stream.session_id, stream.source, stream.provider)) return false;
    if (!writeCheckpoint.run(stream).changes) return false;
    for (const record of records) insert.run(record);
    for (const boundary of boundaries)
      insertBoundary.run(stream.id, stream.generation, ...boundary);
    for (const block of blocks) blockInsert.run(stream.id, stream.generation, ...block);
    return true;
  });
  const reconcile = db.transaction((stream, incomplete) => {
    const active = byId.get(stream.id);
    if (
      active?.lease_owner !== stream.lease_owner ||
      !allowed(stream.session_id, stream.source, stream.provider)
    )
      return;
    if (stream.published && stream.published !== stream.generation) {
      db.prepare(
        `
        WITH old AS (
          SELECT id, generation, fallback_key, uid,
            lag(revision) OVER sequence AS predecessor, lead(revision) OVER sequence AS successor
          FROM wm_records WHERE stream_id = @id AND generation IN (@published, @generation)
          WINDOW sequence AS (PARTITION BY generation ORDER BY line)
        ), candidates AS (
          SELECT fresh.id, MIN(old.uid) AS uid
          FROM old fresh JOIN old
            ON old.generation = @published AND old.fallback_key = fresh.fallback_key
            AND old.predecessor IS fresh.predecessor AND old.successor IS fresh.successor
          WHERE fresh.generation = @generation AND fresh.fallback_key IS NOT NULL
            AND (fresh.predecessor IS NOT NULL OR fresh.successor IS NOT NULL)
            AND (SELECT COUNT(*) FROM wm_records r WHERE r.stream_id = @id
              AND r.generation = @published AND r.fallback_key = fresh.fallback_key) = 1
            AND (SELECT COUNT(*) FROM wm_records r WHERE r.stream_id = @id
              AND r.generation = @generation AND r.fallback_key = fresh.fallback_key) = 1
          GROUP BY fresh.id HAVING COUNT(*) = 1
        )
        UPDATE wm_records SET uid = (SELECT candidates.uid FROM candidates WHERE candidates.id = wm_records.id)
        WHERE id IN (SELECT id FROM candidates)
      `
      ).run(stream);
      db.prepare(
        `
        INSERT OR REPLACE INTO wm_retired_anchors(stream_id, uid, status)
        SELECT @id, old.uid,
          CASE WHEN old.fallback_key IS NOT NULL AND EXISTS (
            SELECT 1 FROM wm_records fresh WHERE fresh.stream_id = @id AND
              fresh.generation = @generation AND fresh.fallback_key = old.fallback_key
          ) THEN 'ambiguous' ELSE 'unavailable' END
        FROM wm_records old WHERE old.stream_id = @id AND old.generation = @published
          AND NOT EXISTS (
            SELECT 1 FROM wm_records fresh WHERE fresh.stream_id = @id AND
              fresh.generation = @generation AND fresh.uid = old.uid
          )
      `
      ).run(stream);
    }
    dropStaging.run(stream.id, stream.generation);
    dropBlocks.run(stream.id, stream.generation);
    dropBoundaries.run(stream.id, stream.generation);
    db.prepare(
      `
      UPDATE wm_streams SET published = generation, state = ?,
        indexed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?
    `
    ).run(incomplete || stream.gaps ? "partial" : "ready", stream.id);
  });
  const markMissing = db.transaction((stream, state) => {
    const active = byId.get(stream.id);
    if (active?.lease_owner !== stream.lease_owner) return;
    // Missing and offline artifacts no longer have verifiable original text.
    dropStaging.run(stream.id, 0);
    dropBlocks.run(stream.id, 0);
    dropBoundaries.run(stream.id, 0);
    db.prepare(
      `
      UPDATE wm_streams SET path = NULL, file_stamp = NULL, state = ?, byte_offset = 0,
        line = 0, published = 0 WHERE id = ?
    `
    ).run(state, stream.id);
  });

  const keepLease = db.prepare(`
    UPDATE wm_streams SET audit_line = ?, lease_until = ?
    WHERE id = ? AND lease_owner = ?
  `);
  async function checkBlocks(stream, handle, from, full) {
    let position = from;
    do {
      const rows = blockPage.all(stream.id, stream.generation, position);
      for (const block of rows) {
        if (
          block.byte_start !== position ||
          (await readDigest(handle, position, block.byte_length)) !== block.digest
        )
          return { valid: false };
        position += block.byte_length;
      }
      if (!keepLease.run(position, Date.now() + LEASE_MS, stream.id, stream.lease_owner).changes)
        return { cancelled: true };
      if (!allowed(stream.session_id, stream.source, stream.provider)) return { cancelled: true };
      await yieldLoop();
      if (!rows.length && position < stream.byte_offset) return { valid: false };
    } while (full && position < stream.byte_offset);
    if (position === stream.byte_offset) {
      keepLease.run(0, Date.now() + LEASE_MS, stream.id, stream.lease_owner);
      return { valid: true };
    }
    return { valid: !full && position < stream.byte_offset };
  }

  async function scanStream(session, descriptor, remoteOffline, audit) {
    ensure.run(
      session.id,
      session.source,
      session.provider,
      descriptor.agent_id,
      descriptor.run_id
    );
    const info = find.get(
      session.id,
      session.source,
      session.provider,
      descriptor.agent_id,
      descriptor.run_id
    );
    const lease = process.pid + ":" + randomUUID();
    const now = Date.now();
    if (!claim.run(lease, now + LEASE_MS, info.id, now).changes) {
      const incumbent = byId.get(info.id)?.lease_owner;
      const ownerPid = Number(incumbent?.split(":")[0]);
      if (!Number.isSafeInteger(ownerPid) || ownerPid <= 0) return;
      try {
        process.kill(ownerPid, 0);
        return;
      } catch (error) {
        if (error.code !== "ESRCH") return;
      }
      release.run(info.id, incumbent);
      if (!claim.run(lease, now + LEASE_MS, info.id, now).changes) return;
    }
    const stream = byId.get(info.id);
    let handle;
    let input;
    try {
      const file = canReadDirectory(descriptor.path, [])
        ? await currentFile(descriptor.path)
        : null;
      if (!file) {
        const state = !SUPPORTED.has(session.provider)
          ? "unsupported"
          : remoteOffline
            ? "stale"
            : "unavailable";
        if (stream.state !== state) markMissing(stream, state);
        return;
      }
      const seed = descriptor.agent_id === "main" ? sessionOrigin(session) : "delegated";
      const sameArtifact =
        stream.has_boundaries &&
        stream.path === descriptor.path &&
        stream.file_id === file.id &&
        stream.seed_origin === seed;
      let sameStamp = sameArtifact && stream.file_stamp === file.stamp;
      const alreadySettled = sameStamp && ["ready", "partial"].includes(stream.state);
      if (alreadySettled && (!audit || COMPRESSED.test(descriptor.path))) return;

      const compressed = COMPRESSED.test(descriptor.path);
      if (!compressed) handle = await files.open(descriptor.path, "r");
      if (handle && fileIdentity(await handle.stat({ bigint: true })).id !== file.id) return;
      if (alreadySettled) {
        const check = await checkBlocks(stream, handle, stream.audit_line, false);
        if (check.cancelled || check.valid) return;
        sameStamp = false;
      }
      let append = false;
      if (sameArtifact && handle && stream.file_size < file.size && stream.state !== "invalid") {
        db.prepare(
          "UPDATE wm_streams SET state = 'verifying' WHERE id = ? AND lease_owner = ?"
        ).run(stream.id, stream.lease_owner);
        const check = await checkBlocks(stream, handle, 0, true);
        if (check.cancelled) return;
        append = check.valid;
      }
      if (stream.state === "invalid") sameStamp = false;
      if (!sameStamp && !append) {
        stream.generation += 1;
        stream.byte_offset = 0;
        stream.line = 0;
        stream.audit_line = 0;
        stream.guard = "";
        stream.gaps = 0;
        stream.last_native_id = null;
        stream.native_turn_id = null;
        stream.origin = seed;
      }
      Object.assign(stream, {
        path: descriptor.path,
        file_id: file.id,
        file_stamp: file.stamp,
        file_size: file.size,
        seed_origin: seed,
      });
      db.transaction(() => {
        if (!sameStamp && !append) {
          dropStaging.run(stream.id, stream.published);
          dropBlocks.run(stream.id, stream.published);
          dropBoundaries.run(stream.id, stream.published);
        }
        start.run(stream);
      })();

      const resumeAt = stream.byte_offset;
      input = compressed
        ? createTranscriptReadStream(descriptor.path)
        : resumeAt < file.size
          ? readFileWindow(handle, resumeAt, file.size)
          : null;

      const records = [];
      const boundaries = [];
      let previous = lastRecord.get(stream.id, stream.generation);
      let sinceCommit = 0;
      let pendingBytes = 0;
      let committed = resumeAt;
      let blocks = [];
      async function flush() {
        if (handle && fileIdentity(await handle.stat({ bigint: true })).stamp !== file.stamp)
          return false;
        blocks = [];
        if (handle) {
          for (let offset = committed; offset < stream.byte_offset; ) {
            const length = Math.min(CHUNK, stream.byte_offset - offset);
            const digest = await readDigest(handle, offset, length);
            if (!digest) return false;
            blocks.push([offset, length, digest]);
            offset += length;
          }
          if (fileIdentity(await handle.stat({ bigint: true })).stamp !== file.stamp) return false;
        }
        stream.lease_until = Date.now() + LEASE_MS;
        const changed = saveBatch(stream, records, blocks, boundaries);
        if (changed) committed = stream.byte_offset;
        records.length = 0;
        boundaries.length = 0;
        sinceCommit = 0;
        pendingBytes = 0;
        await yieldLoop();
        return changed;
      }

      const progress = { end: compressed ? 0 : resumeAt };
      if (input) {
        for await (const line of completeLines(input, progress.end, progress)) {
          if (line.completeAt <= resumeAt) continue;
          let raw;
          try {
            raw = recordFrom(line.buffer);
          } catch {
            raw = null;
          }
          if (!raw) stream.gaps++;
          stream.line++;
          stream.byte_offset = line.completeAt;
          if (raw && stream.provider === "codex") stream.origin = codexOrigin(raw, stream.origin);
          const message = raw && normalize(raw, stream);
          const repeated = message && isCodexTwin(previous, message, stream.line);
          const claudeEvent =
            stream.provider === "claude" && (raw?.type === "assistant" || raw?.type === "user");
          const branch =
            claudeEvent &&
            typeof raw.parentUuid === "string" &&
            raw.parentUuid !== stream.last_native_id;
          const native = raw && stream.provider === "codex" ? codexTurn(raw) : null;
          const nativeSwitch = native?.id && native.id !== stream.native_turn_id;
          // A reliable opening takes precedence on its own line. An ambiguous native
          // transition or unindexed opening still stops the previous turn's evidence.
          if (native?.signal === "uncertain") {
            boundaries.push([stream.line, "gap", 0]);
          } else if (!repeated && raw && isUserBoundary(raw, stream)) {
            const visible = message && message.text.length <= MAX_TEXT;
            boundaries.push([stream.line, visible ? "opening" : "gap", 0]);
          } else if (native?.signal === "end") {
            const known = !native.id || native.id === stream.native_turn_id;
            boundaries.push([stream.line, "gap", Number(known)]);
          } else if (
            !raw ||
            branch ||
            nativeSwitch ||
            (native?.signal === "start" && !native.id) ||
            message?.text.length > MAX_TEXT
          ) {
            boundaries.push([stream.line, "gap", 0]);
          }
          if (native?.id || native?.signal) stream.native_turn_id = native.id;
          if (claudeEvent && typeof raw.uuid === "string") stream.last_native_id = raw.uuid;
          if (message && !repeated) {
            if (message.text.length > MAX_TEXT) {
              stream.gaps++;
            } else {
              const fingerprint = revision(message);
              previous = {
                ...message,
                stream_id: stream.id,
                generation: stream.generation,
                uid: uid(stream, message.nativeId),
                revision: fingerprint,
                fallback_key: message.nativeId
                  ? null
                  : hash(JSON.stringify([fingerprint, message.parentId])),
                line: stream.line,
                byte_start: line.start,
                byte_length: line.length,
                body: message.origin === "human" ? message.text : null,
                turn_id: message.turnId,
                text_revision: hash(message.text),
              };
              records.push(previous);
              pendingBytes += message.text.length;
            }
          }
          sinceCommit++;
          if ((sinceCommit >= 128 || pendingBytes >= MAX_TEXT) && !(await flush())) return;
        }
      }
      if (!(await flush())) return;
      const after = await currentFile(descriptor.path);
      if (!after || after.id !== file.id) return;
      if (after.stamp !== file.stamp) return;
      const expectedEnd = compressed ? progress.end : file.size;
      const incomplete =
        stream.byte_offset < expectedEnd ||
        stream.provider === "cursor" ||
        (stream.provider === "codex" && stream.origin === "unknown");
      reconcile(stream, incomplete);
    } catch {
      db.prepare("UPDATE wm_streams SET state = 'error' WHERE id = ? AND lease_owner = ?").run(
        stream.id,
        lease
      );
    } finally {
      input?.destroy?.();
      if (handle) await handle.close().catch(() => {});
      release.run(stream.id, lease);
    }
  }

  async function scanSession(session, { audit = false } = {}) {
    if (!allowed(session.id, session.source, session.provider)) return;
    const remote = db.prepare("SELECT * FROM remote_sources WHERE id = ?").get(session.source);
    const remoteStatus = remote?.[`${session.provider}_status`] ?? remote?.status;
    const remoteOffline = session.source !== "local" && remoteStatus !== "ok";
    let artifacts;
    try {
      artifacts = await discover(session);
    } catch {
      db.prepare(
        `
        UPDATE wm_streams SET state = 'error' WHERE session_id = ? AND source = ? AND provider = ?
      `
      ).run(session.id, session.source, session.provider);
      return;
    }
    const current = new Set(artifacts.map((file) => JSON.stringify([file.agent_id, file.run_id])));
    const existing = db
      .prepare(
        `
      SELECT agent_id, run_id FROM wm_streams WHERE session_id = ? AND source = ? AND provider = ?
    `
      )
      .all(session.id, session.source, session.provider);
    for (const file of existing) {
      const key = JSON.stringify([file.agent_id, file.run_id]);
      if (!current.has(key)) artifacts.push({ ...file, path: null });
    }
    for (const artifact of artifacts) {
      if (!allowed(session.id, session.source, session.provider)) break;
      await scanStream(session, artifact, remoteOffline, audit);
    }
  }

  return { scanSession };
}

function validatedText(stream, row, buffer) {
  try {
    const message = normalize(recordFrom(buffer), stream);
    if (!message || revision(message) !== row.revision) return null;
    const identity = row.uid ?? row.message_id;
    if (message.nativeId ? uid(stream, message.nativeId) !== identity : !row.fallback_key)
      return null;
    return message.text;
  } catch {
    return null;
  }
}

async function readOriginals(stream, rows, artifact) {
  const texts = new Map();
  if (artifact.handle) {
    for (const row of rows) {
      const buffer = await readBytes(artifact.handle, row.byte_start, row.byte_length);
      texts.set(row.byte_start, validatedText(stream, row, buffer));
    }
  } else {
    const targets = new Map(rows.map((row) => [row.byte_start, row]));
    const input = createTranscriptReadStream(stream.path);
    const progress = { end: 0 };
    try {
      for await (const line of completeLines(input, 0, progress)) {
        const row = targets.get(line.start);
        if (!row) continue;
        texts.set(row.byte_start, validatedText(stream, row, line.buffer));
        if (texts.size === targets.size) break;
      }
    } finally {
      input.destroy();
    }
  }
  const after = await currentFile(stream.path);
  return after?.stamp === stream.file_stamp && after.id === stream.file_id ? texts : null;
}

async function openCurrentArtifact(stream) {
  const file = await currentFile(stream.path);
  if (!file || file.id !== stream.file_id || file.stamp !== stream.file_stamp) return null;
  if (COMPRESSED.test(stream.path)) return { handle: null };
  const handle = await files.open(stream.path, "r");
  const opened = fileIdentity(await handle.stat({ bigint: true }));
  if (opened.id === file.id && opened.stamp === file.stamp) return { handle };
  await handle.close();
  return null;
}

module.exports = { createIndexer, currentFile, openCurrentArtifact, readOriginals };
