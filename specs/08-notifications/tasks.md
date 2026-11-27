# Notifications implementation tasks

- [ ] 15. Implement Notification_Service
  - [ ] 15.1 Implement Phase 2 outbox worker, notification delivery, SSE, and invitation email
    - Process Phase 1 transactional outbox rows with retries/dead-lettering; add notification list (pages of 50), unread count, mark read, mark all read, owner-only access, SSE with membership recheck, push after commit, non-fatal push failure, and transactional invitation email delivery
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9, 14.11_

  - [ ] 15.2 Implement scheduled retention jobs
    - Delete notifications older than 90 days, tombstone log entries older than 1 year, expired sessions
    - _Requirements: 14.10, 18.6_

  - [ ]* 15.3 Write property test for notification listing and unread count
    - **Property 50: Notification listing and unread count are consistent with stored state**
    - **Validates: Requirements 14.3, 14.4**

  - [ ]* 15.4 Write property test for mark-read
    - **Property 51: Marking read is idempotent and marking-all zeroes the unread count**
    - **Validates: Requirements 14.5, 14.6**

  - [ ]* 15.5 Write property test for notification ownership
    - **Property 52: Notification access is owner-only**
    - **Validates: Requirements 14.8, 14.9**

  - [ ]* 15.6 Write property test for retention sweeps
    - **Property 53: Retention sweeps remove exactly the aged records**
    - **Validates: Requirements 14.10, 18.6**

  - [ ]* 15.7 Write property test for push independence
    - **Property 54: Notification push outcome never affects persisted read-state**
    - **Validates: Requirements 14.11**
