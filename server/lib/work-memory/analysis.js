/**
 * @file Scoped, resumable Work Memory analysis and review queue.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { createHash, randomUUID } = require("node:crypto");
const { ItemError } = require("./items");
const { redactText } = require("./export-redaction");
const { canReadDirectory, currentExclusions } = require("./privacy");
const policy = require("./analysis-policy");
const {
  MODELS,
  VERSION,
  tokens,
  targets,
  isContinuation,
  unresolvedIntents,
  projectRequirements,
  matchesProject,
  score,
  safeText,
  localModel,
  validateOutput,
  canAutoLink,
} = policy;

const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 3;
const MAX_MODEL_MS = 5000;
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const day = (now) => new Date(now).toISOString().slice(0, 10);
const stamp = (stream) => stream.generation + ":" + stream.line + ":" + stream.file_stamp;
const canonicalScope = (scope) => ({
  sources: scope.sources ? [...scope.sources].sort() : null,
  providers: scope.providers ? [...scope.providers].sort() : null,
});
const includes = (scope, w) =>
  (!scope.sources || scope.sources.includes(w.source)) &&
  (!scope.providers || scope.providers.includes(w.provider));
const scopeOf = (settings) => canonicalScope(JSON.parse(settings.scope));
const fail = (code, status = 409) => {
  throw new ItemError(status, code);
};

function createAnalysis(
  db,
  transcripts,
  items,
  { adapter = localModel, clock = Date.now, modelTimeout = MAX_MODEL_MS, vectorCandidates } = {}
) {
  const settingsRow = db.prepare("SELECT * FROM wm_ai_settings WHERE id=1");
  const checkpoint = db.prepare("SELECT * FROM wm_ai_checkpoint WHERE stream_id=?");
  const streamRow = db.prepare(`
    SELECT w.*,s.cwd,s.metadata,s.started_at,e.paused AS index_paused,COALESCE(ep.epoch,0) AS epoch
    FROM wm_streams w JOIN sessions s ON s.id=w.session_id AND s.source=w.source AND s.provider=w.provider
    LEFT JOIN wm_session_epochs ep ON ep.session_id=s.id
    JOIN wm_enrollment e ON e.source=w.source AND e.provider=w.provider
    JOIN wm_ai_grants g ON g.source=w.source AND g.provider=w.provider
    WHERE w.id=? AND (COALESCE(ep.epoch,0)=0 OR EXISTS(
      SELECT 1 FROM wm_ai_session_grants a WHERE a.session_id=w.session_id AND a.epoch=ep.epoch
    )) AND NOT EXISTS(SELECT 1 FROM wm_blocked_sessions b WHERE b.session_id=w.session_id)
  `);
  const eligibleStreams = db.prepare(`
    SELECT w.*, s.cwd,COALESCE(ep.epoch,0) AS epoch,s.started_at,e.paused
    FROM wm_streams w JOIN sessions s ON s.id=w.session_id AND s.source=w.source AND s.provider=w.provider
    LEFT JOIN wm_session_epochs ep ON ep.session_id=s.id
    JOIN wm_enrollment e ON e.source=w.source AND e.provider=w.provider
    WHERE NOT EXISTS(SELECT 1 FROM wm_blocked_sessions b WHERE b.session_id=w.session_id)
    ORDER BY w.id
  `);
  const grant = db.prepare("INSERT OR IGNORE INTO wm_ai_grants VALUES(?,?)");
  const putDirty = db.prepare(`
    INSERT INTO wm_ai_dirty(stream_id,token) VALUES(?,?)
    ON CONFLICT(stream_id) DO UPDATE SET token=excluded.token, scan_line=NULL, scan_generation=NULL
    WHERE wm_ai_dirty.token<>excluded.token
  `);
  const boundaries = db.prepare(`
    SELECT b.line,r.uid,r.revision,r.body FROM wm_turn_boundaries b JOIN wm_records r
    ON r.stream_id=b.stream_id AND r.generation=b.generation AND r.line=b.line
    WHERE b.stream_id=? AND b.generation=? AND b.kind='opening' AND b.line>? ORDER BY b.line LIMIT ?
  `);
  const priorOpening = db.prepare(`
    SELECT b.line,r.uid,r.revision FROM wm_turn_boundaries b JOIN wm_records r
    ON r.stream_id=b.stream_id AND r.generation=b.generation AND r.line=b.line
    WHERE b.stream_id=? AND b.generation=? AND b.kind='opening' AND b.line<? ORDER BY b.line DESC LIMIT 1
  `);
  const nextBoundary = db.prepare(`
    SELECT line,kind,known_end FROM wm_turn_boundaries WHERE stream_id=? AND generation=? AND line>?
    ORDER BY line LIMIT 1
  `);
  const refs = db.prepare(`
    SELECT uid,revision,role,origin,line FROM wm_records WHERE stream_id=? AND generation=?
    AND line>=? AND line<? ORDER BY line LIMIT 1025
  `);
  const openingById = db.prepare(`
    SELECT r.line FROM wm_records r JOIN wm_turn_boundaries b
    ON b.stream_id=r.stream_id AND b.generation=r.generation AND b.line=r.line AND b.kind='opening'
    WHERE r.stream_id=? AND r.generation=? AND r.uid=? AND r.revision=? LIMIT 2
  `);
  const jobRow = db.prepare("SELECT * FROM wm_ai_jobs WHERE id=?");
  const reviewRow = db.prepare("SELECT * FROM wm_ai_review WHERE id=?");
  const decisionsFor = db.prepare(
    "SELECT target FROM wm_ai_override WHERE source_identity=? AND opening=?"
  );
  function humanDecision(sourceIdentity, opening, span) {
    return decisionsFor.all(sourceIdentity, opening).some(({ target }) => {
      if (target === "turn" || !span) return true;
      const [start, end] = target.split(":").map(Number);
      return start < span[1] && span[0] < end;
    });
  }
  const decided = (job) =>
    humanDecision(
      job.source_identity,
      job.opening,
      job.start_offset === null ? null : [job.start_offset, job.end_offset]
    );
  const activeReview = db.prepare(`
    SELECT 1 FROM wm_ai_review r JOIN wm_ai_jobs j ON j.id=r.id
    WHERE r.state='pending' AND j.source_identity=? AND j.opening=?
      AND (j.start_offset IS NULL OR ? IS NULL OR (j.start_offset<? AND ?<j.end_offset))
    LIMIT 1
  `);
  const pendingFor = (job) =>
    activeReview.get(
      job.source_identity,
      job.opening,
      job.start_offset,
      job.end_offset,
      job.start_offset
    );
  const previouslyPending = db.prepare(`
    SELECT 1 FROM wm_ai_review r JOIN wm_ai_jobs j ON j.id=r.id
    WHERE r.state='withdrawn' AND j.source_identity=? AND j.opening=?
      AND (j.start_offset IS NULL OR ? IS NULL OR (j.start_offset<? AND ?<j.end_offset))
    LIMIT 1
  `);
  const needsReview = (job) =>
    previouslyPending.get(
      job.source_identity,
      job.opening,
      job.start_offset,
      job.end_offset,
      job.start_offset
    );
  const withdrawCompeting = db.prepare(`
    UPDATE wm_ai_review SET state='withdrawn',version=version+1
    WHERE state='pending' AND id<>? AND id IN(
      SELECT j.id FROM wm_ai_jobs j WHERE j.source_identity=? AND j.opening=?
        AND (j.start_offset IS NULL OR ? IS NULL OR (j.start_offset<? AND ?<j.end_offset))
    )
  `);
  const suppression = db.prepare(
    "SELECT 1 FROM wm_ai_override WHERE source_identity=? AND opening=? AND target=?"
  );
  const auditRow = db.prepare("INSERT INTO wm_ai_audit(at,action,subject,scope) VALUES(?,?,?,?)");
  const todayCalls = db.prepare("SELECT calls FROM wm_ai_calls WHERE day=?").pluck();
  let active = false;
  let timer;

  function preview(scope) {
    const selected = canonicalScope(scope);
    const exclusions = currentExclusions(db);
    const rows = eligibleStreams
      .all()
      .filter((w) => includes(selected, w) && !w.paused && canReadDirectory(w.cwd, exclusions));
    const groups = new Map();
    for (const row of rows) {
      const key = JSON.stringify([row.source, row.provider]);
      if (!groups.has(key))
        groups.set(key, {
          source: row.source,
          provider: row.provider,
          sessions: new Set(),
          indexed: 0,
        });
      const group = groups.get(key);
      group.sessions.add(row.session_id);
      if (row.state === "ready" || row.state === "partial") group.indexed++;
    }
    return {
      groups: [...groups.values()].map((group) => ({ ...group, sessions: group.sessions.size })),
      sessions: new Set(rows.map((row) => row.session_id)).size,
      scope: selected,
      external: false,
      receipt: digest([
        selected,
        rows.map((w) => [w.session_id, w.source, w.provider, w.epoch, w.started_at]),
        exclusions,
      ]),
    };
  }

  const configure = db.transaction((scope, input) => {
    if (input?.confirm !== true) fail("ANALYSIS_INVALID_SETTINGS", 400);
    const expected = preview(scope);
    if (input.receipt !== expected.receipt) fail("ANALYSIS_SCOPE_CHANGED");
    if (
      !MODELS.includes(input.model) ||
      !Number.isInteger(input.daily_limit) ||
      input.daily_limit < 1 ||
      input.daily_limit > 5000 ||
      !Number.isInteger(input.batch_limit) ||
      input.batch_limit < 1 ||
      input.batch_limit > 100
    )
      fail("ANALYSIS_INVALID_SETTINGS", 400);
    const previous = settingsRow.get();
    if (previous.state === "running") fail("ANALYSIS_ALREADY_RUNNING");
    if (previous.state === "off") {
      db.prepare("DELETE FROM wm_ai_item_fts").run();
      db.prepare(
        "INSERT INTO wm_ai_item_fts SELECT id,title || ' ' || objective FROM wm_items"
      ).run();
    }
    if (previous.model !== input.model) {
      db.prepare("DELETE FROM wm_ai_checkpoint").run();
      db.prepare("UPDATE wm_ai_dirty SET scan_line=NULL,scan_generation=NULL").run();
    }
    db.prepare("DELETE FROM wm_ai_grants").run();
    db.prepare("DELETE FROM wm_ai_session_grants").run();
    const approve = db.prepare("INSERT OR REPLACE INTO wm_ai_session_grants VALUES(?,?)");
    const exclusions = currentExclusions(db);
    for (const row of eligibleStreams.all())
      if (includes(expected.scope, row) && !row.paused && canReadDirectory(row.cwd, exclusions))
        approve.run(row.session_id, row.epoch);
    for (const group of expected.groups) grant.run(group.source, group.provider);
    db.prepare(
      `UPDATE wm_ai_settings SET state='running',model=?,scope=?,daily_limit=?,batch_limit=?,
      revision=revision+1,mode='initial',review_cursor='' WHERE id=1`
    ).run(input.model, JSON.stringify(expected.scope), input.daily_limit, input.batch_limit);
    for (const row of eligibleStreams.all())
      if (includes(expected.scope, row) && streamRow.get(row.id)) putDirty.run(row.id, stamp(row));
    auditRow.run(
      new Date(clock()).toISOString(),
      "authorize",
      null,
      JSON.stringify(expected.scope)
    );
    return status(scope);
  }).immediate;

  function allowedStream(id, scope) {
    const stream = streamRow.get(id);
    return stream && includes(scope, stream) && canReadDirectory(stream.cwd, currentExclusions(db))
      ? stream
      : null;
  }

  function envelope(stream, line) {
    const end = nextBoundary.get(stream.id, stream.generation, line);
    const rows = refs.all(stream.id, stream.generation, line, end?.line ?? Number.MAX_SAFE_INTEGER);
    const predecessor = priorOpening.get(stream.id, stream.generation, line);
    const between = predecessor
      ? refs.all(stream.id, stream.generation, predecessor.line, line)
      : [];
    const adjacent =
      predecessor &&
      between.length === line - predecessor.line &&
      between.every((row, index) => row.line === predecessor.line + index) &&
      nextBoundary.get(stream.id, stream.generation, predecessor.line)?.line === line;
    const prior = adjacent ? predecessor : null;
    const previous = prior ? between : [];
    const complete = end
      ? end.kind === "opening" || Boolean(end.known_end)
      : stream.state === "ready";
    return { rows, prior, complete, fingerprint: digest([VERSION, rows, previous, complete]) };
  }

  function eligibleForAnalysis(stream) {
    return (
      stream?.has_boundaries &&
      !stream.index_paused &&
      stream.published === stream.generation &&
      ["ready", "partial"].includes(stream.state)
    );
  }

  function enqueue(stream, row, token, fingerprint, model, spans) {
    for (const span of spans) {
      const target = span?.join(":") ?? "turn";
      if (
        humanDecision(token, row.uid, span) ||
        activeReview.get(token, row.uid, span?.[0] ?? null, span?.[1] ?? null, span?.[0] ?? null)
      )
        continue;
      const id = digest([token, row.uid, fingerprint, model, VERSION, target]);
      db.prepare(
        `INSERT OR IGNORE INTO wm_ai_jobs
          (id,stream_id,opening,message_revision,source_identity,fingerprint,model,mode,state,target,start_offset,end_offset,ordinal,ready_at)
          VALUES(?,?,?,?,?,?,?,?,'queued',?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET state='queued',ready_at=excluded.ready_at
          WHERE wm_ai_jobs.state='obsolete' AND wm_ai_jobs.attempts<3`
      ).run(
        id,
        stream.id,
        row.uid,
        row.revision,
        token,
        fingerprint,
        model,
        VERSION,
        target,
        span?.[0] ?? null,
        span?.[1] ?? null,
        row.line,
        clock() + 350
      );
    }
  }

  function discoverOne(conf, limit) {
    const selected = scopeOf(conf);
    const dirty = db
      .prepare(
        `SELECT d.* FROM wm_ai_dirty d JOIN wm_streams w ON w.id=d.stream_id
      JOIN wm_ai_grants g ON g.source=w.source AND g.provider=w.provider
      JOIN wm_enrollment e ON e.source=w.source AND e.provider=w.provider AND e.paused=0
      WHERE w.published=w.generation AND w.state IN ('ready','partial') ORDER BY d.stream_id LIMIT 1`
      )
      .get();
    if (!dirty) return false;
    const stream = allowedStream(dirty.stream_id, selected);
    if (!eligibleForAnalysis(stream)) {
      db.prepare("DELETE FROM wm_ai_dirty WHERE stream_id=?").run(dirty.stream_id);
      return true;
    }
    const cp = checkpoint.get(stream.id);
    const lower =
      dirty.scan_line ??
      (cp?.generation === stream.generation
        ? (priorOpening.get(stream.id, stream.generation, cp.line + 1)?.line ?? 1) - 1
        : 0);
    const openings = boundaries.all(stream.id, stream.generation, lower, limit + 1);
    const token = transcripts.identity(
      { ...stream, id: stream.session_id },
      stream.agent_id,
      stream.run_id
    );
    for (const row of openings.slice(0, limit)) {
      const capture = envelope(stream, row.line);
      if (capture.rows.length > 1024) continue;
      db.prepare(
        `UPDATE wm_ai_review SET state='withdrawn',version=version+1
        WHERE state='pending' AND id IN (SELECT id FROM wm_ai_jobs WHERE stream_id=? AND opening=?
          AND (message_revision<>? OR (mode=? AND fingerprint<>?)))`
      ).run(stream.id, row.uid, row.revision, VERSION, capture.fingerprint);
      // Revalidate a legacy pending entry only if its anchor and scope still match.
      db.prepare(
        `UPDATE wm_ai_jobs SET fingerprint=? WHERE source_identity=? AND opening=?
        AND message_revision=? AND mode<>? AND id IN(SELECT id FROM wm_ai_review WHERE state='pending')`
      ).run(capture.fingerprint, token, row.uid, row.revision, VERSION);
      enqueue(stream, row, token, capture.fingerprint, conf.model, targets(row.body));
    }
    if (openings.length > limit) {
      db.prepare("UPDATE wm_ai_dirty SET scan_line=?,scan_generation=? WHERE stream_id=?").run(
        openings[limit - 1].line,
        stream.generation,
        stream.id
      );
    } else {
      db.prepare(
        `INSERT INTO wm_ai_checkpoint VALUES(?,?,?,?) ON CONFLICT(stream_id)
        DO UPDATE SET generation=excluded.generation,line=excluded.line,token=excluded.token`
      ).run(stream.id, stream.generation, stream.line, stamp(stream));
      db.prepare("DELETE FROM wm_ai_dirty WHERE stream_id=? AND token=?").run(
        stream.id,
        dirty.token
      );
    }
    return true;
  }

  const claim = db.transaction(() => {
    const conf = settingsRow.get();
    if (conf.state !== "running") return null;
    discoverOne(conf, conf.batch_limit);
    const now = clock();
    db.prepare(
      "UPDATE wm_ai_jobs SET state='failed',error='RETRY_LIMIT',lease_id=NULL WHERE (state IN ('queued','retry') OR (state='running' AND lease_until<=?)) AND attempts>=?"
    ).run(now, MAX_ATTEMPTS);
    // One adapter call for this database. Multiple dashboard processes share this lease gate.
    if (
      db
        .prepare("SELECT 1 FROM wm_ai_jobs WHERE state='running' AND lease_until>? LIMIT 1")
        .get(now)
    )
      return null;
    const job = db
      .prepare(
        `SELECT j.* FROM wm_ai_jobs j JOIN wm_streams w ON w.id=j.stream_id
      JOIN wm_ai_grants g ON g.source=w.source AND g.provider=w.provider
      JOIN wm_enrollment e ON e.source=w.source AND e.provider=w.provider AND e.paused=0
      WHERE j.model=? AND j.mode=? AND j.attempts<? AND
      ((j.state IN ('queued','retry') AND j.ready_at<=?) OR (j.state='running' AND j.lease_until<=?))
      ORDER BY j.ready_at,j.stream_id,j.ordinal,j.id LIMIT 1`
      )
      .get(conf.model, VERSION, MAX_ATTEMPTS, now, now);
    if (!job || (todayCalls.get(day(now)) || 0) >= conf.daily_limit) return null;
    const lease = randomUUID();
    db.prepare("UPDATE wm_ai_jobs SET state='running',lease_id=?,lease_until=? WHERE id=?").run(
      lease,
      now + LEASE_MS,
      job.id
    );
    return { ...job, lease_id: lease, config_revision: conf.revision, scope: scopeOf(conf) };
  }).immediate;

  function current(job) {
    if (!job.stream_id) return null;
    const stream = allowedStream(job.stream_id, job.scope);
    if (!eligibleForAnalysis(stream)) return null;
    if (!transcripts.canReadStream(stream, job.source_identity)) return null;
    const rows = openingById.all(stream.id, stream.generation, job.opening, job.message_revision);
    if (rows.length !== 1) return null;
    const evidence = envelope(stream, rows[0].line);
    if (evidence.fingerprint !== job.fingerprint) return null;
    return { stream, evidence };
  }

  function provenDispatch(stream) {
    let metadata;
    try {
      metadata = JSON.parse(stream.metadata || "{}") || {};
    } catch {
      return [];
    }
    const { orca_task_id, dispatch_id } = metadata;
    if (
      typeof orca_task_id !== "string" ||
      !orca_task_id ||
      typeof dispatch_id !== "string" ||
      !dispatch_id
    )
      return [];
    return db
      .prepare(
        `
      SELECT DISTINCT ev.item_id AS id FROM wm_evidence ev JOIN wm_segments g ON g.id=ev.segment_id
      JOIN wm_turns t ON t.id=g.turn_id JOIN sessions s ON s.id=t.session_id
      LEFT JOIN wm_session_epochs epoch ON epoch.session_id=s.id
      WHERE ev.decision='linked' AND s.source=t.source AND s.provider=t.provider AND s.started_at=t.session_started
      AND t.source=? AND t.provider=?
      AND (t.session_id=? OR (? IS NOT NULL AND
        json_extract(CASE WHEN json_valid(s.metadata) THEN s.metadata ELSE '{}' END,'$.bot_run_id')=?))
      AND COALESCE(epoch.epoch,0)=t.epoch
      AND NOT EXISTS(SELECT 1 FROM wm_blocked_sessions b WHERE b.session_id=s.id)
      AND EXISTS(SELECT 1 FROM wm_ai_grants a WHERE a.source=t.source AND a.provider=t.provider)
      AND json_extract(CASE WHEN json_valid(s.metadata) THEN s.metadata ELSE '{}' END,'$.orca_task_id')=?
      AND json_extract(CASE WHEN json_valid(s.metadata) THEN s.metadata ELSE '{}' END,'$.dispatch_id')=?
      LIMIT 11
    `
      )
      .all(
        stream.source,
        stream.provider,
        stream.session_id,
        typeof metadata.bot_run_id === "string" && metadata.bot_run_id ? metadata.bot_run_id : null,
        typeof metadata.bot_run_id === "string" && metadata.bot_run_id ? metadata.bot_run_id : null,
        orca_task_id,
        dispatch_id
      )
      .map((row) => row.id);
  }

  function scopedItem(scope, id, stream) {
    const item = items.analysisItem(scope, id);
    if (!item) return null;
    const sources = JSON.parse(item.owner_sources);
    const providers = JSON.parse(item.owner_providers);
    return (!sources.length || sources.includes(stream.source)) &&
      (!providers.length || providers.includes(stream.provider))
      ? item
      : null;
  }

  const predecessorLinks = db.prepare(`
    SELECT DISTINCT e.item_id AS id FROM wm_turns t
    JOIN wm_segments g ON g.turn_id=t.id
    JOIN wm_segment_refs r ON r.segment_id=g.id AND r.ordinal=0
    JOIN wm_evidence e ON e.segment_id=g.id AND e.decision='linked'
    WHERE t.session_id=? AND t.source=? AND t.provider=? AND t.epoch=? AND t.session_started=?
      AND t.agent_id=? AND t.run_id=? AND t.opening_id=? AND t.opening_revision=?
      AND r.message_id=t.opening_id AND r.revision=t.opening_revision
    LIMIT 2
  `);
  const acceptedPredecessor = db.prepare(`
    SELECT 1 FROM wm_ai_review r JOIN wm_ai_jobs j ON j.id=r.id
    WHERE r.state='accepted' AND r.item_id=? AND j.source_identity=? AND j.opening=?
      AND j.message_revision=? AND j.target='turn' LIMIT 1
  `);
  const rejectedPredecessor = db.prepare(`
    SELECT 1 FROM wm_ai_override WHERE source_identity=? AND opening=? AND decision='rejected'
    LIMIT 1
  `);

  function continuationTarget(job, stream, prior, requireAcceptance = false) {
    if (
      !prior ||
      activeReview.get(job.source_identity, prior.uid, null, null, null) ||
      rejectedPredecessor.get(job.source_identity, prior.uid)
    )
      return null;
    const links = predecessorLinks.all(
      stream.session_id,
      stream.source,
      stream.provider,
      stream.epoch,
      stream.started_at,
      stream.agent_id,
      stream.run_id,
      prior.uid,
      prior.revision
    );
    if (links.length !== 1 || !scopedItem(job.scope, links[0].id, stream)) return null;
    const id = links[0].id;
    return !requireAcceptance ||
      acceptedPredecessor.get(id, job.source_identity, prior.uid, prior.revision)
      ? id
      : null;
  }

  function candidates(scope, text, prior, stream, continuationItem = null) {
    const terms = tokens(text + " " + prior);
    const query = terms
      .filter((term) => term.length >= 3)
      .map((term) => '"' + term.replaceAll('"', '""') + '"')
      .join(" OR ");
    const found = query
      ? db
          .prepare(
            "SELECT item_id FROM wm_ai_item_fts WHERE wm_ai_item_fts MATCH ? ORDER BY rank LIMIT 90"
          )
          .all(query)
      : [];
    const dispatch = new Set(provenDispatch(stream));
    const candidateIds = new Set([...found.map((row) => row.item_id), ...dispatch]);
    if (continuationItem) candidateIds.add(continuationItem);
    // Optional in-process recall. Permission and score gates still decide eligibility.
    const extra = vectorCandidates?.(safeText(text), scope) || [];
    for (const id of extra.slice(0, 10)) if (typeof id === "string") candidateIds.add(id);
    for (const word of terms.filter((term) => term.length === 2)) {
      for (const row of db
        .prepare(
          "SELECT id FROM wm_items WHERE instr(lower(title || ' ' || objective),?)>0 LIMIT 30"
        )
        .all(word))
        candidateIds.add(row.id);
    }
    return [...candidateIds]
      .map((id) => scopedItem(scope, id, stream))
      .filter(Boolean)
      .map((item) => ({
        id: item.id,
        version: item.version,
        title: safeText(item.title, 180),
        ...(item.id === continuationItem
          ? { score: 0.94, reason: "same_turn_context" }
          : dispatch.has(item.id)
            ? { score: 0.99, reason: "trusted_dispatch" }
            : score(text, "", item)),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, 10);
  }

  function itemMatchesProject(scope, id, stream, claim) {
    return (
      !claim.unresolved &&
      (!claim.projects.length || matchesProject(claim, scopedItem(scope, id, stream)))
    );
  }

  function projectSplitCheck(scope, text, spans) {
    const fragments = spans.filter(Boolean).map((span) => {
      const body = text.slice(...span);
      return { body, claim: projectRequirements(body) };
    });
    const qualified = fragments.some(({ claim }) => claim.projects.length);
    return (stream) =>
      !qualified ||
      fragments.every(({ body, claim }) => {
        const matches = candidates(scope, body, "", stream).filter(
          ({ reason }) => reason === "explicit_reference"
        );
        if (matches.length !== 1) return false;
        const item = scopedItem(scope, matches[0].id, stream);
        return item?.projects.length > 0 && matchesProject(claim, item);
      });
  }

  function anchor(job, stream, span = null) {
    return {
      sessionId: stream.session_id,
      messageId: job.opening,
      version: job.message_revision,
      sourceIdentity: job.source_identity,
      agentId: stream.agent_id,
      runId: stream.run_id,
      span,
    };
  }

  async function read(job, record, stream) {
    return transcripts.context(
      { id: stream.session_id, source: stream.source, provider: stream.provider },
      {
        messageId: record.uid,
        version: record.revision,
        sourceIdentity: job.source_identity,
        agentId: stream.agent_id,
        runId: stream.run_id,
        before: 0,
        after: 0,
      }
    );
  }

  const charge = db.transaction((job) => {
    const conf = settingsRow.get();
    const now = clock();
    if (
      conf.revision !== job.config_revision ||
      conf.state !== "running" ||
      jobRow.get(job.id)?.lease_id !== job.lease_id ||
      !current(job) ||
      decided(job) ||
      pendingFor(job) ||
      (todayCalls.get(day(now)) || 0) >= conf.daily_limit
    )
      return false;
    db.prepare(
      "INSERT INTO wm_ai_calls VALUES(?,1) ON CONFLICT(day) DO UPDATE SET calls=calls+1"
    ).run(day(now));
    db.prepare("UPDATE wm_ai_jobs SET attempts=attempts+1 WHERE id=?").run(job.id);
    return true;
  }).immediate;

  function finish(job, state, error = null) {
    db.prepare(
      "UPDATE wm_ai_jobs SET state=?,error=?,lease_id=NULL,lease_until=NULL WHERE id=? AND lease_id=?"
    ).run(state, error, job.id, job.lease_id);
  }

  function guard(job) {
    const row = jobRow.get(job.id);
    const conf = settingsRow.get();
    if (
      row?.lease_id !== job.lease_id ||
      conf.revision !== job.config_revision ||
      conf.state !== "running" ||
      !current(job) ||
      decided(job)
    )
      fail("ANALYSIS_CHANGED");
  }

  function decideResult(job, output, state, span, candidateIds) {
    db.prepare(
      `INSERT INTO wm_ai_review(id,item_id,state,version,reason,confidence,evidence,updated_at,domain)
      VALUES(?,?,?,1,?,?,?,?,?) ON CONFLICT DO NOTHING`
    ).run(
      job.id,
      output.candidate_item_id,
      state,
      output.reason,
      output.confidence,
      JSON.stringify({ span, candidates: candidateIds }),
      new Date(clock()).toISOString(),
      JSON.stringify([job.source_identity, job.opening, job.target])
    );
    auditRow.run(new Date(clock()).toISOString(), state, job.id, JSON.stringify(job.scope));
    finish(job, "done");
  }

  function hasExistingDomainDecision(job, stream) {
    return db
      .prepare(
        `
      SELECT 1 FROM wm_evidence e JOIN wm_segments g ON g.id=e.segment_id
      JOIN wm_turns t ON t.id=g.turn_id JOIN wm_segment_refs r ON r.segment_id=g.id AND r.ordinal=0
      WHERE t.session_id=? AND t.source=? AND t.provider=? AND t.epoch=? AND t.session_started=?
        AND t.agent_id=? AND t.run_id=? AND (
          (g.kind='turn' AND ? IS NULL AND t.opening_id=?) OR
          (g.kind='selection' AND r.message_id=? AND r.start_offset=? AND r.end_offset=?)
        ) LIMIT 1
    `
      )
      .get(
        stream.session_id,
        stream.source,
        stream.provider,
        stream.epoch,
        stream.started_at,
        stream.agent_id,
        stream.run_id,
        job.start_offset,
        job.opening,
        job.opening,
        job.start_offset,
        job.end_offset
      );
  }

  async function process(job) {
    if (decided(job) || pendingFor(job)) {
      finish(job, "done");
      return;
    }
    const context = current(job);
    if (!context) {
      const stream = allowedStream(job.stream_id, job.scope);
      const waiting =
        stream &&
        (stream.index_paused ||
          ["reading", "verifying", "invalid", "stale"].includes(stream.state));
      finish(job, waiting ? "retry" : "obsolete");
      if (waiting)
        db.prepare("UPDATE wm_ai_jobs SET ready_at=? WHERE id=? AND state='retry'").run(
          clock() + 1500,
          job.id
        );
      return;
    }
    const { stream, evidence } = context;
    const opened = await read(job, evidence.rows[0], stream);
    if (opened.status !== "ok") {
      finish(job, "retry", opened.status);
      db.prepare("UPDATE wm_ai_jobs SET ready_at=? WHERE id=? AND state='retry'").run(
        clock() + 1500,
        job.id
      );
      return;
    }
    const opener = opened.messages[0];
    const proposedTargets = targets(opener.text);
    const splitOwned = projectSplitCheck(job.scope, opener.text, proposedTargets);
    const splitOwnershipUnresolved = !splitOwned(stream);
    const originalTargets = splitOwnershipUnresolved ? [null] : proposedTargets;
    const span = job.start_offset === null ? null : [job.start_offset, job.end_offset];
    const exactTarget =
      span && originalTargets.some((target) => target?.[0] === span[0] && target[1] === span[1]);
    if ((!span && originalTargets.length > 1) || (span && !exactTarget)) {
      db.transaction(() => {
        guard(job);
        enqueue(
          stream,
          { uid: job.opening, revision: job.message_revision, line: job.ordinal },
          job.source_identity,
          job.fingerprint,
          job.model,
          originalTargets
        );
        finish(job, "done");
      }).immediate();
      return;
    }
    const snippet = span ? opener.text.slice(...span) : opener.text;
    const continuation = isContinuation(snippet);
    const predecessor = continuation ? evidence.prior : null;
    const previousItem = continuationTarget(job, stream, predecessor);
    const previous = previousItem ? await read(job, predecessor, stream) : null;
    const priorText =
      previous?.status === "ok" && previous.messages[0]?.origin === opener.origin
        ? previous.messages[0].text
        : "";
    const requiresAcceptance =
      unresolvedIntents(priorText) ||
      !itemMatchesProject(job.scope, previousItem, stream, projectRequirements(priorText));
    const currentTarget = () => continuationTarget(job, stream, predecessor, requiresAcceptance);
    const inheritedItem = priorText && currentTarget() === previousItem ? previousItem : null;
    const prior = inheritedItem ? safeText(priorText, 600) : "";
    const recallCandidates = () =>
      inheritedItem && currentTarget() === inheritedItem
        ? candidates(job.scope, snippet, prior, stream, inheritedItem)
        : candidates(job.scope, snippet, "", stream);
    const project = projectRequirements(snippet);
    const recalled = recallCandidates();
    const input = {
      text: span ? safeText(redactText(opener.text, { redactions: 0 }, span)) : safeText(snippet),
      origin: opener.origin,
      complete: evidence.complete,
      unresolvedIntents: unresolvedIntents(snippet) || (continuation && !prior),
      prior,
      segment: { id: job.opening + "/" + job.target, span },
      candidates: recalled,
      ownershipUnresolved:
        splitOwnershipUnresolved ||
        !itemMatchesProject(job.scope, recalled[0]?.id, stream, project),
    };
    if (!(await transcripts.artifactIsCurrent(stream))) {
      finish(job, "retry", "verifying");
      db.prepare("UPDATE wm_ai_jobs SET ready_at=? WHERE id=? AND state='retry'").run(
        clock() + 1500,
        job.id
      );
      return;
    }
    if (!charge(job)) {
      finish(job, "queued");
      return;
    }
    const abort = new AbortController();
    let timeout;
    let output;
    try {
      const response = await Promise.race([
        adapter(job.model).classify(input, { signal: abort.signal, requestId: job.lease_id }),
        new Promise((_, reject) => {
          timeout = setTimeout(() => {
            abort.abort();
            reject(new Error("MODEL_TIMEOUT"));
          }, modelTimeout);
        }),
      ]);
      output = validateOutput(response, input);
    } finally {
      clearTimeout(timeout);
    }
    if (!(await transcripts.artifactIsCurrent(stream))) fail("ANALYSIS_CHANGED");
    guard(job);
    const candidate = input.candidates.find((item) => item.id === output.candidate_item_id);
    let recall = input.candidates.map((item) => item.id);
    if (
      canAutoLink(output, input) &&
      !needsReview(job) &&
      !hasExistingDomainDecision(job, stream)
    ) {
      try {
        await items.link(
          job.scope,
          candidate.id,
          candidate.version,
          anchor(job, stream, output.span),
          {
            automatic: true,
            guard: () => {
              guard(job);
              if (pendingFor(job) || needsReview(job)) fail("ANALYSIS_REVIEW_REQUIRED");
              const refreshed = recallCandidates();
              const facts = (rows) =>
                rows.map(({ id, version, score, reason }) => [id, version, score, reason]);
              if (
                digest(facts(refreshed)) !== digest(facts(input.candidates)) ||
                !itemMatchesProject(job.scope, candidate.id, stream, project) ||
                !splitOwned(stream) ||
                hasExistingDomainDecision(job, stream)
              )
                fail("ANALYSIS_REVIEW_REQUIRED");
            },
            finish: () => decideResult(job, output, "automatic", output.span, recall),
          }
        );
        return;
      } catch (error) {
        if (!(error instanceof ItemError)) throw error;
        guard(job);
        const available = recallCandidates();
        recall = available.map((item) => item.id);
        const ownershipChanged =
          !splitOwned(stream) || !itemMatchesProject(job.scope, candidate.id, stream, project);
        output = {
          ...output,
          decision: "review",
          reason: "ambiguous",
          confidence: 0,
          candidate_item_id:
            !ownershipChanged && recall.includes(output.candidate_item_id)
              ? output.candidate_item_id
              : null,
        };
      }
    }
    db.transaction(() => {
      guard(job);
      if (output.decision === "skip" || pendingFor(job)) finish(job, "done");
      else decideResult(job, output, "pending", output.span, recall);
    }).immediate();
  }

  async function recheckBatch(conf) {
    const rows = db
      .prepare(
        `SELECT r.id,r.version,r.evidence FROM wm_ai_review r
      WHERE r.state='pending' AND r.id>? ORDER BY r.id LIMIT ?`
      )
      .all(conf.review_cursor, conf.batch_limit);
    const update = db.prepare(
      "UPDATE wm_ai_review SET evidence=?,version=version+1 WHERE id=? AND version=? AND state='pending'"
    );
    const scope = scopeOf(conf);
    for (const row of rows) {
      const job = { ...jobRow.get(row.id), scope };
      const live = current(job);
      if (!live) continue;
      const original = await read(job, live.evidence.rows[0], live.stream);
      if (original.status !== "ok" || settingsRow.get().revision !== conf.revision || !current(job))
        continue;
      const meta = JSON.parse(row.evidence);
      const text = original.messages[0].text;
      const snippet = meta.span ? text.slice(...meta.span) : text;
      const refreshed = candidates(scope, snippet, "", live.stream).map((item) => item.id);
      const ids = [...new Set([...refreshed, ...meta.candidates])].slice(0, 10);
      if (JSON.stringify(ids) !== JSON.stringify(meta.candidates))
        update.run(JSON.stringify({ ...meta, candidates: ids }), row.id, row.version);
    }
    if (rows.length)
      db.prepare(
        "UPDATE wm_ai_settings SET review_cursor=? WHERE id=1 AND revision=? AND state='running'"
      ).run(rows.at(-1).id, conf.revision);
    else
      db.prepare(
        "UPDATE wm_ai_settings SET mode='incremental' WHERE id=1 AND revision=? AND state='running'"
      ).run(conf.revision);
  }

  async function tick() {
    if (active) return;
    active = true;
    try {
      const initial = settingsRow.get();
      for (let i = 0; i < Math.min(initial.batch_limit, 8); i++) {
        if (settingsRow.get().revision !== initial.revision) break;
        const job = claim();
        if (!job) break;
        try {
          await process(job);
        } catch (error) {
          const latest = jobRow.get(job.id);
          if (!latest || latest.lease_id !== job.lease_id) continue;
          const conflict = error instanceof ItemError && error.message === "ANALYSIS_CHANGED";
          finish(
            job,
            latest.attempts >= MAX_ATTEMPTS ? "failed" : conflict ? "queued" : "retry",
            conflict
              ? latest.attempts >= MAX_ATTEMPTS
                ? "RETRY_LIMIT"
                : null
              : error.message === "INVALID_MODEL_OUTPUT"
                ? "INVALID_MODEL_OUTPUT"
                : error.message === "MODEL_TIMEOUT"
                  ? "MODEL_TIMEOUT"
                  : "MODEL_OR_INPUT_FAILED"
          );
          db.prepare("UPDATE wm_ai_jobs SET ready_at=? WHERE id=? AND state='retry'").run(
            clock() + 250 * 2 ** latest.attempts,
            job.id
          );
        }
      }
      if (
        initial.state === "running" &&
        initial.mode === "initial" &&
        !db
          .prepare(
            `SELECT 1 FROM wm_ai_dirty d JOIN wm_streams w ON w.id=d.stream_id
          JOIN wm_ai_grants g USING(source,provider)
          JOIN wm_enrollment e USING(source,provider) WHERE e.paused=0 LIMIT 1`
          )
          .get() &&
        !db
          .prepare(
            `SELECT 1 FROM wm_ai_jobs j JOIN wm_streams w ON w.id=j.stream_id
          JOIN wm_ai_grants g USING(source,provider) JOIN wm_enrollment e USING(source,provider)
          WHERE j.model=? AND j.mode=? AND e.paused=0 AND j.state IN ('queued','running','retry') LIMIT 1`
          )
          .get(initial.model, VERSION)
      )
        await recheckBatch(initial);
    } finally {
      active = false;
    }
  }

  function start() {
    if (timer) return;
    timer = setInterval(() => {
      void tick().catch(() => console.warn("[work-memory] Analysis cycle failed"));
    }, 750);
    timer.unref();
  }

  function status(scope) {
    const conf = settingsRow.get();
    const owner = scopeOf(conf);
    const visible =
      (!scope.sources || owner.sources?.every((source) => scope.sources.includes(source))) &&
      (!scope.providers ||
        owner.providers?.every((provider) => scope.providers.includes(provider)));
    const scoped = db
      .prepare(
        `SELECT j.state,w.source,w.provider,COUNT(*) AS count FROM wm_ai_jobs j
      JOIN wm_streams w ON w.id=j.stream_id JOIN wm_ai_grants g USING(source,provider)
      WHERE j.model=? AND j.mode=? GROUP BY j.state,w.source,w.provider`
      )
      .all(conf.model, VERSION);
    const counts = {};
    for (const row of scoped.filter((row) => includes(scope, row)))
      counts[row.state] = (counts[row.state] || 0) + row.count;
    const pending =
      db.prepare(`SELECT COUNT(*) AS n FROM wm_ai_review r JOIN wm_ai_jobs j ON j.id=r.id
      JOIN wm_streams w ON w.id=j.stream_id WHERE r.state='pending'
      AND (? IS NULL OR w.source IN (SELECT value FROM json_each(?)))
      AND (? IS NULL OR w.provider IN (SELECT value FROM json_each(?)))`);
    const src = scope.sources ? JSON.stringify(scope.sources) : null;
    const pro = scope.providers ? JSON.stringify(scope.providers) : null;
    return {
      state: conf.state,
      mode: conf.mode,
      model: conf.model,
      models: MODELS,
      daily_limit: conf.daily_limit,
      batch_limit: conf.batch_limit,
      used: visible ? todayCalls.get(day(clock())) || 0 : null,
      counts,
      pending: pending.get(src, src, pro, pro).n,
      external: false,
      scope: visible ? owner : null,
    };
  }

  const control = db.transaction((scope, action) => {
    const conf = settingsRow.get();
    if (
      conf.state === "off" ||
      JSON.stringify(scopeOf(conf)) !== JSON.stringify(canonicalScope(scope))
    )
      fail("ANALYSIS_SCOPE_CHANGED");
    const states = { pause: "paused", resume: "running", cancel: "cancelled", retry: "running" };
    if (!Object.hasOwn(states, action)) fail("ANALYSIS_INVALID_SETTINGS", 400);
    if (action === "retry")
      db.prepare(
        `UPDATE wm_ai_jobs SET state='queued',attempts=0,error=NULL,ready_at=0
        WHERE model=? AND mode=? AND (state='failed' OR (state IN ('queued','retry') AND attempts>=?))
        AND stream_id IN(SELECT w.id FROM wm_streams w JOIN wm_ai_grants g USING(source,provider))`
      ).run(conf.model, VERSION, MAX_ATTEMPTS);
    db.prepare("UPDATE wm_ai_settings SET state=?,revision=revision+1 WHERE id=1").run(
      states[action]
    );
    auditRow.run(new Date(clock()).toISOString(), action, null, conf.scope);
    return status(scope);
  }).immediate;

  function reviews(scope, offset) {
    const src = scope.sources ? JSON.stringify(scope.sources) : null;
    const pro = scope.providers ? JSON.stringify(scope.providers) : null;
    const rows = db
      .prepare(
        `
      SELECT r.*,j.stream_id,j.opening,j.message_revision,j.source_identity,j.fingerprint
      FROM wm_ai_review r JOIN wm_ai_jobs j ON j.id=r.id JOIN wm_streams w ON w.id=j.stream_id
      JOIN wm_ai_grants g ON g.source=w.source AND g.provider=w.provider
      JOIN sessions s ON s.id=w.session_id AND s.source=w.source AND s.provider=w.provider
      WHERE r.state IN ('pending','automatic','accepted','rejected')
      AND NOT EXISTS(SELECT 1 FROM wm_blocked_sessions b WHERE b.session_id=s.id)
      AND (? IS NULL OR w.source IN (SELECT value FROM json_each(?)))
      AND (? IS NULL OR w.provider IN (SELECT value FROM json_each(?)))
      ORDER BY r.updated_at DESC,r.id LIMIT 51 OFFSET ?
    `
      )
      .all(src, src, pro, pro, offset);
    const found = [];
    for (const row of rows.slice(0, 50)) {
      const live = current({ ...row, scope });
      if (!live) continue;
      const { stream } = live;
      const meta = JSON.parse(row.evidence);
      found.push({
        id: row.id,
        state: row.state,
        version: row.version,
        reason: row.reason,
        confidence: row.confidence,
        item_id: row.item_id && items.analysisItem(scope, row.item_id) ? row.item_id : null,
        candidates: meta.candidates
          .map((id) => items.analysisItem(scope, id))
          .filter(Boolean)
          .map((item) => ({ id: item.id, title: item.title })),
        evidence: {
          session_id: stream.session_id,
          message_id: row.opening,
          revision: row.message_revision,
          source_identity: row.source_identity,
          agent_id: stream.agent_id,
          run_id: stream.run_id || null,
          span: meta.span,
        },
      });
    }
    return { reviews: found, next: rows.length > 50 ? offset + 50 : null };
  }

  async function review(scope, id, input) {
    let row = reviewRow.get(id);
    const job = { ...jobRow.get(id), scope };
    const live = current(job);
    if (!row || !allowedStream(job.stream_id, scope)) fail("ANALYSIS_REVIEW_NOT_FOUND", 404);
    if (!live) fail("ANALYSIS_CHANGED");
    const check = () => {
      row = reviewRow.get(id);
      if (
        !row ||
        row.version !== input.version ||
        row.state !== "pending" ||
        !current(job) ||
        suppression.get(job.source_identity, job.opening, job.target)
      )
        fail("ANALYSIS_CHANGED");
    };
    const update = (state, target = input.item_id || row.item_id) => {
      if (state === "accepted")
        db.prepare("INSERT OR REPLACE INTO wm_ai_override VALUES(?,?,?,'accepted')").run(
          job.source_identity,
          job.opening,
          job.target
        );
      db.prepare(
        "UPDATE wm_ai_review SET state=?,version=version+1,item_id=?,updated_at=? WHERE id=?"
      ).run(state, target, new Date(clock()).toISOString(), id);
      withdrawCompeting.run(
        id,
        job.source_identity,
        job.opening,
        job.start_offset,
        job.end_offset,
        job.start_offset
      );
      auditRow.run(new Date(clock()).toISOString(), state, id, JSON.stringify(scope));
    };
    if (input.action === "reject") {
      db.transaction(() => {
        check();
        db.prepare("INSERT OR REPLACE INTO wm_ai_override VALUES(?,?,?,'rejected')").run(
          job.source_identity,
          job.opening,
          job.target
        );
        update("rejected");
      }).immediate();
      return { status: "rejected" };
    }
    if (input.action === "create") {
      check();
      const result = await items.link(
        scope,
        null,
        null,
        anchor(job, live.stream, JSON.parse(row.evidence).span),
        {
          newItem: { title: input.title },
          guard: check,
          finish: (_evidence, itemId) => update("accepted", itemId),
        }
      );
      return { status: "accepted", item_id: result.item.id };
    }
    if (input.action !== "accept") fail("ANALYSIS_INVALID_SETTINGS", 400);
    check();
    const item = items.analysisItem(scope, input.item_id || row.item_id);
    if (!item) fail("ITEM_NOT_FOUND", 404);
    await items.link(
      scope,
      item.id,
      item.version,
      anchor(job, live.stream, JSON.parse(row.evidence).span),
      {
        guard: check,
        finish: () => update("accepted"),
      }
    );
    return { status: "accepted" };
  }

  async function summary(scope, id, offset) {
    const { item, timeline, next } = await items.detail(scope, id, { offset });
    return {
      item_id: item.id,
      version: item.version,
      next,
      facts: timeline
        .filter((entry) => entry.decision === "linked")
        .map((entry) => ({
          state: entry.status,
          evidence_id: entry.id,
          location: entry.location ?? null,
          occurred_at: entry.occurred_at ?? null,
          origin: entry.provenance?.origin ?? "unknown",
          incomplete: Boolean(entry.incomplete),
        })),
    };
  }

  return { start, tick, preview, configure, status, control, reviews, review, summary };
}

module.exports = { createAnalysis };
