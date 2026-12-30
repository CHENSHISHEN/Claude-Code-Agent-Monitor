/**
 * @file Scoped Work Memory queries and opt-in background scheduling.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { createHash } = require("node:crypto");
const { providerColumnClause } = require("../provider-filter");
const { sourceColumnClause } = require("../source-filter");
const { createIndexer, currentFile, openCurrentArtifact, readOriginals } = require("./indexer");
const { canReadDirectory, currentExclusions } = require("./privacy");

const PAGE_SIZE = 25;
const RECONCILE_MS = 5 * 60_000;
const AVAILABLE = "w.published = w.generation AND w.state IN ('ready', 'partial')";
const OWNER = "s.id = w.session_id AND s.source = w.source AND s.provider = w.provider";

function scopeSql(scope, alias = "s") {
  const filters = [
    sourceColumnClause(scope.sources, alias + ".source"),
    providerColumnClause(scope.providers, alias + ".provider"),
  ];
  return {
    where:
      filters
        .map((filter) => filter.clause)
        .filter(Boolean)
        .join(" AND ") || "1 = 1",
    args: filters.flatMap((filter) => filter.params),
  };
}

function matcher(query) {
  const literal = Array.from(query, (ch) => ("\\^$.*+?()[]{}|".includes(ch) ? "\\" + ch : ch)).join(
    ""
  );
  return new RegExp(literal, "iu");
}

function matchSpan(match, text) {
  const result = match.exec(text);
  return result ? [result.index, result.index + result[0].length] : null;
}

function lookupStatus(db, scope) {
  const scoped = scopeSql(scope);
  const exclusions = JSON.stringify(currentExclusions(db));
  const groups = db
    .prepare(
      `
    SELECT s.source, s.provider, e.paused, COUNT(*) AS known,
      SUM(CASE WHEN w.state = 'ready' THEN 1 ELSE 0 END) AS indexed,
      SUM(CASE WHEN w.state = 'partial' THEN 1 ELSE 0 END) AS partial,
      SUM(CASE WHEN w.state IN ('unsupported', 'unavailable', 'error', 'stale', 'invalid')
        OR blocked.session_id IS NOT NULL THEN 1 ELSE 0 END) AS gaps,
      SUM(CASE WHEN w.state IN ('verifying', 'reading') THEN 1 ELSE 0 END) AS checking,
      SUM(CASE WHEN blocked.session_id IS NOT NULL AND wm_excluded(s.cwd, ?) = 0 THEN 1 ELSE 0 END) AS blocked,
      SUM(wm_excluded(s.cwd, ?)) AS excluded,
      MAX(w.indexed_at) AS indexed_at
    FROM sessions s
    LEFT JOIN wm_enrollment e USING (source, provider)
    LEFT JOIN wm_streams w ON ${OWNER} AND w.agent_id = 'main'
    LEFT JOIN wm_blocked_sessions blocked ON blocked.session_id = s.id
    WHERE ${scoped.where}
    GROUP BY s.source, s.provider, e.paused ORDER BY s.source, s.provider
  `
    )
    .all(exclusions, exclusions, ...scoped.args);
  const extraGaps = db
    .prepare(
      `
    SELECT COUNT(*) AS n FROM wm_streams w JOIN sessions s ON ${OWNER}
    WHERE w.agent_id <> 'main' AND w.state IN ('partial', 'unavailable', 'error', 'stale')
      AND ${scoped.where}
  `
    )
    .get(...scoped.args).n;
  const unknownDates = db
    .prepare(
      `
    SELECT COUNT(*) AS n FROM wm_records m
    JOIN wm_streams w ON w.id = m.stream_id AND w.generation = m.generation
    JOIN sessions s ON ${OWNER}
    WHERE ${AVAILABLE} AND ${scoped.where} AND m.origin = 'human' AND m.timestamp IS NULL
  `
    )
    .get(...scoped.args).n;
  return { groups, extra_gaps: extraGaps, unknown_dates: unknownDates };
}

function createWorkMemory(db) {
  const { scanSession } = createIndexer(db);
  const pending = new Set();
  let sweep = false;
  let active = false;
  let next;
  let timer;

  const sessionIdentity = db.prepare(`
    SELECT s.id,s.source,s.provider,s.started_at,COALESCE(e.epoch,0) AS epoch
    FROM sessions s LEFT JOIN wm_session_epochs e ON e.session_id=s.id
    WHERE s.id=? AND NOT EXISTS (SELECT 1 FROM wm_blocked_sessions b WHERE b.session_id=s.id)
      AND (s.source='local' OR EXISTS (SELECT 1 FROM remote_sources r WHERE r.id=s.source))
  `);
  const readGeneration = db.prepare("SELECT generation FROM wm_read_generation WHERE id=1").pluck();
  const currentStream = db.prepare(`
    SELECT s.cwd FROM wm_streams w JOIN sessions s ON ${OWNER}
    WHERE w.id=? AND w.generation=? AND w.file_stamp=? AND ${AVAILABLE}
  `);

  function identity(session, agentId, runId) {
    return createHash("sha256")
      .update(
        JSON.stringify([
          session.id,
          session.source,
          session.provider,
          session.started_at,
          session.epoch,
          agentId,
          runId || "",
        ])
      )
      .digest("hex");
  }

  function anchorIdentity(sessionId, agentId, runId) {
    const session = sessionIdentity.get(sessionId);
    return session && identity(session, agentId, runId);
  }

  function canReadStream(stream, token) {
    const current = currentStream.get(stream.id, stream.generation, stream.file_stamp);
    return (
      current &&
      canReadDirectory(current.cwd, currentExclusions(db)) &&
      token === anchorIdentity(stream.session_id, stream.agent_id, stream.run_id)
    );
  }

  const invalid = db.prepare(`
    UPDATE wm_streams SET state = 'invalid'
    WHERE id = ? AND generation = ? AND file_stamp = ? AND state IN ('ready', 'partial')
  `);
  function repair(stream, wrongIdentity) {
    if (wrongIdentity) invalid.run(stream.id, stream.generation, stream.file_stamp);
    notify(stream.session_id);
  }

  function reconcileOwners() {
    db.transaction(() => {
      db.prepare(
        `
        DELETE FROM wm_streams AS w WHERE NOT EXISTS (SELECT 1 FROM sessions s WHERE ${OWNER})
          OR (w.source <> 'local' AND NOT EXISTS (SELECT 1 FROM remote_sources r WHERE r.id = w.source))
      `
      ).run();
      db.prepare("DELETE FROM wm_records WHERE stream_id NOT IN (SELECT id FROM wm_streams)").run();
    })();
  }

  async function checkPausedFiles() {
    const batch = db.prepare(`
      SELECT w.id, w.path, w.file_stamp, w.source FROM wm_streams w
      JOIN wm_enrollment e USING (source, provider)
      WHERE e.paused = 1 AND w.path IS NOT NULL AND w.id > ? ORDER BY w.id LIMIT 64
    `);
    const expire = db.transaction((stream) => {
      const result = db
        .prepare(
          `
        UPDATE wm_streams SET path = NULL, file_stamp = NULL, published = 0, state = ?,
          byte_offset = 0, line = 0, audit_line = 0, lease_owner = NULL, lease_until = NULL
        WHERE id = ? AND path = ? AND file_stamp = ? AND EXISTS (
          SELECT 1 FROM wm_enrollment e WHERE e.source = wm_streams.source
            AND e.provider = wm_streams.provider AND e.paused = 1
        )
      `
        )
        .run(
          stream.source === "local" ? "unavailable" : "stale",
          stream.id,
          stream.path,
          stream.file_stamp
        );
      if (!result.changes) return;
      db.prepare("DELETE FROM wm_records WHERE stream_id = ?").run(stream.id);
      db.prepare("DELETE FROM wm_blocks WHERE stream_id = ?").run(stream.id);
    });
    let cursor = 0;
    for (let rows = batch.all(cursor); rows.length; rows = batch.all(cursor)) {
      for (const stream of rows) {
        const file = await currentFile(stream.path).catch(() => undefined);
        if (file === null) expire(stream);
      }
      cursor = rows.at(-1).id;
    }
  }

  async function drain() {
    next = undefined;
    if (active) return;
    active = true;
    try {
      if (sweep) {
        sweep = false;
        reconcileOwners();
        await checkPausedFiles();
        const batch = db.prepare(`
          SELECT s.* FROM sessions s JOIN wm_enrollment e USING (source, provider)
          WHERE e.paused = 0 AND s.id > ? ORDER BY s.id LIMIT 100
        `);
        let cursor = "";
        for (let sessions = batch.all(cursor); sessions.length; sessions = batch.all(cursor)) {
          for (const session of sessions) {
            pending.delete(session.id);
            await scanSession(session, { audit: true });
          }
          cursor = sessions.at(-1).id;
        }
      }
      const session = db.prepare(`
        SELECT s.* FROM sessions s JOIN wm_enrollment e USING (source, provider)
        WHERE e.paused = 0 AND s.id = ?
      `);
      for (const id of [...pending]) {
        pending.delete(id);
        const row = session.get(id);
        if (row) await scanSession(row);
      }
    } finally {
      active = false;
      if (sweep || pending.size) schedule();
    }
  }

  function schedule() {
    if (!next && !active) {
      next = setTimeout(() => {
        void drain().catch((error) =>
          console.warn("[work-memory] Index cycle failed:", error.code || error.name)
        );
      }, 350);
      next.unref();
    }
  }

  function requestSweep() {
    sweep = true;
    schedule();
  }

  function start() {
    if (timer) return;
    timer = setInterval(requestSweep, RECONCILE_MS);
    timer.unref();
    requestSweep();
  }

  function notify(id) {
    if (typeof id !== "string") return;
    const enrolled = db
      .prepare(
        `
      SELECT 1 FROM wm_enrollment e JOIN sessions s USING (source, provider)
      WHERE e.paused = 0 AND s.id = ?
    `
      )
      .get(id);
    if (enrolled) {
      pending.add(id);
      schedule();
    }
  }

  function authorizationPreview(action, scope) {
    const scoped = scopeSql(scope);
    const candidates = db
      .prepare(
        `
      SELECT s.id, s.source, s.provider, s.cwd, s.started_at, COALESCE(epochs.epoch,0) AS epoch,
        b.session_id IS NOT NULL AS blocked
      FROM sessions s LEFT JOIN wm_enrollment e USING (source, provider)
      LEFT JOIN wm_blocked_sessions b ON b.session_id = s.id
      LEFT JOIN wm_session_epochs epochs ON epochs.session_id = s.id
      WHERE ${scoped.where}
        AND (s.source = 'local' OR EXISTS (SELECT 1 FROM remote_sources r WHERE r.id = s.source))
        AND ${action === "backfill" ? "e.source IS NULL" : "e.paused = 0 AND b.session_id IS NOT NULL"}
      ORDER BY s.source, s.provider, s.id
    `
      )
      .all(...scoped.args);
    const exclusions = currentExclusions(db);
    const eligible = candidates.filter(
      (row) => canReadDirectory(row.cwd, exclusions) && (action === "reauthorize" || !row.blocked)
    );
    const groups = new Map();
    for (const row of action === "backfill" ? candidates : eligible) {
      const key = JSON.stringify([row.source, row.provider]);
      groups.set(key, { source: row.source, provider: row.provider, sessions: 0 });
    }
    for (const row of eligible) groups.get(JSON.stringify([row.source, row.provider])).sessions++;
    const scopeGroups = [...groups.values()];
    const receipt = createHash("sha256")
      .update(JSON.stringify([action, scopeGroups, eligible]))
      .digest("hex");
    return { eligible, groups: scopeGroups, sessions: eligible.length, receipt };
  }

  function control(action, scope, receipt) {
    if (action === "backfill" || action === "reauthorize") {
      const applied = db
        .transaction(() => {
          const preview = authorizationPreview(action, scope);
          if (preview.receipt !== receipt) return false;
          if (action === "backfill") {
            const enroll = db.prepare(
              "INSERT OR IGNORE INTO wm_enrollment(source, provider) VALUES (?, ?)"
            );
            for (const group of preview.groups) enroll.run(group.source, group.provider);
          } else {
            const approve = db.prepare("DELETE FROM wm_blocked_sessions WHERE session_id = ?");
            for (const row of preview.eligible) approve.run(row.id);
          }
          return true;
        })
        .immediate();
      if (applied) requestSweep();
      return applied;
    }
    const enrolled = scopeSql(scope, "e");
    if (action === "clear") {
      const streams = scopeSql(scope, "w");
      db.transaction(() => {
        db.prepare(`DELETE FROM wm_enrollment AS e WHERE ${enrolled.where}`).run(...enrolled.args);
        db.prepare(`DELETE FROM wm_streams AS w WHERE ${streams.where}`).run(...streams.args);
        reconcileOwners();
        db.prepare(
          "DELETE FROM wm_prompt_fts WHERE rowid NOT IN (SELECT id FROM wm_records)"
        ).run();
      })();
    } else {
      db.prepare(`UPDATE wm_enrollment AS e SET paused = ? WHERE ${enrolled.where}`).run(
        Number(action === "pause"),
        ...enrolled.args
      );
    }
    if (action === "resume") requestSweep();
    return true;
  }

  function setExclusions(directories) {
    db.transaction(() => {
      const previous = currentExclusions(db);
      const block = db.prepare("INSERT OR IGNORE INTO wm_blocked_sessions(session_id) VALUES (?)");
      const remove = db.prepare("DELETE FROM wm_streams WHERE session_id = ?");
      const batch = db.prepare("SELECT id, cwd FROM sessions WHERE id > ? ORDER BY id LIMIT 512");
      let cursor = "";
      for (let rows = batch.all(cursor); rows.length; rows = batch.all(cursor)) {
        for (const session of rows) {
          const allowed = canReadDirectory(session.cwd, directories);
          if (!allowed || !canReadDirectory(session.cwd, previous)) {
            block.run(session.id);
            remove.run(session.id);
          }
        }
        cursor = rows.at(-1).id;
      }
      db.prepare("DELETE FROM wm_excluded_directories").run();
      const insert = db.prepare("INSERT INTO wm_excluded_directories(directory) VALUES (?)");
      for (const directory of directories) insert.run(directory);
    })();
    return currentExclusions(db);
  }

  let exclusionJson;
  let exclusionList;
  db.function("wm_excluded", { deterministic: true }, (directory, encoded) => {
    if (exclusionJson !== encoded) {
      exclusionJson = encoded;
      exclusionList = JSON.parse(encoded);
    }
    return Number(!canReadDirectory(directory, exclusionList));
  });
  let lastQuery;
  let lastMatcher;
  db.function("wm_contains", { deterministic: true }, (text, query) => {
    if (query !== lastQuery) {
      lastQuery = query;
      lastMatcher = matcher(query);
    }
    return Number(typeof text === "string" && lastMatcher.test(text));
  });

  async function search(scope, { query, before, day }) {
    const scoped = scopeSql(scope);
    const fts = Array.from(query).length >= 3 && !query.includes("\u0000");
    const caseInvariant = query.toLowerCase() === query.toUpperCase();
    const rows = db
      .prepare(
        `
      SELECT w.*, m.uid AS message_id, m.revision, m.body, m.timestamp,
        m.byte_start, m.byte_length, m.fallback_key, s.name AS session_name, m.id AS result_id,
        s.started_at, COALESCE(epoch.epoch,0) AS epoch
      FROM ${fts ? "wm_prompt_fts JOIN wm_records m ON m.id = wm_prompt_fts.rowid" : "wm_records m"}
      JOIN wm_streams w ON w.id = m.stream_id AND w.generation = m.generation
      JOIN sessions s ON ${OWNER}
      LEFT JOIN wm_session_epochs epoch ON epoch.session_id=s.id
      WHERE ${AVAILABLE} AND ${scoped.where} AND m.origin = 'human'
        ${fts ? "AND wm_prompt_fts MATCH ?" : ""}
        ${query ? (caseInvariant ? "AND instr(m.body, ?) > 0" : "AND wm_contains(m.body, ?)") : ""}
        ${day ? "AND m.timestamp >= ? AND m.timestamp < ?" : ""}
        AND m.id < ? AND NOT EXISTS (
          SELECT 1 FROM wm_records duplicate WHERE duplicate.stream_id = m.stream_id
            AND duplicate.generation = m.generation AND duplicate.uid = m.uid AND duplicate.id <> m.id
        )
      ORDER BY m.id DESC LIMIT ?
    `
      )
      .all(
        ...scoped.args,
        ...(fts ? ['"' + query.replace(/"/g, '""') + '"'] : []),
        ...(query ? [query] : []),
        ...(day
          ? [
              day + "T00:00:00.000Z",
              new Date(Date.parse(day + "T00:00:00.000Z") + 86_400_000).toISOString(),
            ]
          : []),
        before,
        PAGE_SIZE + 1
      );
    const hits = [];
    const match = matcher(query);
    const visible = db.prepare(`
      SELECT s.cwd FROM wm_streams w JOIN sessions s ON ${OWNER}
      WHERE w.id = ? AND ${AVAILABLE} AND w.generation = ? AND w.file_stamp = ?
        AND ${scoped.where}
    `);
    const generation = readGeneration.get();
    const groups = new Map();
    for (const row of rows.slice(0, PAGE_SIZE)) {
      if (!groups.has(row.id)) groups.set(row.id, []);
      groups.get(row.id).push(row);
    }
    const originals = new Map();
    for (const group of groups.values()) {
      const stream = group[0];
      const artifact = await openCurrentArtifact(stream).catch(() => null);
      if (!artifact) {
        repair(stream, false);
        continue;
      }
      try {
        const texts = await readOriginals(stream, group, artifact).catch(() => null);
        for (const row of group) {
          const original = texts?.get(row.byte_start);
          if (typeof original === "string") originals.set(row.result_id, original);
          else repair(stream, Boolean(texts));
        }
      } finally {
        await artifact.handle?.close();
      }
    }
    if (generation !== readGeneration.get()) return { hits: [], cursor: null };
    const exclusions = currentExclusions(db);
    for (const row of rows.slice(0, PAGE_SIZE)) {
      const text = originals.get(row.result_id);
      const owner = visible.get(row.id, row.generation, row.file_stamp, ...scoped.args);
      const token = identity({ ...row, id: row.session_id }, row.agent_id, row.run_id);
      if (
        typeof text !== "string" ||
        !owner ||
        !canReadDirectory(owner.cwd, exclusions) ||
        token !== anchorIdentity(row.session_id, row.agent_id, row.run_id)
      )
        continue;
      const range = query ? matchSpan(match, text) : null;
      if (query && !range) continue;
      const start = Math.max(0, (range?.[0] ?? 0) - 80);
      const end = Math.max(start + 240, (range?.[1] ?? 0) + 80);
      hits.push({
        message_id: row.message_id,
        revision: row.revision,
        source_identity: token,
        session_id: row.session_id,
        session_name: row.session_name,
        source: row.source,
        provider: row.provider,
        agent_id: row.agent_id,
        run_id: row.run_id || null,
        timestamp: row.timestamp,
        excerpt: text.slice(start, end),
        range,
        excerpt_range: range && [range[0] - start, range[1] - start],
      });
    }
    return {
      hits,
      cursor: rows.length > PAGE_SIZE ? String(rows[PAGE_SIZE - 1].result_id) : null,
    };
  }

  function candidates(scope, sessionId, before) {
    const scoped = scopeSql(scope);
    const rows = db
      .prepare(
        `
      SELECT s.id,s.source,s.provider,s.started_at,s.cwd,COALESCE(epoch.epoch,0) AS epoch,
        w.agent_id,w.run_id,m.uid,m.revision,m.timestamp,m.role,m.origin,m.id AS record_id
      FROM wm_records m
      JOIN wm_streams w ON w.id=m.stream_id AND w.generation=m.generation
      JOIN sessions s ON ${OWNER}
      LEFT JOIN wm_session_epochs epoch ON epoch.session_id=s.id
      WHERE ${AVAILABLE} AND ${scoped.where} AND s.id=? AND m.id<?
        AND NOT EXISTS (
          SELECT 1 FROM wm_records duplicate WHERE duplicate.stream_id=m.stream_id
          AND duplicate.generation=m.generation AND duplicate.uid=m.uid AND duplicate.id<>m.id
        )
      ORDER BY m.id DESC LIMIT ?
    `
      )
      .all(...scoped.args, sessionId, before, PAGE_SIZE + 1);
    const page = rows.slice(0, PAGE_SIZE);
    const exclusions = currentExclusions(db);
    if (
      !rows.length ||
      !sessionIdentity.get(sessionId) ||
      !canReadDirectory(rows[0].cwd, exclusions)
    )
      return { hits: [], cursor: null };
    return {
      hits: page.map((row) => ({
        session_id: row.id,
        message_id: row.uid,
        revision: row.revision,
        source_identity: identity(row, row.agent_id, row.run_id),
        agent_id: row.agent_id,
        run_id: row.run_id || null,
        timestamp: row.timestamp,
        position: row.record_id,
        role: row.role,
        origin: row.origin,
      })),
      cursor: rows.length > PAGE_SIZE ? String(page.at(-1).record_id) : null,
    };
  }

  async function context(session, options) {
    const {
      messageId,
      agentId,
      runId,
      before,
      after,
      cursor,
      direction,
      version,
      span,
      sourceIdentity,
    } = options;
    const generation = readGeneration.get();
    if (!sourceIdentity || sourceIdentity !== anchorIdentity(session.id, agentId, runId))
      return { status: "unavailable" };
    const stream = db
      .prepare(
        `
      SELECT * FROM wm_streams WHERE session_id = ? AND source = ? AND provider = ?
        AND agent_id = ? AND run_id = ?
    `
      )
      .get(session.id, session.source, session.provider, agentId, runId);
    if (stream && ["reading", "verifying", "invalid"].includes(stream.state))
      return { status: "verifying" };
    if (
      !stream ||
      stream.published !== stream.generation ||
      !["ready", "partial"].includes(stream.state)
    )
      return { status: stream?.state === "stale" ? "stale" : "unavailable" };
    const coordinate = db.prepare(`
      SELECT * FROM wm_records WHERE stream_id = ? AND generation = ? AND uid = ? LIMIT 2
    `);
    const anchors = coordinate.all(stream.id, stream.generation, messageId);
    if (anchors.length !== 1) {
      const retired = db
        .prepare("SELECT status FROM wm_retired_anchors WHERE stream_id = ? AND uid = ?")
        .get(stream.id, messageId);
      return { status: anchors.length > 1 ? "ambiguous" : retired?.status || "unavailable" };
    }
    const anchor = anchors[0];
    if (version && version !== anchor.revision) return { status: "changed" };
    const center = cursor ? coordinate.all(stream.id, stream.generation, cursor) : anchors;
    if (center.length !== 1) return { status: "unavailable" };
    const artifact = await openCurrentArtifact(stream).catch(() => null);
    if (!artifact) {
      const artifactExists = await currentFile(stream.path).catch(() => null);
      repair(stream, false);
      return { status: artifactExists ? "verifying" : "unavailable" };
    }
    try {
      const line = center[0].line;
      const older =
        direction === "after"
          ? []
          : db
              .prepare(
                `
        SELECT * FROM wm_records WHERE stream_id = ? AND generation = ? AND line < ?
        ORDER BY line DESC LIMIT ?
      `
              )
              .all(stream.id, stream.generation, line, before);
      const newer =
        direction === "before"
          ? []
          : db
              .prepare(
                `
        SELECT * FROM wm_records WHERE stream_id = ? AND generation = ? AND line > ?
        ORDER BY line LIMIT ?
      `
              )
              .all(stream.id, stream.generation, line, after);
      const messages = [];
      const window = [...older.reverse(), ...(cursor ? [] : [anchor]), ...newer];
      const targets = [
        ...new Map([anchor, center[0], ...window].map((row) => [row.byte_start, row])).values(),
      ];
      const texts = await readOriginals(stream, targets, artifact).catch(() => null);
      if (!texts || targets.some((row) => typeof texts.get(row.byte_start) !== "string")) {
        repair(stream, Boolean(texts));
        return { status: texts ? "changed" : "verifying" };
      }
      const anchorText = texts.get(anchor.byte_start);
      if (span && (span[0] >= span[1] || span[1] > anchorText.length)) return { status: "changed" };
      for (const row of window) {
        const siblings = coordinate.all(stream.id, stream.generation, row.uid);
        if (siblings.length !== 1) return { status: "ambiguous" };
        const text = texts.get(row.byte_start);
        messages.push({
          message_id: row.uid,
          revision: row.revision,
          role: row.role,
          origin: row.origin,
          timestamp: row.timestamp,
          text,
        });
      }
      const first = older[0] || (!cursor ? anchor : newer[0]);
      const last = newer.at(-1) || (!cursor ? anchor : older.at(-1));
      const canPage = (operator, row) =>
        row &&
        db
          .prepare(
            `
          SELECT 1 FROM wm_records WHERE stream_id = ? AND generation = ? AND line ${operator} ?
          LIMIT 1
        `
          )
          .get(stream.id, stream.generation, row.line);
      if (generation !== readGeneration.get() || !canReadStream(stream, sourceIdentity))
        return { status: "unavailable" };
      return {
        status: "ok",
        message_id: messageId,
        revision: anchor.revision,
        source_identity: sourceIdentity,
        range: span,
        messages,
        before: canPage("<", first) ? first.uid : null,
        after: canPage(">", last) ? last.uid : null,
        stream,
        generation,
      };
    } finally {
      await artifact.handle?.close();
    }
  }

  async function capture(session, selection) {
    const { messageId, version, agentId, runId, span, sourceIdentity } = selection;
    const generation = readGeneration.get();
    if (!sourceIdentity || sourceIdentity !== anchorIdentity(session.id, agentId, runId))
      return { status: "unavailable" };
    const stream = db
      .prepare(
        `
      SELECT * FROM wm_streams WHERE session_id = ? AND source = ? AND provider = ?
        AND agent_id = ? AND run_id = ?
    `
      )
      .get(session.id, session.source, session.provider, agentId, runId);
    if (
      !stream ||
      !["ready", "partial"].includes(stream.state) ||
      stream.generation !== stream.published
    )
      return {
        status:
          stream?.state === "stale"
            ? "stale"
            : ["reading", "verifying", "invalid"].includes(stream?.state)
              ? "verifying"
              : "unavailable",
      };
    const rows = db
      .prepare(
        `
      SELECT * FROM wm_records WHERE stream_id = ? AND generation = ? AND uid = ? LIMIT 2
    `
      )
      .all(stream.id, stream.generation, messageId);
    if (rows.length !== 1) return { status: rows.length ? "ambiguous" : "unavailable" };
    const anchor = rows[0];
    if (anchor.revision !== version) return { status: "changed" };
    if (!span && !stream.has_boundaries) {
      notify(session.id);
      return { status: "verifying" };
    }
    const boundary = db
      .prepare(
        `
      SELECT line,kind,known_end FROM wm_turn_boundaries WHERE stream_id=? AND generation=? AND line<=?
      ORDER BY line DESC LIMIT 1
    `
      )
      .get(stream.id, stream.generation, anchor.line);
    if (!span && boundary?.kind !== "opening") return { status: "incomplete" };
    const opening =
      boundary?.kind === "opening"
        ? db
            .prepare("SELECT * FROM wm_records WHERE stream_id=? AND generation=? AND line=?")
            .get(stream.id, stream.generation, boundary.line)
        : anchor;
    if (!opening) return { status: "incomplete" };
    const closing = db
      .prepare(
        `
      SELECT line,kind,known_end FROM wm_turn_boundaries WHERE stream_id=? AND generation=? AND line>?
      ORDER BY line LIMIT 1
    `
      )
      .get(stream.id, stream.generation, opening.line);
    const members = span
      ? [anchor]
      : db
          .prepare(
            `
      SELECT * FROM wm_records WHERE stream_id = ? AND generation = ?
        AND line >= ? AND line < ? ORDER BY line LIMIT 1025
    `
          )
          .all(
            stream.id,
            stream.generation,
            opening.line,
            closing?.line ?? Number.MAX_SAFE_INTEGER
          );
    if (
      members.length > 1024 ||
      members.reduce((total, row) => total + row.byte_length, 0) > 32 * 1024 * 1024
    ) {
      return { status: "too_large" };
    }
    const duplicate = db.prepare(`
      SELECT 1 FROM wm_records WHERE stream_id = ? AND generation = ?
        AND uid = ? AND id <> ? LIMIT 1
    `);
    if (members.some((row) => duplicate.get(stream.id, stream.generation, row.uid, row.id)))
      return { status: "ambiguous" };
    const artifact = await openCurrentArtifact(stream).catch(() => null);
    if (!artifact) {
      repair(stream, false);
      return {
        status: (await currentFile(stream.path).catch(() => null)) ? "verifying" : "unavailable",
      };
    }
    try {
      const texts = await readOriginals(stream, members, artifact).catch(() => null);
      if (!texts || members.some((row) => typeof texts.get(row.byte_start) !== "string")) {
        repair(stream, Boolean(texts));
        return { status: texts ? "changed" : "verifying" };
      }
      const text = texts.get(anchor.byte_start);
      if (
        span &&
        (span[1] > text.length ||
          span[0] >= span[1] ||
          [span[0], span[1]].some((offset) => /[\uDC00-\uDFFF]/.test(text.charAt(offset))))
      ) {
        return { status: "changed" };
      }
      if (generation !== readGeneration.get() || !canReadStream(stream, sourceIdentity))
        return { status: "unavailable" };
      return {
        status: "ok",
        stream,
        generation,
        incomplete:
          !span &&
          ((closing?.kind === "gap" && !closing.known_end) ||
            (!closing && stream.state === "partial")),
        opening: {
          id: opening.uid,
          revision: opening.revision,
          origin: opening.origin,
          timestamp: opening.timestamp,
        },
        refs: members.map((row) => ({
          messageId: row.uid,
          revision: row.revision,
          start: span?.[0] ?? null,
          end: span?.[1] ?? null,
        })),
      };
    } finally {
      await artifact.handle?.close();
    }
  }

  function overview(scope, day) {
    const scoped = scopeSql(scope);
    const start = new Date(day + "T00:00:00.000Z");
    const until = new Date(start.valueOf() + 14 * 86_400_000).toISOString();
    const since = start.toISOString();
    const prompts = db
      .prepare(
        `
      SELECT substr(m.timestamp, 1, 10) AS date, COUNT(*) AS n
      FROM wm_records m JOIN wm_streams w ON w.id = m.stream_id AND w.generation = m.generation
      JOIN sessions s ON ${OWNER}
      WHERE ${AVAILABLE} AND ${scoped.where} AND m.origin = 'human'
        AND m.timestamp >= ? AND m.timestamp < ?
        AND NOT EXISTS (
          SELECT 1 FROM wm_records duplicate WHERE duplicate.stream_id = m.stream_id
            AND duplicate.generation = m.generation AND duplicate.uid = m.uid AND duplicate.id <> m.id
        )
      GROUP BY date
    `
      )
      .all(...scoped.args, since, until);
    const runs = db
      .prepare(
        `
      SELECT substr(r.started_at, 1, 10) AS date, COUNT(*) AS n
      FROM dashboard_runs r JOIN sessions s ON s.id = COALESCE(r.session_id, r.resume_session_id)
      WHERE ${scoped.where} AND r.started_at >= ? AND r.started_at < ?
      GROUP BY date
    `
      )
      .all(...scoped.args, since, until);
    const coverage = lookupStatus(db, scope);
    const someIndexed = coverage.groups.some((group) => group.indexed || group.partial);
    const complete =
      coverage.groups.length > 0 &&
      coverage.groups.every((group) => group.indexed === group.known && !group.paused) &&
      !coverage.extra_gaps &&
      !coverage.unknown_dates;
    const series = Array.from({ length: 14 }, (_, index) => {
      const date = new Date(start.valueOf() + index * 86_400_000).toISOString().slice(0, 10);
      return {
        date,
        human_inputs: someIndexed
          ? (prompts.find((row) => row.date === date)?.n ?? (complete ? 0 : null))
          : null,
        recorded_runs: runs.find((row) => row.date === date)?.n ?? 0,
      };
    });
    return { series, coverage, complete };
  }

  return {
    start,
    notify,
    control,
    preview: (action, selectedScope) => {
      const { groups, sessions, receipt } = authorizationPreview(action, selectedScope);
      return { groups, sessions, receipt };
    },
    status: (scope) => lookupStatus(db, scope),
    exclusions: () => currentExclusions(db),
    setExclusions,
    search,
    candidates,
    context,
    capture,
    identity,
    canReadStream,
    async artifactIsCurrent(stream) {
      const current = await currentFile(stream.path).catch(() => null);
      if (current?.stamp === stream.file_stamp) return true;
      repair(stream, false);
      return false;
    },
    readGeneration: () => readGeneration.get(),
    overview,
  };
}

module.exports = { createWorkMemory };
