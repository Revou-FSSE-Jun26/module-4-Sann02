CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL,
  email text NOT NULL,
  email_lower text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id),
  token_hash bytea NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS single_use_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id), token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE IF NOT EXISTS email_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_id uuid NOT NULL REFERENCES single_use_tokens(id),
  recipient_email text NOT NULL, template text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz
);
CREATE TABLE IF NOT EXISTS rate_limit_events (
  id bigserial PRIMARY KEY, hashed_key bytea NOT NULL, bucket_type text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, description text NOT NULL DEFAULT '',
  time_zone text NOT NULL DEFAULT 'Asia/Jakarta', version integer NOT NULL DEFAULT 1,
  deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS board_members (
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id), role text NOT NULL CHECK(role IN ('member','administrator')),
  joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(board_id,user_id)
);
CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  normalized_email text NOT NULL, role text NOT NULL CHECK(role IN ('member','administrator')),
  status text NOT NULL DEFAULT 'pending', created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS columns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name text NOT NULL, is_done boolean NOT NULL DEFAULT false, deleted_at timestamptz,
  name_lower text NOT NULL, rank_key text COLLATE "C" NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS columns_active_name ON columns(board_id,name_lower) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS columns_done_unique ON columns(board_id) WHERE is_done AND deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), column_id uuid NOT NULL REFERENCES columns(id),
  board_id uuid NOT NULL REFERENCES boards(id), title text NOT NULL, description text NOT NULL DEFAULT '',
  due_date date, assignee_id uuid REFERENCES users(id), rank_key text COLLATE "C" NOT NULL,
  creator_id uuid, content_version integer NOT NULL DEFAULT 1, placement_version integer NOT NULL DEFAULT 1,
  completed_at timestamptz, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cards_active_rank ON cards(column_id,rank_key) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS cards_search_trgm ON cards USING gin(title gin_trgm_ops);
CREATE TABLE IF NOT EXISTS comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), card_id uuid NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author_id uuid, text text NOT NULL, version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE TABLE IF NOT EXISTS completion_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), board_id uuid NOT NULL REFERENCES boards(id), card_id uuid NOT NULL,
  actor_ref text, from_done_column_id uuid, to_done_column_id uuid, occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transactional_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_type text NOT NULL, payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz, dead_lettered_at timestamptz
);
CREATE TABLE IF NOT EXISTS idempotency_results (
  user_id uuid NOT NULL, endpoint text NOT NULL, key text NOT NULL, payload_hash bytea NOT NULL,
  result_status integer, resource_id uuid, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL, PRIMARY KEY(user_id,endpoint,key)
);
CREATE TABLE IF NOT EXISTS activity_log (
  seq bigserial PRIMARY KEY, board_id uuid, actor_id uuid, actor_pseudonym text,
  target_type text NOT NULL, target_id uuid, target_pseudonym text, action text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS security_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_type text NOT NULL,
  user_id uuid, board_id uuid, ip_hash bytea NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS tokens_user_idx ON single_use_tokens(user_id);
CREATE INDEX IF NOT EXISTS email_queue_due_idx ON email_queue(next_attempt_at) WHERE sent_at IS NULL;
CREATE INDEX IF NOT EXISTS board_members_user_idx ON board_members(user_id);
CREATE INDEX IF NOT EXISTS columns_board_rank_idx ON columns(board_id,rank_key) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS cards_board_idx ON cards(board_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS comments_card_created_idx ON comments(card_id,created_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS security_audit_user_board_idx ON security_audit_events(board_id,user_id) WHERE user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION reject_activity_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'activity_log is append-only'; END $$;
DROP TRIGGER IF EXISTS activity_log_no_mutation ON activity_log;
CREATE TRIGGER activity_log_no_mutation BEFORE UPDATE OR DELETE ON activity_log
FOR EACH ROW EXECUTE FUNCTION reject_activity_mutation();
