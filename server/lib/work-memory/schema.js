/**
 * @file Additive SQLite migration and FTS projection for local Work Memory.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

function migrateWorkMemory(db) {
  db.exec("CREATE TABLE IF NOT EXISTS wm_schema (version INTEGER PRIMARY KEY)");
  if (db.prepare("SELECT 1 FROM wm_schema WHERE version = 2").get()) return;
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS wm_enrollment (
        source TEXT NOT NULL,
        provider TEXT NOT NULL,
        paused INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (source, provider)
      );
      CREATE TABLE IF NOT EXISTS wm_streams (
        id INTEGER PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        source TEXT NOT NULL,
        provider TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        path TEXT,
        file_id TEXT,
        file_stamp TEXT,
        file_size INTEGER,
        guard TEXT,
        byte_offset INTEGER NOT NULL DEFAULT 0,
        line INTEGER NOT NULL DEFAULT 0,
        generation INTEGER NOT NULL DEFAULT 1,
        published INTEGER NOT NULL DEFAULT 0,
        origin TEXT NOT NULL DEFAULT 'unknown',
        state TEXT NOT NULL DEFAULT 'pending',
        gaps INTEGER NOT NULL DEFAULT 0,
        indexed_at TEXT,
        seed_origin TEXT,
        lease_owner TEXT,
        lease_until INTEGER,
        audit_line INTEGER NOT NULL DEFAULT 0,
        UNIQUE (session_id, source, provider, agent_id, run_id)
      );
      CREATE TABLE IF NOT EXISTS wm_records (
        id INTEGER PRIMARY KEY,
        stream_id INTEGER NOT NULL REFERENCES wm_streams(id) ON DELETE CASCADE,
        generation INTEGER NOT NULL,
        line INTEGER NOT NULL,
        uid TEXT NOT NULL,
        revision TEXT NOT NULL,
        fallback_key TEXT,
        role TEXT NOT NULL,
        origin TEXT NOT NULL,
        timestamp TEXT,
        byte_start INTEGER NOT NULL,
        byte_length INTEGER NOT NULL,
        body TEXT,
        kind TEXT,
        turn_id TEXT,
        text_revision TEXT NOT NULL,
        UNIQUE (stream_id, generation, line)
      );
      CREATE INDEX IF NOT EXISTS wm_records_uid ON wm_records(stream_id, generation, uid);
      CREATE INDEX IF NOT EXISTS wm_records_fallback ON wm_records(stream_id, generation, fallback_key);
      CREATE INDEX IF NOT EXISTS wm_records_activity ON wm_records(origin, timestamp);
      CREATE TABLE IF NOT EXISTS wm_retired_anchors (
        stream_id INTEGER NOT NULL REFERENCES wm_streams(id) ON DELETE CASCADE,
        uid TEXT NOT NULL,
        status TEXT NOT NULL,
        PRIMARY KEY (stream_id, uid)
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS wm_prompt_fts USING fts5(body, tokenize='trigram');
      CREATE TRIGGER IF NOT EXISTS wm_prompt_insert AFTER INSERT ON wm_records
      WHEN new.origin = 'human' AND new.body IS NOT NULL BEGIN
        INSERT INTO wm_prompt_fts(rowid, body) VALUES (new.id, new.body);
      END;
      CREATE TRIGGER IF NOT EXISTS wm_prompt_delete AFTER DELETE ON wm_records
      WHEN old.origin = 'human' AND old.body IS NOT NULL BEGIN
        DELETE FROM wm_prompt_fts WHERE rowid = old.id;
      END;
      INSERT OR IGNORE INTO wm_schema(version) VALUES (1);
      CREATE TABLE IF NOT EXISTS wm_blocks (
        stream_id INTEGER NOT NULL REFERENCES wm_streams(id) ON DELETE CASCADE,
        generation INTEGER NOT NULL,
        byte_start INTEGER NOT NULL,
        byte_length INTEGER NOT NULL,
        digest TEXT NOT NULL,
        PRIMARY KEY (stream_id, generation, byte_start)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS wm_blocked_sessions (
        session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS wm_excluded_directories (
        directory TEXT PRIMARY KEY
      ) WITHOUT ROWID;

      -- Version 1 cached original text without the new integrity and ownership checks.
      -- Revoke enrollment before any background worker can repopulate the projection.
      DELETE FROM wm_streams;
      DELETE FROM wm_records;
      DELETE FROM wm_prompt_fts;
      DELETE FROM wm_enrollment;

      CREATE TRIGGER IF NOT EXISTS wm_session_ownership_update
      AFTER UPDATE OF source, provider, cwd, metadata ON sessions
      WHEN NEW.source IS NOT OLD.source OR NEW.provider IS NOT OLD.provider
        OR NEW.cwd IS NOT OLD.cwd OR
        EXISTS (SELECT 1 FROM json_each(
          '["$.origin","$.initiator","$.orca_task_id","$.dispatch_id","$.bot_run_id"]'
        ) AS key WHERE
          json_extract(CASE WHEN json_valid(OLD.metadata) THEN OLD.metadata ELSE '{}' END, key.value)
          IS NOT
          json_extract(CASE WHEN json_valid(NEW.metadata) THEN NEW.metadata ELSE '{}' END, key.value)
        )
      BEGIN
        INSERT OR IGNORE INTO wm_blocked_sessions(session_id) VALUES (NEW.id);
        DELETE FROM wm_streams WHERE session_id = NEW.id;
      END;

      CREATE TRIGGER IF NOT EXISTS wm_remote_registration_delete
      AFTER DELETE ON remote_sources BEGIN
        INSERT OR IGNORE INTO wm_blocked_sessions(session_id)
          SELECT id FROM sessions WHERE source = OLD.id;
        DELETE FROM wm_streams WHERE source = OLD.id;
        DELETE FROM wm_enrollment WHERE source = OLD.id;
      END;

      CREATE TRIGGER IF NOT EXISTS wm_remote_registration_replace
      AFTER UPDATE ON remote_sources
      WHEN NEW.host IS NOT OLD.host OR NEW.ssh_port IS NOT OLD.ssh_port
        OR NEW.identity_file IS NOT OLD.identity_file OR NEW.remote_home IS NOT OLD.remote_home
        OR NEW.remote_codex_home IS NOT OLD.remote_codex_home
        OR NEW.remote_codex_home_alt IS NOT OLD.remote_codex_home_alt
        OR NEW.remote_agy_home IS NOT OLD.remote_agy_home
        OR NEW.remote_agy_home_alt IS NOT OLD.remote_agy_home_alt
        OR NEW.remote_opencode_home IS NOT OLD.remote_opencode_home
      BEGIN
        INSERT OR IGNORE INTO wm_blocked_sessions(session_id)
          SELECT id FROM sessions WHERE source = OLD.id;
        DELETE FROM wm_streams WHERE source = OLD.id;
        DELETE FROM wm_enrollment WHERE source = OLD.id;
      END;
      INSERT OR IGNORE INTO wm_schema(version) VALUES (2);
    `);
  })();
}

module.exports = { migrateWorkMemory };
