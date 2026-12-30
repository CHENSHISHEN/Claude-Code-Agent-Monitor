/**
 * @file Additive storage for scoped Work Memory analysis, checkpoints and suggestions.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

function migrateAnalysis(db) {
  db.exec("CREATE TABLE IF NOT EXISTS wm_ai_schema (version INTEGER PRIMARY KEY)");
  const version = db.prepare("SELECT 1 FROM wm_ai_schema WHERE version=1");
  if (!version.get())
    db.transaction(() => {
      if (version.get()) return;
      db.exec(`
      CREATE TABLE wm_ai_settings (
        id INTEGER PRIMARY KEY CHECK(id=1),
        state TEXT NOT NULL CHECK(state IN ('off','running','paused','cancelled')),
        model TEXT NOT NULL, scope TEXT NOT NULL, daily_limit INTEGER NOT NULL,
        batch_limit INTEGER NOT NULL, revision INTEGER NOT NULL, mode TEXT NOT NULL, review_cursor TEXT NOT NULL
      );
      INSERT INTO wm_ai_settings VALUES(1,'off','local-rules-v1','{}',100,12,0,'initial','');
      CREATE TABLE wm_ai_grants (
        source TEXT NOT NULL, provider TEXT NOT NULL, PRIMARY KEY(source,provider)
      ) WITHOUT ROWID;
      CREATE TABLE wm_ai_session_grants (
        session_id TEXT PRIMARY KEY, epoch INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE wm_ai_dirty (
        stream_id INTEGER PRIMARY KEY REFERENCES wm_streams(id) ON DELETE CASCADE,
        token TEXT NOT NULL, scan_line INTEGER, scan_generation INTEGER
      );
      CREATE TABLE wm_ai_checkpoint (
        stream_id INTEGER PRIMARY KEY REFERENCES wm_streams(id) ON DELETE CASCADE,
        generation INTEGER NOT NULL, line INTEGER NOT NULL, token TEXT NOT NULL
      );
      CREATE TABLE wm_ai_jobs (
        id TEXT PRIMARY KEY, stream_id INTEGER NOT NULL REFERENCES wm_streams(id) ON DELETE CASCADE,
        opening TEXT NOT NULL, message_revision TEXT NOT NULL, source_identity TEXT NOT NULL,
        fingerprint TEXT NOT NULL, model TEXT NOT NULL, mode TEXT NOT NULL,
        target TEXT NOT NULL, start_offset INTEGER, end_offset INTEGER, ordinal INTEGER NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('queued','running','retry','failed','done','obsolete')),
        attempts INTEGER NOT NULL DEFAULT 0, ready_at INTEGER NOT NULL DEFAULT 0,
        lease_until INTEGER, lease_id TEXT, error TEXT, data TEXT,
        UNIQUE(stream_id,source_identity,opening,fingerprint,model,mode,target)
      );
      CREATE INDEX wm_ai_jobs_ready ON wm_ai_jobs(state,ready_at,lease_until);
      CREATE INDEX wm_ai_jobs_turn ON wm_ai_jobs(stream_id,opening);
      CREATE TABLE wm_ai_review (
        id TEXT PRIMARY KEY REFERENCES wm_ai_jobs(id) ON DELETE CASCADE,
        item_id TEXT REFERENCES wm_items(id) ON DELETE SET NULL,
        state TEXT NOT NULL CHECK(state IN ('pending','rejected','accepted','automatic','withdrawn')),
        version INTEGER NOT NULL, reason TEXT NOT NULL, confidence REAL NOT NULL,
        evidence TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE wm_ai_override (
        source_identity TEXT NOT NULL, opening TEXT NOT NULL,target TEXT NOT NULL, decision TEXT NOT NULL,
        PRIMARY KEY(source_identity,opening,target)
      ) WITHOUT ROWID;
      CREATE TABLE wm_ai_calls (day TEXT PRIMARY KEY, calls INTEGER NOT NULL);
      CREATE TABLE wm_ai_audit (
        id INTEGER PRIMARY KEY, at TEXT NOT NULL, action TEXT NOT NULL, subject TEXT, scope TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE wm_ai_item_fts USING fts5(item_id UNINDEXED, body, tokenize='trigram');
      CREATE TRIGGER wm_ai_item_insert AFTER INSERT ON wm_items
      WHEN (SELECT state FROM wm_ai_settings WHERE id=1) <> 'off' BEGIN
        INSERT INTO wm_ai_item_fts VALUES(NEW.id,NEW.title || ' ' || NEW.objective);
      END;
      CREATE TRIGGER wm_ai_item_update AFTER UPDATE OF title,objective ON wm_items
      WHEN (OLD.title IS NOT NEW.title OR OLD.objective IS NOT NEW.objective) AND
        (SELECT state FROM wm_ai_settings WHERE id=1) <> 'off' BEGIN
        DELETE FROM wm_ai_item_fts WHERE item_id=OLD.id;
        INSERT INTO wm_ai_item_fts VALUES(NEW.id,NEW.title || ' ' || NEW.objective);
      END;
      CREATE TRIGGER wm_ai_item_delete AFTER DELETE ON wm_items BEGIN
        DELETE FROM wm_ai_item_fts WHERE item_id=OLD.id;
      END;
      CREATE TRIGGER wm_ai_published AFTER UPDATE OF published,state ON wm_streams
      WHEN NEW.state IN ('ready','partial') AND NEW.published=NEW.generation AND
        EXISTS(SELECT 1 FROM wm_ai_grants g WHERE g.source=NEW.source AND g.provider=NEW.provider)
      BEGIN
        INSERT INTO wm_ai_dirty(stream_id,token)
        SELECT NEW.id, NEW.generation || ':' || NEW.line || ':' || NEW.file_stamp
        WHERE NOT EXISTS (
          SELECT 1 FROM wm_ai_checkpoint c WHERE c.stream_id=NEW.id
          AND c.token=NEW.generation || ':' || NEW.line || ':' || NEW.file_stamp
        )
        ON CONFLICT(stream_id) DO UPDATE SET token=excluded.token,scan_line=NULL,scan_generation=NULL
        WHERE wm_ai_dirty.token<>excluded.token;
      END;
      CREATE TRIGGER wm_ai_remote_delete AFTER DELETE ON remote_sources BEGIN
        DELETE FROM wm_ai_grants WHERE source=OLD.id;
      END;
      CREATE TRIGGER wm_ai_remote_replace AFTER UPDATE ON remote_sources
      WHEN NEW.host IS NOT OLD.host OR NEW.ssh_port IS NOT OLD.ssh_port
        OR NEW.identity_file IS NOT OLD.identity_file OR NEW.remote_home IS NOT OLD.remote_home
        OR NEW.remote_codex_home IS NOT OLD.remote_codex_home
        OR NEW.remote_codex_home_alt IS NOT OLD.remote_codex_home_alt
        OR NEW.remote_agy_home IS NOT OLD.remote_agy_home
        OR NEW.remote_agy_home_alt IS NOT OLD.remote_agy_home_alt
        OR NEW.remote_opencode_home IS NOT OLD.remote_opencode_home
      BEGIN
        DELETE FROM wm_ai_grants WHERE source=OLD.id;
      END;
      CREATE TRIGGER wm_ai_unenroll AFTER DELETE ON wm_enrollment BEGIN
        DELETE FROM wm_ai_grants WHERE source=OLD.source AND provider=OLD.provider;
      END;
      INSERT INTO wm_ai_schema VALUES(1);
    `);
    }).immediate();
  const versionTwo = db.prepare("SELECT 1 FROM wm_ai_schema WHERE version=2");
  if (versionTwo.get()) return;
  db.transaction(() => {
    if (versionTwo.get()) return;
    db.exec(`
      ALTER TABLE wm_ai_review ADD COLUMN domain TEXT;
      UPDATE wm_ai_review AS r SET domain=(
        SELECT json_array(j.source_identity,j.opening,j.target) FROM wm_ai_jobs j WHERE j.id=r.id
      );
      UPDATE wm_ai_review AS r SET state='withdrawn',version=version+1
      WHERE state='pending' AND (
        EXISTS(SELECT 1 FROM wm_ai_jobs j JOIN wm_ai_override o USING(source_identity,opening,target) WHERE j.id=r.id) OR
        EXISTS(SELECT 1 FROM wm_ai_review done WHERE done.domain=r.domain AND done.state IN ('accepted','automatic','rejected')) OR
        r.id<>(SELECT earliest.id FROM wm_ai_review earliest WHERE earliest.domain=r.domain AND earliest.state='pending'
          ORDER BY earliest.updated_at,earliest.id LIMIT 1)
      );
      CREATE UNIQUE INDEX wm_ai_review_pending_domain ON wm_ai_review(domain) WHERE state='pending';
      UPDATE wm_ai_jobs SET state='failed',error='RETRY_LIMIT',lease_id=NULL,lease_until=NULL
        WHERE state IN ('queued','retry') AND attempts>=3;
      DELETE FROM wm_ai_checkpoint;
      UPDATE wm_ai_dirty SET scan_line=NULL,scan_generation=NULL;
      INSERT OR IGNORE INTO wm_ai_dirty(stream_id,token)
        SELECT w.id,w.generation || ':' || w.line || ':' || w.file_stamp FROM wm_streams w
        JOIN wm_ai_grants g USING(source,provider) WHERE w.published=w.generation AND w.state IN ('ready','partial');
      INSERT INTO wm_ai_schema VALUES(2);
    `);
  }).immediate();
}
module.exports = { migrateAnalysis };
