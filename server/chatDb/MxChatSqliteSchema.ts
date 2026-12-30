import os from 'node:os';
import path from 'node:path';
import type { SqliteDatabaseLike } from './nodeSqliteTypes';

export function resolveCanonicalChatDbPath(): string {
  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdgData, 'matrixel', 'matrixel-chats-web.sqlite');
}

export const MX_CHAT_SQLITE_DDL = `
CREATE TABLE IF NOT EXISTS chats (
  chat_id             TEXT PRIMARY KEY,
  folder_name         TEXT NOT NULL DEFAULT '',
  title               TEXT NOT NULL,
  model_id            TEXT NOT NULL DEFAULT '',
  topic_description   TEXT NOT NULL DEFAULT '',
  is_trash_chat       INTEGER NOT NULL DEFAULT 0,
  pinned              INTEGER NOT NULL DEFAULT 0,
  sort_rank           INTEGER NOT NULL DEFAULT 999999,
  next_block_seq      INTEGER NOT NULL DEFAULT 1,
  server_seq          INTEGER NOT NULL DEFAULT 0,
  last_preview        TEXT NOT NULL DEFAULT '',
  meta_json           TEXT NOT NULL DEFAULT '{}',
  created_at_ms       INTEGER NOT NULL,
  updated_at_ms       INTEGER NOT NULL,
  archived_at_ms      INTEGER,
  deleted_at_ms       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_chats_folder_order
  ON chats(folder_name, deleted_at_ms, archived_at_ms, pinned DESC, sort_rank ASC, updated_at_ms DESC);

CREATE TABLE IF NOT EXISTS komp_blocks (
  komp_block_id       TEXT PRIMARY KEY,
  chat_id             TEXT NOT NULL REFERENCES chats(chat_id) ON DELETE CASCADE,
  level               INTEGER NOT NULL DEFAULT 1,
  summary_text        TEXT NOT NULL,
  span_start_ms       INTEGER NOT NULL,
  span_end_ms         INTEGER NOT NULL,
  needs_refresh       INTEGER NOT NULL DEFAULT 0,
  created_at_ms       INTEGER NOT NULL,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_komp_blocks_chronology
  ON komp_blocks(chat_id, deleted_at_ms, span_start_ms ASC, span_end_ms ASC);

CREATE TABLE IF NOT EXISTS message_blocks (
  block_id            TEXT PRIMARY KEY,
  chat_id             TEXT NOT NULL REFERENCES chats(chat_id) ON DELETE CASCADE,
  komp_block_id       TEXT REFERENCES komp_blocks(komp_block_id) ON DELETE SET NULL,
  block_timestamp_ms  INTEGER NOT NULL,
  block_seq           INTEGER NOT NULL,
  time_state          INTEGER NOT NULL DEFAULT 2,
  mono_ms             INTEGER,
  boot_id             TEXT,
  topic_tag           TEXT,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_message_blocks_chronology
  ON message_blocks(chat_id, deleted_at_ms, block_timestamp_ms ASC, block_seq ASC);

CREATE INDEX IF NOT EXISTS idx_message_blocks_komp
  ON message_blocks(komp_block_id);

CREATE TABLE IF NOT EXISTS user_messages (
  message_id          TEXT PRIMARY KEY,
  block_id            TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
  author_id           TEXT NOT NULL DEFAULT '',
  author_label        TEXT NOT NULL DEFAULT '',
  input_mode          TEXT NOT NULL DEFAULT 'text',
  content             TEXT NOT NULL,
  attachments_json    TEXT,
  meta_json           TEXT,
  created_at_ms       INTEGER NOT NULL,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_messages_one_active
  ON user_messages(block_id) WHERE deleted_at_ms IS NULL;

CREATE TABLE IF NOT EXISTS ai_messages (
  message_id          TEXT PRIMARY KEY,
  block_id            TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
  seq_in_block        INTEGER NOT NULL DEFAULT 0,
  model_id            TEXT NOT NULL DEFAULT '',
  provider            TEXT NOT NULL DEFAULT '',
  content             TEXT NOT NULL,
  reasoning           TEXT,
  duration_ms         INTEGER NOT NULL DEFAULT 0,
  prompt_tokens       INTEGER NOT NULL DEFAULT 0,
  completion_tokens   INTEGER NOT NULL DEFAULT 0,
  tool_calls_json     TEXT,
  attachments_json    TEXT,
  meta_json           TEXT,
  created_at_ms       INTEGER NOT NULL,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_block
  ON ai_messages(block_id, deleted_at_ms, seq_in_block ASC, created_at_ms ASC);


CREATE TABLE IF NOT EXISTS status_reports (
  report_id           TEXT PRIMARY KEY,
  block_id            TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
  ref_message_id      TEXT,
  seq_in_block        INTEGER NOT NULL DEFAULT 0,
  report_kind         TEXT NOT NULL DEFAULT 'notice',
  placement           TEXT NOT NULL DEFAULT 'after',
  content             TEXT NOT NULL,
  meta_json           TEXT,
  created_at_ms       INTEGER NOT NULL,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_status_reports_block
  ON status_reports(block_id, deleted_at_ms, seq_in_block ASC, created_at_ms ASC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_status_one_model_switch_per_ref
  ON status_reports(block_id, COALESCE(ref_message_id, ''))
  WHERE report_kind = 'model_switch' AND deleted_at_ms IS NULL;

CREATE TRIGGER IF NOT EXISTS trg_outbox_status_upsert
AFTER INSERT ON status_reports
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  SELECT 'message_block', NEW.block_id, mb.chat_id, 'upsert'
    FROM message_blocks mb WHERE mb.block_id = NEW.block_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_outbox_status_update
AFTER UPDATE ON status_reports
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  SELECT 'message_block', NEW.block_id, mb.chat_id, 'upsert'
    FROM message_blocks mb WHERE mb.block_id = NEW.block_id;
END;

CREATE TABLE IF NOT EXISTS chat_folders (
  name                TEXT PRIMARY KEY,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  expanded            INTEGER NOT NULL DEFAULT 1,
  created_at          INTEGER NOT NULL DEFAULT 0,
  default_model_id    TEXT NOT NULL DEFAULT '',
  system_prompt       TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS os_settings (
  key                 TEXT PRIMARY KEY,
  val                 TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS block_move_batches (
  batch_id            TEXT PRIMARY KEY,
  folder_name         TEXT NOT NULL,
  operation_mode      TEXT NOT NULL,
  description         TEXT NOT NULL,
  created_at_ms       INTEGER NOT NULL,
  undone_at_ms        INTEGER
);

CREATE TABLE IF NOT EXISTS block_move_items (
  batch_id            TEXT NOT NULL REFERENCES block_move_batches(batch_id) ON DELETE CASCADE,
  block_id            TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
  from_chat_id        TEXT NOT NULL,
  to_chat_id          TEXT NOT NULL,
  prev_komp_block_id  TEXT,
  PRIMARY KEY (batch_id, block_id)
);

CREATE TABLE IF NOT EXISTS chat_audit_log (
  log_id              INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at_ms       INTEGER NOT NULL,
  actor               TEXT NOT NULL,
  action              TEXT NOT NULL,
  chat_id             TEXT NOT NULL DEFAULT '',
  target_id           TEXT NOT NULL DEFAULT '',
  detail_json         TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_chat_audit_chat_time
  ON chat_audit_log(chat_id, created_at_ms DESC);

CREATE TABLE IF NOT EXISTS vault_kv (
  key                 TEXT PRIMARY KEY,
  value_json          TEXT NOT NULL,
  updated_at_ms       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_outbox (
  local_seq           INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type         TEXT NOT NULL,
  entity_id           TEXT NOT NULL,
  chat_id             TEXT NOT NULL DEFAULT '',
  op                  TEXT NOT NULL,
  queued_at_mono_ms   INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sync_outbox_entity
  ON sync_outbox(entity_type, entity_id);

CREATE TRIGGER IF NOT EXISTS trg_auto_hide_empty_block_after_user
AFTER UPDATE OF deleted_at_ms ON user_messages
WHEN NEW.deleted_at_ms IS NOT NULL
BEGIN
  UPDATE message_blocks
     SET deleted_at_ms = NEW.deleted_at_ms, updated_at_ms = NEW.deleted_at_ms
   WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL
     AND NOT EXISTS (SELECT 1 FROM user_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL)
     AND NOT EXISTS (SELECT 1 FROM ai_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL);
END;

CREATE TRIGGER IF NOT EXISTS trg_auto_hide_empty_block_after_ai
AFTER UPDATE OF deleted_at_ms ON ai_messages
WHEN NEW.deleted_at_ms IS NOT NULL
BEGIN
  UPDATE message_blocks
     SET deleted_at_ms = NEW.deleted_at_ms, updated_at_ms = NEW.deleted_at_ms
   WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL
     AND NOT EXISTS (SELECT 1 FROM user_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL)
     AND NOT EXISTS (SELECT 1 FROM ai_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL);
END;

CREATE TRIGGER IF NOT EXISTS trg_outbox_chats_upsert
AFTER INSERT ON chats
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  VALUES ('chat', NEW.chat_id, NEW.chat_id, CASE WHEN NEW.deleted_at_ms IS NOT NULL THEN 'delete' ELSE 'upsert' END);
END;

CREATE TRIGGER IF NOT EXISTS trg_outbox_chats_update
AFTER UPDATE ON chats
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  VALUES ('chat', NEW.chat_id, NEW.chat_id, CASE WHEN NEW.deleted_at_ms IS NOT NULL THEN 'delete' ELSE 'upsert' END);
END;

CREATE TRIGGER IF NOT EXISTS trg_outbox_blocks_upsert
AFTER INSERT ON message_blocks
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  VALUES ('message_block', NEW.block_id, NEW.chat_id, 'upsert');
END;

CREATE TRIGGER IF NOT EXISTS trg_outbox_blocks_update
AFTER UPDATE ON message_blocks
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  VALUES ('message_block', NEW.block_id, NEW.chat_id, CASE WHEN NEW.deleted_at_ms IS NOT NULL THEN 'delete' ELSE 'upsert' END);
END;

CREATE TRIGGER IF NOT EXISTS trg_outbox_komp_upsert
AFTER INSERT ON komp_blocks
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  VALUES ('komp_block', NEW.komp_block_id, NEW.chat_id, 'upsert');
END;

CREATE TRIGGER IF NOT EXISTS trg_outbox_komp_update
AFTER UPDATE ON komp_blocks
BEGIN
  INSERT INTO sync_outbox(entity_type, entity_id, chat_id, op)
  VALUES ('komp_block', NEW.komp_block_id, NEW.chat_id, CASE WHEN NEW.deleted_at_ms IS NOT NULL THEN 'delete' ELSE 'upsert' END);
END;
`;

export function initializeChatSqliteSchema(db: SqliteDatabaseLike): void {
  db.exec(MX_CHAT_SQLITE_DDL);
}
