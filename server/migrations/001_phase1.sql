-- Phase 1 schema. Phase 1 tables have no foreign keys to later-phase tables.
-- Deferred to later migrations: notifications, board_events, board_delete_snapshots,
-- restore_memberships, restore_authority, done_column_guard, erasure_requests,
-- erasure_identity_inventory, active_* views, and indexes that depend on them.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text,
  email text,
  email_lower text UNIQUE,
  password_hash text,
  avatar_key text,
  email_verified_at timestamptz,
  erased_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS single_use_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('verification','password_reset','email_change')),
  user_id uuid NOT NULL REFERENCES users(id),
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  pending_email text
);

-- Separate from transactional_outbox: the outbox never contains email addresses.
CREATE TABLE IF NOT EXISTS email_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id uuid NOT NULL REFERENCES single_use_tokens(id),
  recipient_email text NOT NULL,
  template text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  sent_at timestamptz,
  dead_lettered_at timestamptz
);

CREATE TABLE IF NOT EXISTS rate_limit_events (
  id bigserial PRIMARY KEY,
  hashed_key bytea NOT NULL,
  bucket_type text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  time_zone text NOT NULL DEFAULT 'Asia/Jakarta',
  version integer NOT NULL DEFAULT 1,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS board_members (
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('member','administrator')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, user_id)
);

-- created_by has no FK by design (identity reference is rewritten on erasure).
CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  normalized_email text NOT NULL,
  role text NOT NULL CHECK (role IN ('member','administrator')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','declined','revoked','expired')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS columns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_done boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  name_lower text NOT NULL,
  rank_key text COLLATE "C" NOT NULL
);

-- creator_id has no user FK so it can be pseudonymized on erasure.
CREATE TABLE IF NOT EXISTS cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  column_id uuid NOT NULL REFERENCES columns(id),
  board_id uuid NOT NULL REFERENCES boards(id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  due_date date,
  assignee_id uuid REFERENCES users(id),
  rank_key text COLLATE "C" NOT NULL,
  creator_id uuid,
  creator_pseudonym text,
  content_version integer NOT NULL DEFAULT 1,
  placement_version integer NOT NULL DEFAULT 1,
  completed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- author_id has no user FK so it can be pseudonymized on erasure.
CREATE TABLE IF NOT EXISTS comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author_id uuid,
  author_pseudonym text,
  text text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz
);

-- Immutable transition history. card_id has no FK (declared design).
CREATE TABLE IF NOT EXISTS completion_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id),
  card_id uuid NOT NULL,
  actor_ref text,
  from_done_column_id uuid,
  to_done_column_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

-- ID-only payloads; no email addresses.
CREATE TABLE IF NOT EXISTS transactional_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  dead_lettered_at timestamptz
);

-- Status and resource ID only; retained 24 hours.
CREATE TABLE IF NOT EXISTS idempotency_results (
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  key text NOT NULL,
  payload_hash bytea NOT NULL,
  result_status integer,
  resource_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, endpoint, key)
);

