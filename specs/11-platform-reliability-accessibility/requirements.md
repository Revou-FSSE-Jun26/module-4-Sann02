# Platform reliability and accessibility requirements

### Requirement 18: Platform Reliability, Accessibility, and Scope

**User Story:** As a User, I want the application to remain secure, recoverable, and usable with different input methods, so that I can rely on it for team work.

#### Acceptance Criteria

1. THE RevoTask SHALL require HTTPS, set Secure/HttpOnly/SameSite cookies, enforce CSRF tokens on state-changing requests, set a restrictive CSP, allow only configured CORS origins, and SHALL NOT log credentials, tokens, email addresses, or user-authored content. Rate limits SHALL follow Requirements 1.11, 2.3, 2.9, 4.8, 6.15, 10.12, and 12.10. A request rejected for exceeding a rate limit SHALL return HTTP 429 with code RATE_LIMITED.
2. THE RevoTask SHALL encrypt traffic and backups, create daily backups, retain them for 30 days, and verify restoration quarterly. Availability target SHALL be [OPEN: availability]; recovery point objective SHALL be [OPEN: RPO]; recovery time objective SHALL be [OPEN: RTO].
3. THE RevoTask SHALL support the latest two stable versions of Chrome, Edge, Firefox, and Safari at release time and meet WCAG 2.2 AA for core workflows, including touch operation on supported mobile browsers [OPEN: mobile browser versions].
4. THE RevoTask SHALL provide keyboard and touch alternatives for drag-and-drop card and column movement; each move result SHALL be announced to assistive technology.
5. THE RevoTask SHALL support at most 100 Boards per User, 50 Columns per Board, 1,000 Cards per Column, and 10,000 active Cards per Board. A User's board cap SHALL count boards created or joined. Board creation or invitation acceptance at the cap SHALL return HTTP 409 with code BOARD_LIMIT_REACHED and create no Board or membership; an Invitation remains pending. Column and Card creation at their respective caps SHALL return HTTP 409 COLUMN_LIMIT_REACHED or CARD_LIMIT_REACHED and create no resource. Board member and pending-invitation capacities are defined in Requirement 6.14.
6. THE RevoTask SHALL retain soft-deleted boards, columns, cards, and comments for 30 days; after expiry, content SHALL be purged. Pseudonymous event metadata SHALL be retained for [OPEN: event retention period]. Notification records SHALL be retained for 90 days; successfully processed outbox records SHALL be retained for 7 days under Requirement 14.10.
7. Server response targets SHALL be measured at the 95th percentile under 100 concurrent active Users on a documented production-equivalent deployment, excluding network transit. Client-render targets SHALL measure from input event to rendered frame. Targets guarantee: search up to 10,000 cards per board; oversight up to 1,000; analytics up to 10,000. Larger-board targets are [OPEN: performance targets]. Cross-board search over up to 100 Boards has a first-page target of [OPEN: cross-board search latency target], measured at the 95th percentile under this criterion's load.
8. A Board SHALL have at most one Done_Column. Only a Board_Administrator may set or clear it. Changing the Done_Column SHALL atomically emit completion events and update Completed_At for affected active cards. Deleting the Done_Column SHALL clear its designation and SHALL NOT transfer completion state to a destination Column, including when its Cards are migrated.
9. Board_Administrators SHALL see per-user activity event counts; Board_Members SHALL see only their own count as provided by Requirement 17.12. The interface SHALL state that the metric is activity volume and is not a performance rating.
10. Account-erasure behavior and timing SHALL follow Requirement 21. Backup copies SHALL expire within the stated 30-day backup retention.
11. THE RevoTask SHALL emit security audit events for authentication failures, session revocation, role changes, invitation creation/revocation, access-denied responses, and legal erasure operator actions, retaining them for [OPEN: security event retention]. Audit events SHALL exclude secrets and user-authored content.
12. Mutating board requests SHALL follow the lock order and atomicity rule in Shared data and security rules, recheck membership/role immediately before commit, then commit or roll back all board state. A request racing a completed removal SHALL fail with HTTP 404 NOT_FOUND; a mutation that obtains the required locks and commits before removal SHALL be considered authorized and complete before the removal.
13. Account-erasure behavior SHALL follow Requirement 21.
14. Invitation and membership mutations SHALL enforce Requirement 6.14.
15. Invitation creation SHALL enforce Requirement 6.15.
16. Card and Column ordering SHALL be stored using Rank_Keys and exposed as zero-based Positions. A rank-key rebalance SHALL preserve the user-visible order and occur within the same transaction as the ordering mutation.
17. The operations and per-User, per-endpoint Idempotency_Key scope covered by Requirement 9.10 SHALL persist the key and canonical payload hash for 24 hours. A reused key with a different payload SHALL return HTTP 409 IDEMPOTENCY_KEY_REUSED; an expired key SHALL be treated as new only after its result record is purged.
18. A production service availability target of [OPEN: availability SLO] and incident objective of [OPEN: error-budget policy] SHALL be measured monthly and reported to operators.
19. Every error code and status used in these Requirements SHALL follow the normative Error Contract Appendix. Search-cursor failure behavior SHALL follow Requirement 12.2. CONFLICT is a category for HTTP 409 responses, not an error code.
20. Cross-board Search_Service performance SHALL use the single target and measurement rule in criterion 18.7.
21. A failed Transactional_Outbox event SHALL retry with exponential backoff for 24 hours, then enter a dead-letter queue and alert an operator; the source domain mutation SHALL remain committed.


### Requirement 19: Explicit Non-Goals

**User Story:** As a RevoTask delivery team, I want the release boundaries stated explicitly, so that implementation and acceptance remain focused on the agreed scope.

#### Acceptance Criteria

1. Labels, checklists, attachments, and email delivery of activity notifications SHALL NOT be implemented as part of this release.
2. Notification muting and transfer of Done_Column completion state during deletion SHALL NOT be implemented as part of this release. Account-erasure behavior SHALL follow Requirement 21.
