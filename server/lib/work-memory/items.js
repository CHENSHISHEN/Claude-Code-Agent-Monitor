/**
 * @file Scoped work items, immutable transcript selections, and auditable corrections.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { createHash, randomUUID } = require("node:crypto");
const { redactText } = require("./export-redaction");
const { canReadDirectory, currentExclusions } = require("./privacy");

const STATES = new Set(["open", "active", "waiting", "review", "closed", "archived"]);
const DECISIONS = new Set(["linked", "unlinked", "rejected"]);
const MAX_REFS = 4096;
const MAX_EVIDENCE_BYTES = 16 * 1024 * 1024;

class ItemError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function fail(status, code) {
  throw new ItemError(status, code);
}

function inScope(scope, source, provider) {
  return (
    (!source || !scope.sources || scope.sources.includes(source)) &&
    (!provider || !scope.providers || scope.providers.includes(provider))
  );
}

function text(value, maximum, allowEmpty = false) {
  if (
    typeof value !== "string" ||
    value.length > maximum ||
    (!allowEmpty && !value.trim()) ||
    value.includes("\0")
  )
    fail(400, "INVALID_ITEM");
  return value.trim();
}

function names(values) {
  if (!Array.isArray(values) || values.length > 20) fail(400, "INVALID_ITEM");
  return [...new Set(values.map((value) => text(value, 120)))];
}

function fields(input, current = { objective: "", status: "open", tags: [], projects: [] }) {
  const status = input.status ?? current.status;
  if (!STATES.has(status)) fail(400, "INVALID_ITEM");
  return {
    title: text(input.title ?? current.title, 240),
    objective: text(input.objective ?? current.objective, 12000, true),
    status,
    tags: input.tags === undefined ? current.tags : names(input.tags),
    projects: input.projects === undefined ? current.projects : names(input.projects),
  };
}

function createWorkItems(db, transcripts, peekOrca = () => null) {
  const itemRow = db.prepare("SELECT * FROM wm_items WHERE id=?");
  const sessionRow = db.prepare(`
    SELECT s.*, COALESCE(e.epoch,0) AS epoch, b.session_id AS blocked
    FROM sessions s LEFT JOIN wm_session_epochs e ON e.session_id=s.id
    LEFT JOIN wm_blocked_sessions b ON b.session_id=s.id
    WHERE s.id=? AND (s.source='local' OR EXISTS (SELECT 1 FROM remote_sources r WHERE r.id=s.source))
  `);
  const links = db.prepare(`
    SELECT e.*, t.session_id, t.source, t.provider, t.epoch, t.session_started,
      t.agent_id, t.run_id, t.origin, t.occurred_at, t.id AS turn_id, g.kind, g.boundary_verified, g.incomplete, d.decision_key
    FROM wm_evidence e JOIN wm_segments g ON g.id=e.segment_id
    JOIN wm_turns t ON t.id=g.turn_id
    LEFT JOIN wm_segment_domains d ON d.segment_id=g.id WHERE e.item_id=?
    ORDER BY COALESCE(t.occurred_at,e.updated_at),e.id
  `);
  const refs = db.prepare(`
    SELECT * FROM wm_segment_refs WHERE segment_id=? AND ordinal>=? ORDER BY ordinal LIMIT ?
  `);
  const refCount = db.prepare("SELECT COUNT(*) FROM wm_segment_refs WHERE segment_id=?").pluck();
  const putEvidence = db.prepare(`
    INSERT INTO wm_evidence VALUES (?,?,?,?,?)
    ON CONFLICT(item_id,segment_id) DO UPDATE SET decision=excluded.decision,updated_at=excluded.updated_at
  `);
  const findLink = db.prepare(
    "SELECT id,decision FROM wm_evidence WHERE item_id=? AND segment_id=?"
  );
  const rejectedDomain = db.prepare(`
    SELECT 1 FROM wm_segment_domains own JOIN wm_segment_domains denied USING(decision_key)
    JOIN wm_evidence rejection ON rejection.segment_id=denied.segment_id
    WHERE own.segment_id=? AND rejection.item_id=? AND rejection.decision='rejected' LIMIT 1
  `);
  const overlapsDecision = db.prepare(`
    SELECT 1 FROM wm_segments proposed JOIN wm_turns pt ON pt.id=proposed.turn_id
    JOIN wm_segment_refs pr ON pr.segment_id=proposed.id
    JOIN wm_turns t ON t.session_id=pt.session_id AND t.source=pt.source AND t.provider=pt.provider
      AND t.epoch=pt.epoch AND t.session_started=pt.session_started
      AND t.agent_id=pt.agent_id AND t.run_id=pt.run_id
    JOIN wm_segments g ON g.turn_id=t.id
    JOIN wm_segment_refs r ON r.segment_id=g.id AND r.message_id=pr.message_id
    JOIN wm_evidence e ON e.segment_id=g.id
    WHERE proposed.id=? AND (
      (e.item_id=? AND e.decision IN ('rejected','unlinked')) OR
      (e.item_id<>? AND e.decision='linked')
    ) AND (pr.start_offset IS NULL OR r.start_offset IS NULL OR
      (pr.start_offset<r.end_offset AND r.start_offset<pr.end_offset))
    LIMIT 1
  `);
  const enforceRejections = db.prepare(`
    UPDATE wm_evidence AS linked SET decision='unlinked',updated_at=?
    WHERE linked.item_id=? AND linked.decision='linked' AND EXISTS (
      SELECT 1 FROM wm_segment_domains own JOIN wm_segment_domains denied USING(decision_key)
      JOIN wm_evidence rejection ON rejection.segment_id=denied.segment_id
      WHERE own.segment_id=linked.segment_id AND rejection.item_id=linked.item_id
        AND rejection.decision='rejected'
    )
  `);
  const origin = db.prepare(`
    SELECT t.source,t.provider FROM wm_segments g JOIN wm_turns t ON t.id=g.turn_id WHERE g.id=?
  `);
  const labels = [
    [
      "tags",
      db.prepare("SELECT name FROM wm_item_tags WHERE item_id=? ORDER BY name").pluck(),
      db.prepare("DELETE FROM wm_item_tags WHERE item_id=?"),
      db.prepare("INSERT INTO wm_item_tags VALUES (?,?)"),
    ],
    [
      "projects",
      db.prepare("SELECT name FROM wm_item_projects WHERE item_id=? ORDER BY name").pluck(),
      db.prepare("DELETE FROM wm_item_projects WHERE item_id=?"),
      db.prepare("INSERT INTO wm_item_projects VALUES (?,?)"),
    ],
  ];

  function labelsFor(id) {
    return Object.fromEntries(labels.map(([key, select]) => [key, select.all(id)]));
  }

  function writeLabels(id, change) {
    for (const [key, , remove, insert] of labels) {
      remove.run(id);
      for (const value of change[key]) insert.run(id, value);
    }
  }

  function visible(row, scope) {
    return (
      row &&
      JSON.parse(row.owner_sources).every((source) => inScope(scope, source, null)) &&
      JSON.parse(row.owner_providers).every((provider) => inScope(scope, null, provider)) &&
      links.all(row.id).every((entry) => inScope(scope, entry.source, entry.provider))
    );
  }

  function present(row, scope) {
    return {
      ...row,
      ...labelsFor(row.id),
      merged_into:
        row.merged_into && visible(itemRow.get(row.merged_into), scope) ? row.merged_into : null,
    };
  }

  function requireItem(id, scope, version) {
    const row = itemRow.get(id);
    if (!visible(row, scope)) fail(404, "ITEM_NOT_FOUND");
    if (version !== undefined && row.version !== version) fail(409, "ITEM_VERSION_CONFLICT");
    return { ...row, ...labelsFor(id) };
  }

  function snapshot(row) {
    return {
      row,
      links: links.all(row.id).map(({ id, segment_id, decision, updated_at }) => ({
        id,
        segment_id,
        decision,
        updated_at,
      })),
    };
  }

  function audit(action, ids, before, now, reverse) {
    const id = randomUUID();
    db.prepare("INSERT INTO wm_overrides VALUES (?,?,?,?,?,NULL)").run(
      id,
      action,
      now,
      JSON.stringify(before),
      JSON.stringify(ids.map((key) => [key, itemRow.get(key).version]))
    );
    const attach = db.prepare("INSERT INTO wm_override_items VALUES (?,?)");
    for (const key of ids) attach.run(id, key);
    if (reverse) db.prepare("UPDATE wm_overrides SET reversed_by=? WHERE id=?").run(id, reverse);
  }

  function touch(row, change, now) {
    const next = { ...row, ...change };
    const changed = db
      .prepare(
        `
      UPDATE wm_items SET title=?,objective=?,status=?,merged_into=?,updated_at=?,version=version+1
      WHERE id=? AND version=?
    `
      )
      .run(next.title, next.objective, next.status, next.merged_into, now, row.id, row.version);
    if (!changed.changes) fail(409, "ITEM_VERSION_CONFLICT");
  }

  function createRow(input, sources, providers, now) {
    const value = fields(input);
    const id = randomUUID();
    db.prepare(
      `INSERT INTO wm_items
      (id,title,objective,status,version,created_at,updated_at,owner_source,owner_provider,owner_sources,owner_providers)
      VALUES (?,?,?,?,1,?,?,?,?,?,?)`
    ).run(
      id,
      value.title,
      value.objective,
      value.status,
      now,
      now,
      sources.length === 1 ? sources[0] : null,
      providers.length === 1 ? providers[0] : null,
      JSON.stringify([...sources].sort()),
      JSON.stringify([...providers].sort())
    );
    writeLabels(id, value);
    return id;
  }

  const create = db.transaction((scope, input) => {
    const now = new Date().toISOString();
    const id = createRow(input, scope.sources || [], scope.providers || [], now);
    audit("create", [id], [null], now);
    return present(itemRow.get(id), scope);
  }).immediate;

  const update = db.transaction((scope, id, version, input) => {
    const row = requireItem(id, scope, version);
    if (row.merged_into) fail(409, "ITEM_MERGED");
    const before = snapshot(row);
    const change = fields(input, row);
    const constrainedEdit = (group, owner) => group && !JSON.parse(owner).length;
    if (
      (constrainedEdit(scope.sources, row.owner_sources) ||
        constrainedEdit(scope.providers, row.owner_providers)) &&
      ["title", "objective", "tags", "projects"].some(
        (key) => JSON.stringify(change[key]) !== JSON.stringify(row[key])
      )
    )
      fail(409, "ITEM_SCOPE_CONFLICT");
    const now = new Date().toISOString();
    touch(row, change, now);
    writeLabels(id, change);
    audit("update", [id], [before], now);
    return present(itemRow.get(id), scope);
  }).immediate;

  function list(scope, filters) {
    const rows = db
      .prepare(
        `
      SELECT w.* FROM wm_items w
      WHERE (@sources='null' OR NOT EXISTS (SELECT 1 FROM json_each(w.owner_sources) WHERE value NOT IN (SELECT value FROM json_each(@sources))))
        AND (@providers='null' OR NOT EXISTS (SELECT 1 FROM json_each(w.owner_providers) WHERE value NOT IN (SELECT value FROM json_each(@providers))))
        AND NOT EXISTS (
          SELECT 1 FROM wm_evidence e JOIN wm_segments g ON g.id=e.segment_id JOIN wm_turns t ON t.id=g.turn_id
          WHERE e.item_id=w.id AND (
            (@sources <> 'null' AND t.source NOT IN (SELECT value FROM json_each(@sources)))
            OR (@providers <> 'null' AND t.provider NOT IN (SELECT value FROM json_each(@providers)))
          )
        )
        AND ((@status IS NULL AND w.status <> 'archived') OR w.status=@status)
        AND (@tag IS NULL OR EXISTS (SELECT 1 FROM wm_item_tags WHERE item_id=w.id AND name=@tag))
        AND (@project IS NULL OR EXISTS (SELECT 1 FROM wm_item_projects WHERE item_id=w.id AND name=@project))
        AND (@q IS NULL OR instr(lower(w.title || ' ' || w.objective),lower(@q)) > 0)
        AND (@recent IS NULL OR w.updated_at>=@recent)
        AND (@cursor IS NULL OR w.updated_at || '/' || w.id < @cursor)
      ORDER BY w.updated_at DESC,w.id DESC LIMIT 31
    `
      )
      .all({
        ...filters,
        sources: JSON.stringify(scope.sources),
        providers: JSON.stringify(scope.providers),
      });
    const page = rows.slice(0, 30);
    const last = page.at(-1);
    return {
      items: page.map((row) => present(row, scope)),
      cursor: rows.length > 30 ? last.updated_at + "/" + last.id : null,
    };
  }

  function usableSession(session, affinity, scope) {
    return (
      session &&
      !session.blocked &&
      inScope(scope, session.source, session.provider) &&
      canReadDirectory(session.cwd, currentExclusions(db)) &&
      (!affinity ||
        (session.source === affinity.source &&
          session.provider === affinity.provider &&
          session.epoch === affinity.epoch &&
          session.started_at === affinity.session_started))
    );
  }

  function insertSegment(session, anchor, capture) {
    const stream = capture.stream;
    const opening = capture.opening;
    const key = [
      session.id,
      session.source,
      session.provider,
      session.epoch,
      session.started_at,
      stream.agent_id,
      stream.run_id,
      opening.id,
      opening.revision,
    ];
    db.prepare("INSERT OR IGNORE INTO wm_turns VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(
      randomUUID(),
      ...key,
      opening.origin,
      opening.timestamp
    );
    const turn = db
      .prepare(
        `
      SELECT id FROM wm_turns WHERE session_id=? AND source=? AND provider=? AND epoch=?
      AND session_started=? AND agent_id=? AND run_id=? AND opening_id=? AND opening_revision=?
    `
      )
      .pluck()
      .get(...key);
    const fingerprint = createHash("sha256").update(JSON.stringify(capture.refs)).digest("hex");
    const id = randomUUID();
    if (
      db
        .prepare(
          `INSERT OR IGNORE INTO wm_segments
          (id,turn_id,kind,fingerprint,boundary_verified,incomplete) VALUES (?,?,?,?,1,?)`
        )
        .run(id, turn, anchor.span ? "selection" : "turn", fingerprint, Number(capture.incomplete))
        .changes
    ) {
      const insert = db.prepare("INSERT INTO wm_segment_refs VALUES (?,?,?,?,?,?)");
      capture.refs.forEach((ref, i) =>
        insert.run(id, i, ref.messageId, ref.revision, ref.start, ref.end)
      );
      return id;
    }
    const existing = db
      .prepare("SELECT id FROM wm_segments WHERE turn_id=? AND fingerprint=?")
      .pluck()
      .get(turn, fingerprint);
    db.prepare("UPDATE wm_segments SET boundary_verified=1,incomplete=? WHERE id=?").run(
      Number(capture.incomplete),
      existing
    );
    return existing;
  }

  async function link(scope, id, version, anchor, analysis) {
    if (!analysis?.newItem) {
      const item = requireItem(id, scope, version);
      if (item.merged_into) fail(409, "ITEM_MERGED");
    }
    const session = sessionRow.get(anchor.sessionId);
    if (!usableSession(session, null, scope)) fail(404, "EVIDENCE_NOT_FOUND");
    const result = await transcripts.capture(session, anchor);
    if (result.status !== "ok") fail(result.status === "too_large" ? 413 : 409, result.status);
    return db
      .transaction(() => {
        if (
          !usableSession(
            sessionRow.get(anchor.sessionId),
            { ...session, session_started: session.started_at },
            scope
          )
        )
          fail(404, "EVIDENCE_NOT_FOUND");
        if (
          result.generation !== transcripts.readGeneration() ||
          !transcripts.canReadStream(result.stream, anchor.sourceIdentity)
        )
          fail(409, "verifying");
        analysis?.guard(result);
        const now = new Date().toISOString();
        const targetId = analysis?.newItem
          ? createRow(analysis.newItem, [session.source], [session.provider], now)
          : id;
        if (analysis?.newItem) audit("create", [targetId], [null], now);
        const row = requireItem(targetId, scope, analysis?.newItem ? undefined : version);
        const segment = insertSegment(session, anchor, result);
        const existing = findLink.get(targetId, segment);
        if (rejectedDomain.get(segment, targetId)) fail(409, "EXPLICIT_RESTORE_REQUIRED");
        if (analysis?.automatic && overlapsDecision.get(segment, targetId, targetId))
          fail(409, "ANALYSIS_REVIEW_REQUIRED");
        if (existing?.decision === "linked") {
          analysis?.finish(existing.id, targetId);
          return { item: present(row, scope), evidence_id: existing.id };
        }
        const before = snapshot(row);
        const evidenceId = existing?.id || randomUUID();
        putEvidence.run(evidenceId, targetId, segment, "linked", now);
        touch(row, {}, now);
        audit(analysis?.automatic ? "analysis_link" : "link", [targetId], [before], now);
        analysis?.finish(evidenceId, targetId);
        return { item: present(itemRow.get(targetId), scope), evidence_id: evidenceId };
      })
      .immediate();
  }

  function chosen(id, ids) {
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 250 ||
      ids.some((id) => typeof id !== "string")
    )
      fail(400, "INVALID_EVIDENCE");
    const wanted = new Set(ids);
    const selected = links.all(id).filter((row) => wanted.has(row.id));
    if (selected.length !== wanted.size) fail(404, "EVIDENCE_NOT_FOUND");
    return selected;
  }

  const decide = db.transaction((scope, id, version, input) => {
    const row = requireItem(id, scope, version);
    if (!DECISIONS.has(input.decision)) fail(400, "INVALID_EVIDENCE");
    if (row.merged_into) fail(409, "ITEM_MERGED");
    const selected = chosen(id, input.ids);
    const restoredDomains = new Set(
      selected.filter((entry) => entry.decision === "rejected").map((entry) => entry.decision_key)
    );
    if (input.decision === "unlinked" && restoredDomains.size)
      fail(409, "EXPLICIT_RESTORE_REQUIRED");
    if (
      input.decision === "linked" &&
      selected.some(
        (entry) =>
          rejectedDomain.get(entry.segment_id, id) && !restoredDomains.has(entry.decision_key)
      )
    )
      fail(409, "EXPLICIT_RESTORE_REQUIRED");
    if (
      input.decision !== "rejected" &&
      selected.every((entry) => entry.decision === input.decision)
    )
      return present(row, scope);
    const now = new Date().toISOString();
    const before = snapshot(row);
    if (input.decision === "linked" && restoredDomains.size) {
      for (const sibling of links.all(id)) {
        if (sibling.decision === "rejected" && restoredDomains.has(sibling.decision_key))
          putEvidence.run(sibling.id, id, sibling.segment_id, "unlinked", now);
      }
    }
    for (const entry of selected)
      putEvidence.run(entry.id, id, entry.segment_id, input.decision, now);
    if (input.decision === "rejected") enforceRejections.run(now, id);
    touch(row, {}, now);
    audit(input.decision, [id], [before], now);
    return present(itemRow.get(id), scope);
  }).immediate;

  function transfer(selected, from, to, now) {
    for (const entry of selected) {
      const previous = findLink.get(to, entry.segment_id);
      if (
        !previous ||
        previous.decision === "unlinked" ||
        (previous.decision !== "rejected" && entry.decision === "rejected")
      )
        putEvidence.run(previous?.id || randomUUID(), to, entry.segment_id, entry.decision, now);
      if (entry.decision === "linked")
        putEvidence.run(entry.id, from, entry.segment_id, "unlinked", now);
    }
  }

  const split = db.transaction((scope, id, version, input) => {
    const row = requireItem(id, scope, version);
    if (row.status === "archived") fail(409, "ITEM_ARCHIVED");
    const selected = chosen(id, input.ids);
    if (selected.some((entry) => entry.decision !== "linked")) fail(400, "INVALID_EVIDENCE");
    const now = new Date().toISOString();
    const before = snapshot(row);
    const target = createRow(
      { title: input.title, projects: row.projects, tags: row.tags },
      JSON.parse(row.owner_sources),
      JSON.parse(row.owner_providers),
      now
    );
    transfer(selected, id, target, now);
    touch(row, {}, now);
    audit("split", [id, target], [before, null], now);
    return { item: present(itemRow.get(id), scope), target: present(itemRow.get(target), scope) };
  }).immediate;

  const merge = db.transaction((scope, id, version, input) => {
    if (id === input.target_id) fail(400, "INVALID_ITEM");
    const row = requireItem(id, scope, version);
    const target = requireItem(input.target_id, scope, input.target_version);
    if (row.status === "archived" || target.status === "archived") fail(409, "ITEM_ARCHIVED");
    if (
      row.owner_sources !== target.owner_sources ||
      row.owner_providers !== target.owner_providers
    )
      fail(409, "ITEM_SCOPE_CONFLICT");
    const now = new Date().toISOString();
    const before = [snapshot(row), snapshot(target)];
    transfer(
      links.all(id).filter((entry) => entry.decision !== "unlinked"),
      id,
      target.id,
      now
    );
    enforceRejections.run(now, target.id);
    writeLabels(target.id, {
      tags: [...new Set([...target.tags, ...row.tags])],
      projects: [...new Set([...target.projects, ...row.projects])],
    });
    touch(row, { status: "archived", merged_into: target.id }, now);
    touch(target, {}, now);
    audit("merge", [id, target.id], before, now);
    return {
      item: present(itemRow.get(id), scope),
      target: present(itemRow.get(target.id), scope),
    };
  }).immediate;

  const move = db.transaction((scope, id, version, input) => {
    if (id === input.target_id) fail(400, "INVALID_ITEM");
    const row = requireItem(id, scope, version);
    const target = requireItem(input.target_id, scope, input.target_version);
    if (row.status === "archived" || target.status === "archived") fail(409, "ITEM_ARCHIVED");
    const selected = chosen(id, input.ids);
    if (selected.some((entry) => entry.decision !== "linked")) fail(400, "INVALID_EVIDENCE");
    if (selected.some((entry) => rejectedDomain.get(entry.segment_id, target.id)))
      fail(409, "EXPLICIT_RESTORE_REQUIRED");
    const now = new Date().toISOString();
    const before = [snapshot(row), snapshot(target)];
    transfer(selected, id, target.id, now);
    touch(row, {}, now);
    touch(target, {}, now);
    audit("move", [id, target.id], before, now);
    return {
      item: present(itemRow.get(id), scope),
      target: present(itemRow.get(target.id), scope),
    };
  }).immediate;

  const undo = db.transaction((scope, id, version, changeId) => {
    requireItem(id, scope, version);
    const event = db
      .prepare(
        `
      SELECT o.* FROM wm_overrides o JOIN wm_override_items m ON m.override_id=o.id
      WHERE o.id=? AND m.item_id=?
    `
      )
      .get(changeId, id);
    if (!event || event.reversed_by || event.action === "undo") fail(409, "UNDO_CONFLICT");
    const current = JSON.parse(event.after_versions).map(([key, expected]) =>
      requireItem(key, scope, expected)
    );
    const restore = JSON.parse(event.before_state);
    const now = new Date().toISOString();
    const before = current.map(snapshot);
    current.forEach((row, index) => {
      const prior = restore[index];
      if (
        prior?.links.some((entry) => {
          const owner = origin.get(entry.segment_id);
          return !owner || !inScope(scope, owner.source, owner.provider);
        })
      )
        fail(404, "ITEM_NOT_FOUND");
      touch(row, prior?.row || { status: "archived", merged_into: null }, now);
      if (prior) writeLabels(row.id, prior.row);
      db.prepare("DELETE FROM wm_evidence WHERE item_id=?").run(row.id);
      for (const entry of prior?.links || [])
        putEvidence.run(entry.id, row.id, entry.segment_id, entry.decision, entry.updated_at);
      enforceRejections.run(now, row.id);
    });
    audit(
      "undo",
      current.map((row) => row.id),
      before,
      now,
      event.id
    );
    return present(itemRow.get(id), scope);
  }).immediate;

  function provenance(session, entry) {
    let data;
    try {
      data = JSON.parse(session.metadata || "{}") || {};
    } catch {
      data = {};
    }
    const safe = (value) =>
      typeof value === "string" && /^[\w.:-]{1,160}$/u.test(value) ? value : null;
    const snapshot = session.source === "local" ? peekOrca() : null;
    const known = [];
    for (const task of snapshot?.tasks || []) {
      for (const attempt of task.attempts) {
        if (attempt.sessionId !== session.id || attempt.provider !== session.provider) continue;
        const ids = {
          task_id: safe(task.id),
          dispatch_id: safe(attempt.id),
          run_id: safe(task.runId),
        };
        if (!ids.task_id || !ids.dispatch_id || !ids.run_id) continue;
        if (safe(data.dispatch_id) && ids.dispatch_id !== data.dispatch_id) continue;
        known.push(ids);
      }
    }
    const exact = [...new Map(known.map((value) => [JSON.stringify(value), value])).values()];
    const agents = db
      .prepare(
        `
      SELECT a.parent_agent_id FROM agents a LEFT JOIN agents p ON p.id=a.parent_agent_id AND p.session_id=a.session_id
      WHERE a.session_id=? AND (a.parent_agent_id IS NULL OR p.id IS NOT NULL)
        AND ((a.id=? AND (?='' OR a.workflow_run_id=?)) OR (?='main' AND a.type='main'))
      LIMIT 2
    `
      )
      .all(session.id, entry.agent_id, entry.run_id, entry.run_id, entry.agent_id);
    return {
      origin: entry.origin === "agent" ? "unknown" : entry.origin,
      agent_id: entry.agent_id,
      run_id: entry.run_id || null,
      parent_agent_id: agents.length === 1 ? agents[0].parent_agent_id : null,
      orca_task_id: safe(data.orca_task_id) ?? (exact.length === 1 ? exact[0].task_id : null),
      orca_dispatch_id:
        safe(data.dispatch_id) ?? (exact.length === 1 ? exact[0].dispatch_id : null),
      orca_attempts: exact,
      bot_template_id: entry.origin === "bot" ? safe(data.bot_template_id) : null,
      bot_run_id: entry.origin === "bot" ? safe(data.bot_run_id) : null,
    };
  }

  async function evidence(scope, entry, mode, budget, readStreams, refOffset, refLimit) {
    const opaque = { id: entry.id, decision: entry.decision, status: "unavailable" };
    const session = sessionRow.get(entry.session_id);
    if (entry.decision === "unlinked" || !usableSession(session, entry, scope)) return opaque;
    if (entry.decision === "rejected") return { ...opaque, status: "rejected" };
    if (entry.kind === "turn" && !entry.boundary_verified)
      return { ...opaque, status: "incomplete" };
    const sourceIdentity = transcripts.identity(session, entry.agent_id, entry.run_id);
    const selected = refs.all(entry.segment_id, refOffset, refLimit + 1);
    const nextRef = selected.length > refLimit ? refOffset + refLimit : null;
    if (nextRef !== null) selected.pop();
    const messages = [];
    let first;
    for (const ref of selected) {
      const span = ref.start_offset === null ? null : [ref.start_offset, ref.end_offset];
      const resolved = await transcripts.context(session, {
        messageId: ref.message_id,
        version: ref.revision,
        sourceIdentity,
        agentId: entry.agent_id,
        runId: entry.run_id,
        before: 0,
        after: 0,
        span,
      });
      if (resolved.status !== "ok") return { ...opaque, status: resolved.status };
      const streamKey = JSON.stringify([
        resolved.stream.id,
        resolved.stream.generation,
        resolved.stream.file_stamp,
      ]);
      readStreams.set(streamKey, [resolved.stream, sourceIdentity]);
      const message = resolved.messages[0];
      if (!message || message.message_id !== ref.message_id)
        return { ...opaque, status: "ambiguous" };
      const location = {
        session_id: session.id,
        message_id: ref.message_id,
        revision: ref.revision,
        source_identity: sourceIdentity,
        agent_id: entry.agent_id,
        run_id: entry.run_id,
        start: ref.start_offset,
        end: ref.end_offset,
      };
      first ||= location;
      if (
        mode === "all" ||
        (message.role === "user" && message.origin === "human") ||
        (mode === "handoff" && message.role === "assistant")
      ) {
        const selectedText = span ? message.text.slice(...span) : message.text;
        const filtered = budget.bodyStats
          ? redactText(message.text, budget.bodyStats, span)
          : selectedText;
        budget.bytes += Buffer.byteLength(
          budget.preview ? selectedText.slice(0, 4096) : selectedText
        );
        if (budget.bytes > MAX_EVIDENCE_BYTES) fail(413, "EVIDENCE_TOO_LARGE");
        messages.push({
          ...location,
          role: message.role,
          origin: message.origin,
          timestamp: message.timestamp,
          text: budget.preview
            ? selectedText.slice(0, 4096)
            : budget.original
              ? selectedText
              : filtered,
        });
      }
    }
    if (!usableSession(sessionRow.get(entry.session_id), entry, scope)) return opaque;
    return {
      ...opaque,
      status: "ok",
      kind: entry.kind,
      incomplete: Boolean(entry.incomplete),
      next_ref: nextRef,
      turn_id: entry.turn_id,
      occurred_at: entry.occurred_at,
      source: entry.source,
      provider: entry.provider,
      location: first,
      provenance: provenance(session, entry),
      messages,
    };
  }

  async function detail(
    scope,
    id,
    { offset = 0, exportMode, evidenceId, refOffset = 0, bodyStats, original } = {}
  ) {
    const item = requireItem(id, scope);
    const entries = links.all(id);
    const page = exportMode
      ? entries.filter((entry) => entry.decision === "linked")
      : evidenceId
        ? entries.filter((entry) => entry.id === evidenceId)
        : entries.slice(offset, offset + 15);
    if (evidenceId && !page.length) fail(404, "EVIDENCE_NOT_FOUND");
    if (
      exportMode &&
      page.reduce((total, entry) => total + refCount.get(entry.segment_id), 0) > MAX_REFS
    )
      fail(413, "EVIDENCE_TOO_LARGE");
    const timeline = [];
    const budget = { bytes: 0, bodyStats, original, preview: !exportMode && !evidenceId };
    const generation = transcripts.readGeneration();
    const readStreams = new Map();
    for (const entry of page)
      timeline.push(
        await evidence(
          scope,
          entry,
          exportMode || "all",
          budget,
          readStreams,
          refOffset,
          exportMode ? MAX_REFS : evidenceId ? 12 : 4
        )
      );
    const streams = [...readStreams.values()];
    if (
      exportMode &&
      (
        await Promise.all(streams.map(([stream]) => transcripts.artifactIsCurrent(stream)))
      ).includes(false)
    )
      fail(409, "EVIDENCE_CHANGED");
    if (
      generation !== transcripts.readGeneration() ||
      streams.some(([stream, token]) => !transcripts.canReadStream(stream, token))
    )
      fail(409, "EVIDENCE_CHANGED");
    const current = requireItem(id, scope, item.version);
    const history = exportMode
      ? []
      : db
          .prepare(
            `
      SELECT o.id,o.action,o.created_at,o.reversed_by FROM wm_overrides o
      JOIN wm_override_items m ON m.override_id=o.id WHERE m.item_id=?
      ORDER BY o.created_at DESC,o.rowid DESC LIMIT 50
    `
          )
          .all(id);
    return {
      item: present(current, scope),
      timeline: timeline.map((result, i) =>
        result.status === "ok" && !usableSession(sessionRow.get(page[i].session_id), page[i], scope)
          ? { id: result.id, decision: result.decision, status: "unavailable" }
          : result
      ),
      history,
      next:
        !exportMode && !evidenceId && offset + page.length < entries.length
          ? offset + page.length
          : null,
    };
  }

  return {
    create,
    update,
    list,
    link,
    decide,
    split,
    merge,
    move,
    undo,
    detail,
    analysisItem(scope, id) {
      const row = itemRow.get(id);
      return visible(row, scope) && row.status !== "archived" && !row.merged_into
        ? present(row, scope)
        : null;
    },
  };
}

module.exports = { createWorkItems, ItemError, STATES };
