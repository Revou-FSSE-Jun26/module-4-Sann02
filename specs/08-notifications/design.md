# Notifications design

### Notification_Service (R14)

`GET /notifications?cursor=`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all`, and `GET /notifications/stream` (SSE). SSE uses the session cookie, a 25-second heartbeat, and event cursors retained for 24 hours. Mutations write transactional outbox rows atomically; notification creation and delivery retry with exponential backoff for 24 hours, then enter a dead-letter queue and alert an operator. Successfully processed outbox rows are retained for 7 days. Recipients follow the commit-time recipient rules in Requirement 14.1, exclude the actor, and are deduplicated by User ID per event. For an address without a verified account, transactional email is the invite notification; a RevoTask Notification is created when a verified matching account first exists. Board access is rechecked for reads and live delivery. Muting is a non-goal. Notifications older than 90 days are deleted within 24 hours.

The browser opens one multiplexed SSE stream per tab, carrying authorized events for all of that user's active Board memberships. After authenticating the session cookie, the API replays `board_events` after the supplied cursor, then listens for PostgreSQL `LISTEN/NOTIFY` fan-out and rechecks membership before sending each event. Each NOTIFY payload contains only `board_id` and `seq`; the API reads event details from `board_events`. The listener uses a dedicated PostgreSQL connection that bypasses any transaction-mode pooler. Use HTTP/2 for concurrent browser streams. Close streams on session expiry or membership removal. If SSE is unavailable, the client polls for board events every 3 seconds, preserving the 5-second delivery target.


### Property 49: Notification recipients are deduplicated and exclude the actor
For any domain event and board state, `notificationRecipients` returns a set (no duplicates) of user ids, each of which is a qualifying recipient for at least one reason, and never includes the id of the user who performed the triggering action — even when multiple reasons (e.g., mentioned and assigned) would otherwise apply to the same user.
**Validates: Requirements 14.1, 14.2**


### Property 50: Notification listing and unread count are consistent with stored state
For any user's notification set, listing returns them in stable descending creation-time order in cursor pages of at most 50, with an empty page after exhaustion; the unread-count function returns exactly the count of entries with `read === false`, as a non-negative integer.
**Validates: Requirements 14.3, 14.4**


### Property 51: Marking read is idempotent and marking-all zeroes the unread count
For any notification, marking it read sets `read = true`, and marking an already-read notification again leaves it `read = true` with no error (`markRead` is idempotent: `markRead(markRead(x)) === markRead(x)`). For any user's notification set, marking all as read results in every entry having `read = true` and an unread count of 0.
**Validates: Requirements 14.5, 14.6**


### Property 52: Notification access is owner-only
For any notification and any user who is not its addressee, reading it, listing it, or marking it read is rejected with an authorization error and the notification is unchanged; for any nonexistent notification id, the request is rejected with a not-found error.
**Validates: Requirements 14.8, 14.9**


### Property 53: Retention sweeps remove exactly the aged records
For any set of notifications and a given `now`, the 90-day retention sweep removes exactly the notifications older than 90 days and leaves all others untouched. Soft-deleted content is purged after 30 days; pseudonymous event metadata is purged only after the configured Requirement 18.6 retention period has elapsed. Successfully processed outbox records are retained for 7 days.
**Validates: Requirements 14.10, 18.6**


### Property 54: Notification push outcome never affects persisted read-state
For any notification, whether live delivery succeeds, fails, or is never attempted (no open connection), the stored notification is created the same way and remains unread until explicitly marked read.
**Validates: Requirements 14.11**
