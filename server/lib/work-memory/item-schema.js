/**
 * @file Additive Work Memory item, turn, segment, decision and ownership schema.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

function migrateWorkItems(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS wm_item_schema (version INTEGER PRIMARY KEY);
  `);
  if (!db.prepare("SELECT 1 FROM wm_item_schema WHERE version = 1").get())
    db.transaction(() => {
      db.exec(`
      CREATE TABLE IF NOT EXISTS wm_session_epochs (
        session_id TEXT PRIMARY KEY,
        epoch INTEGER NOT NULL
      );
      CREATE TRIGGER IF NOT EXISTS wm_item_epoch_change AFTER UPDATE OF source, provider, cwd, metadata ON sessions
      WHEN NEW.source IS NOT OLD.source OR NEW.provider IS NOT OLD.provider
        OR NEW.cwd IS NOT OLD.cwd OR EXISTS (
          SELECT 1 FROM json_each('["$.origin","$.initiator","$.orca_task_id","$.dispatch_id","$.bot_run_id","$.bot_template_id"]') AS key
          WHERE json_extract(CASE WHEN json_valid(OLD.metadata) THEN OLD.metadata ELSE '{}' END, key.value)
            IS NOT json_extract(CASE WHEN json_valid(NEW.metadata) THEN NEW.metadata ELSE '{}' END, key.value)
        )
      BEGIN
        INSERT INTO wm_session_epochs VALUES (NEW.id, 1)
        ON CONFLICT(session_id) DO UPDATE SET epoch = epoch + 1;
      END;
      CREATE TRIGGER IF NOT EXISTS wm_item_epoch_delete AFTER DELETE ON sessions BEGIN
        INSERT INTO wm_session_epochs VALUES (OLD.id, 1)
        ON CONFLICT(session_id) DO UPDATE SET epoch=epoch+1;
      END;
      CREATE TRIGGER IF NOT EXISTS wm_item_epoch_remote AFTER UPDATE ON remote_sources
      WHEN NEW.host IS NOT OLD.host OR NEW.ssh_port IS NOT OLD.ssh_port
        OR NEW.identity_file IS NOT OLD.identity_file OR NEW.remote_home IS NOT OLD.remote_home
        OR NEW.remote_codex_home IS NOT OLD.remote_codex_home
        OR NEW.remote_codex_home_alt IS NOT OLD.remote_codex_home_alt
        OR NEW.remote_agy_home IS NOT OLD.remote_agy_home
        OR NEW.remote_agy_home_alt IS NOT OLD.remote_agy_home_alt
        OR NEW.remote_opencode_home IS NOT OLD.remote_opencode_home
      BEGIN
        INSERT INTO wm_session_epochs
          SELECT id, 1 FROM sessions WHERE source = OLD.id
          ON CONFLICT(session_id) DO UPDATE SET epoch=epoch+1;
      END;
      CREATE TABLE IF NOT EXISTS wm_items (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        objective TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK(status IN ('open', 'active', 'waiting', 'review', 'closed', 'archived')),
        version INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        owner_source TEXT,
        owner_provider TEXT,
        merged_into TEXT REFERENCES wm_items(id)
      );
      CREATE INDEX IF NOT EXISTS wm_items_order ON wm_items(updated_at DESC, id DESC);
      CREATE TABLE IF NOT EXISTS wm_item_projects (
        item_id TEXT NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        PRIMARY KEY(item_id, name)
      );
      CREATE TABLE IF NOT EXISTS wm_item_tags (
        item_id TEXT NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        PRIMARY KEY(item_id, name)
      );
      -- Captured turns and exact selections survive index rebuilds and pauses.
      -- The source boundary is immutable here and is checked again on every read.
      CREATE TABLE IF NOT EXISTS wm_turns (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        source TEXT NOT NULL,
        provider TEXT NOT NULL,
        epoch INTEGER NOT NULL,
        session_started TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        opening_id TEXT NOT NULL,
        opening_revision TEXT NOT NULL,
        origin TEXT NOT NULL,
        occurred_at TEXT,
        UNIQUE(session_id, source, provider, epoch, session_started, agent_id, run_id, opening_id, opening_revision)
      );
      CREATE TABLE IF NOT EXISTS wm_segments (
        id TEXT PRIMARY KEY,
        turn_id TEXT NOT NULL REFERENCES wm_turns(id),
        kind TEXT NOT NULL CHECK(kind IN ('turn','selection')),
        fingerprint TEXT NOT NULL,
        UNIQUE(turn_id, fingerprint)
      );
      CREATE TABLE IF NOT EXISTS wm_segment_refs (
        segment_id TEXT NOT NULL REFERENCES wm_segments(id) ON DELETE CASCADE,
        ordinal INTEGER NOT NULL,
        message_id TEXT NOT NULL,
        revision TEXT NOT NULL,
        start_offset INTEGER,
        end_offset INTEGER,
        PRIMARY KEY(segment_id, ordinal)
      );
      CREATE TABLE IF NOT EXISTS wm_evidence (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
        segment_id TEXT NOT NULL REFERENCES wm_segments(id),
        decision TEXT NOT NULL CHECK(decision IN ('linked','unlinked','rejected')),
        updated_at TEXT NOT NULL,
        UNIQUE(item_id, segment_id)
      );
      CREATE INDEX IF NOT EXISTS wm_evidence_item_order ON wm_evidence(item_id, decision, updated_at);
      CREATE TABLE IF NOT EXISTS wm_overrides (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        created_at TEXT NOT NULL,
        before_state TEXT NOT NULL,
        after_versions TEXT NOT NULL,
        reversed_by TEXT REFERENCES wm_overrides(id)
      );
      CREATE TABLE IF NOT EXISTS wm_override_items (
        override_id TEXT NOT NULL REFERENCES wm_overrides(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
        PRIMARY KEY(item_id, override_id)
      );
      INSERT OR IGNORE INTO wm_item_schema VALUES (1);
    `);
    }).immediate();
  if (!db.prepare("SELECT 1 FROM wm_item_schema WHERE version = 2").get())
    db.transaction(() => {
      db.exec(`
      ALTER TABLE wm_streams ADD COLUMN has_boundaries INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE wm_streams ADD COLUMN last_native_id TEXT;
      ALTER TABLE wm_segments ADD COLUMN boundary_verified INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE wm_segments ADD COLUMN incomplete INTEGER NOT NULL DEFAULT 0;
      CREATE TABLE wm_turn_boundaries (
        stream_id INTEGER NOT NULL REFERENCES wm_streams(id) ON DELETE CASCADE,
        generation INTEGER NOT NULL,
        line INTEGER NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('opening', 'gap')),
        PRIMARY KEY(stream_id, generation, line)
      ) WITHOUT ROWID;
      CREATE TABLE wm_read_generation (id INTEGER PRIMARY KEY CHECK(id=1), generation INTEGER NOT NULL);
      INSERT INTO wm_read_generation VALUES (1,0);
      CREATE TRIGGER wm_stream_read_generation AFTER DELETE ON wm_streams BEGIN
        UPDATE wm_read_generation SET generation=generation+1 WHERE id=1;
      END;
      CREATE TRIGGER wm_epoch_remote_delete AFTER DELETE ON remote_sources BEGIN
        INSERT INTO wm_session_epochs
          SELECT id,1 FROM sessions WHERE source=OLD.id
          ON CONFLICT(session_id) DO UPDATE SET epoch=epoch+1;
      END;
      CREATE TRIGGER wm_epoch_remote_insert AFTER INSERT ON remote_sources BEGIN
        INSERT INTO wm_session_epochs
          SELECT id,1 FROM sessions WHERE source=NEW.id
          ON CONFLICT(session_id) DO UPDATE SET epoch=epoch+1;
        INSERT OR IGNORE INTO wm_blocked_sessions(session_id)
          SELECT id FROM sessions WHERE source=NEW.id;
        DELETE FROM wm_streams WHERE source=NEW.id;
        DELETE FROM wm_enrollment WHERE source=NEW.id;
      END;
      INSERT INTO wm_item_schema VALUES (2);
    `);
    }).immediate();
  if (!db.prepare("SELECT 1 FROM wm_item_schema WHERE version = 3").get())
    db.transaction(() => {
      db.exec(`
      ALTER TABLE wm_items ADD COLUMN owner_sources TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE wm_items ADD COLUMN owner_providers TEXT NOT NULL DEFAULT '[]';
      UPDATE wm_items SET owner_sources=json_array(owner_source) WHERE owner_source IS NOT NULL;
      UPDATE wm_items SET owner_providers=json_array(owner_provider) WHERE owner_provider IS NOT NULL;
      INSERT INTO wm_item_schema VALUES (3);
    `);
    }).immediate();
  const hasVersionFour = db.prepare("SELECT 1 FROM wm_item_schema WHERE version = 4");
  if (hasVersionFour.get()) return;
  db.transaction(() => {
    if (hasVersionFour.get()) return;
    db.exec(`
      ALTER TABLE wm_streams ADD COLUMN native_turn_id TEXT;
      ALTER TABLE wm_turn_boundaries ADD COLUMN known_end INTEGER NOT NULL DEFAULT 0;
      UPDATE wm_streams SET has_boundaries=0 WHERE provider='codex';
      UPDATE wm_segments SET boundary_verified=0
        WHERE kind='turn' AND turn_id IN (SELECT id FROM wm_turns WHERE provider='codex');
      UPDATE wm_read_generation SET generation=generation+1 WHERE id=1;
      CREATE VIEW wm_segment_domains AS
        SELECT g.id AS segment_id, json_array(t.session_id,t.source,t.provider,t.epoch,
          t.session_started,t.agent_id,t.run_id,g.kind,
          CASE WHEN g.kind='turn' THEN t.opening_id ELSE r.message_id END,
          r.start_offset,r.end_offset) AS decision_key
        FROM wm_segments g JOIN wm_turns t ON t.id=g.turn_id
        JOIN wm_segment_refs r ON r.segment_id=g.id AND r.ordinal=0;
      UPDATE wm_evidence AS linked SET decision='unlinked'
      WHERE linked.decision='linked' AND EXISTS (
        SELECT 1 FROM wm_segment_domains own JOIN wm_segment_domains denied USING(decision_key)
        JOIN wm_evidence rejection ON rejection.segment_id=denied.segment_id
        WHERE own.segment_id=linked.segment_id AND rejection.item_id=linked.item_id
          AND rejection.decision='rejected'
      );
      INSERT INTO wm_item_schema VALUES (4);
    `);
  }).immediate();
}
module.exports = { migrateWorkItems };
