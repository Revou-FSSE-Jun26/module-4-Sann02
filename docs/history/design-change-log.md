# Design Change Log

## Stage 1 — Schema

| Label | Change |
|---|---|
| D1 | Chose one API instance for the first release, PostgreSQL state, LISTEN/NOTIFY fan-out, and documented Redis/multiple-instance upgrade path. |
| D6 | Fixed stack choices to Kysely, local disk behind `BlobStore`, and `node-cron` with a PostgreSQL advisory lock. |
| S1 | Added active partial uniqueness for column names/ranks and card ranks, fractional ordering support, and restore conflict/parent/assignee/completion rules. |
| S2 | Added single-use token, separate email queue, rolling rate-limit event, and erasure-request tables. |
| S3 | Added ID-only `board_events` for 24-hour SSE replay. |
| S4 | Added the notification/outbox event uniqueness rule, `SKIP LOCKED` worker claim, and verified-account invitation notification trigger behavior. |
| S5 | Specified base-62 fractional indexing with `COLLATE "C"`, symmetric active rank constraints, and rebalance metadata behavior. |
| S6 | Added pending invitation partial uniqueness and request-time verified-email acceptance authorization. |
| S7 | Added required user, unread notification, invitation, session, comment, completion-event, and active content indexes. |
| S8 | Added the identity-reference inventory and index plan, D3 pseudonym rewrite, minimal idempotency result, and append-only activity-log database privileges with `SECURITY DEFINER` rewrite/purge functions. |

## Stage 1 review notes

- The restore-time `completed_at` rule is now set by the user's decision. Proposed `RESTORE_CONFLICT` wording for Requirement 20 and the Error Contract Appendix is pending user review; requirements have not been changed.
- Requirement conflicts: none identified. The requirements specify date-only due dates; the stale UTC-instant property text is corrected in Stage 4.
- Requirements were read from `.kiro/specs/revotask-kanban-board/requirements.md`; that file was not edited.

## Stage 2 — Flows

| Label | Change |
|---|---|
| F1 | Rewrote the request transaction as READ COMMITTED, lock Board row, read membership/role, compute, write, commit; serialization is per Board. |
| F2 | Specified SSE replay from `board_events`, PostgreSQL LISTEN/NOTIFY fan-out, one multiplexed stream per tab, HTTP/2, session/membership closure, and 4-second polling fallback. |
| F3 | Documented User-then-Board lock ordering for restore and erasure, including the post-lock sole-administrator recheck. |
| F4 | Added an idempotency claim before mutation work, uniqueness-based in-flight serialization, and canonical payload hashing including the resource ID. |
| F5 | Added CSRF, CSP, CORS, HSTS, `__Host-` cookie, POST token confirmation, timing equalization, Argon2 concurrency cap, authenticated avatar reads, metadata-first dimension checks, and global invitation throttling. |
| F6 | Specified Unicode full case folding, LIKE escaping, trigram limitations for terms under 3 characters, and `COLLATE "C"` Board-name ordering. |
| F7 | Defined foreground user actions for session touch, excluded background refetch and unread-count polling, and limited `last_seen_at` writes to once per minute. |
| F8 | Added active-resource views as the required repository read boundary and required active checks for mutations. |

## Stage 2 review notes

- New `[OPEN]` items: maximum concurrent Argon2id hashes; global invitation cap and rolling window; proposed `RESTORE_CONFLICT` pending user approval of the Requirement 20 and appendix wording.
- Requirement conflicts: none for due-date instants. Requirements 12.3, 13.4, 13.5, and 17.3 use local date/Done semantics; 17.4's UTC interval is for timestamped analytics events.
- The workspace has no `.git` directory, so the requested Stage 1 commit could not be created (`git rev-parse --show-toplevel` reports “not a git repository”).