-- No FKs on board_id/actor_id/target_id: retained events outlive Boards and identities.
CREATE TABLE IF NOT EXISTS activity_log (
  seq bigserial PRIMARY KEY,
  board_id uuid,
  actor_id uuid,
  actor_pseudonym text,
  target_type text NOT NULL,
  target_id uuid,
  target_pseudonym text,
  action text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ip_hash is a keyed hash, never an address.
CREATE TABLE IF NOT EXISTS security_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  user_id uuid,
  board_id uuid,
  ip_hash bytea NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

-- Active-row uniqueness and Done_Column guard
CREATE UNIQUE INDEX IF NOT EXISTS columns_active_name ON columns(board_id, name_lower) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS columns_active_rank ON columns(board_id, rank_key) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS columns_done_unique ON columns(board_id) WHERE is_done;
CREATE UNIQUE INDEX IF NOT EXISTS cards_active_rank ON cards(column_id, rank_key) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS invitations_pending_unique ON invitations(board_id, normalized_email) WHERE status = 'pending';

-- Lookups
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS tokens_user_idx ON single_use_tokens(user_id);
CREATE INDEX IF NOT EXISTS email_queue_token_idx ON email_queue(token_id);
CREATE INDEX IF NOT EXISTS email_queue_due_idx ON email_queue(next_attempt_at) WHERE sent_at IS NULL AND dead_lettered_at IS NULL;
CREATE INDEX IF NOT EXISTS rate_limit_lookup_idx ON rate_limit_events(bucket_type, hashed_key, occurred_at);
CREATE INDEX IF NOT EXISTS board_members_user_idx ON board_members(user_id);
CREATE INDEX IF NOT EXISTS invitations_email_status_idx ON invitations(normalized_email, status);
CREATE INDEX IF NOT EXISTS invitations_created_by_idx ON invitations(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS columns_board_idx ON columns(board_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS cards_board_idx ON cards(board_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS cards_assignee_idx ON cards(assignee_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS cards_board_due_idx ON cards(board_id, due_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS cards_creator_idx ON cards(creator_id) WHERE creator_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS comments_card_created_idx ON comments(card_id, created_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS comments_author_idx ON comments(author_id) WHERE author_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS completion_events_board_time_idx ON completion_events(board_id, occurred_at);
CREATE INDEX IF NOT EXISTS completion_events_actor_idx ON completion_events(board_id, actor_ref);
CREATE INDEX IF NOT EXISTS outbox_pending_idx ON transactional_outbox(next_attempt_at, created_at) WHERE processed_at IS NULL AND dead_lettered_at IS NULL;
CREATE INDEX IF NOT EXISTS outbox_recipients_gin ON transactional_outbox USING gin((payload -> 'recipientIds'));
CREATE INDEX IF NOT EXISTS idempotency_expires_idx ON idempotency_results(expires_at);
CREATE INDEX IF NOT EXISTS activity_board_order_idx ON activity_log(board_id, created_at DESC, seq DESC);
CREATE INDEX IF NOT EXISTS activity_actor_idx ON activity_log(actor_id) WHERE actor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS activity_target_idx ON activity_log(target_id) WHERE target_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS activity_metadata_gin ON activity_log USING gin(metadata jsonb_path_ops);
CREATE INDEX IF NOT EXISTS security_audit_user_board_idx ON security_audit_events(board_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS security_audit_type_time_idx ON security_audit_events(event_type, occurred_at);

-- Trigram GIN indexes for searchable text
CREATE INDEX IF NOT EXISTS cards_title_trgm ON cards USING gin(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS cards_description_trgm ON cards USING gin(description gin_trgm_ops);
CREATE INDEX IF NOT EXISTS comments_text_trgm ON comments USING gin(text gin_trgm_ops);

-- API role privileges. activity_log: INSERT/SELECT only; security_audit_events: INSERT only.
-- Erasure/retention changes run through SECURITY DEFINER functions in a later migration.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'revotask_api') THEN
    CREATE ROLE revotask_api NOLOGIN;
  END IF;
END $$;

DROP TRIGGER IF EXISTS activity_log_no_mutation ON activity_log;
DROP FUNCTION IF EXISTS reject_activity_mutation();

REVOKE ALL ON activity_log, security_audit_events FROM PUBLIC;
REVOKE ALL ON activity_log, security_audit_events FROM revotask_api;
GRANT INSERT, SELECT ON activity_log TO revotask_api;
GRANT INSERT ON security_audit_events TO revotask_api;
GRANT USAGE ON SEQUENCE activity_log_seq_seq TO revotask_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, sessions, single_use_tokens, email_queue, rate_limit_events, boards, board_members,
  invitations, columns, cards, comments, completion_events, transactional_outbox, idempotency_results
  TO revotask_api;
GRANT USAGE ON SEQUENCE rate_limit_events_id_seq TO revotask_api;
