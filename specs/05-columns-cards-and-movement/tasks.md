# Columns, cards and movement implementation tasks

- [ ] 11. Implement Column_Service
  - [ ] 11.1 Implement column endpoints and Done_Column management
    - Create, rename, move, delete with destination, administrator-only set/clear Done_Column, activity log entries
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 15.2, 18.8_

  - [ ]* 11.2 Write property test for resource limits
    - **Property 61: Per-resource limits are enforced exactly at the boundary with no partial writes**
    - **Validates: Requirements 18.5**

  - [ ]* 11.3 Write property test for Done_Column
    - **Property 62: At most one Done_Column per board, administrator-only**
    - **Validates: Requirements 18.8**


- [ ] 12. Implement Card_Service
  - [ ] 12.1 Implement card create, read, update, delete with ETag versioning
    - Partial update, `dueDate: null` clearing, creator-or-admin deletion with renumbering, 409 on stale version, activity log entries
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 15.1, 16.6_

  - [ ] 12.2 Implement the card move endpoint
    - Board-row lock for serialization, idempotency key storage (24 h), same-position no-op without log entry, move log with source and destination
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.9, 9.10, 9.11_

  - [ ]* 12.3 Write property test for card creation and update
    - **Property 30: Card creation and partial update preserve untouched fields**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4**

  - [ ]* 12.4 Write property test for due dates
    - **Property 31: Due-date clearing and date-only parsing are exact**
    - **Validates: Requirements 8.5**

  - [ ]* 12.5 Write property test for card deletion
    - **Property 32: Card soft deletion preserves rank order and respects authorization**
    - **Validates: Requirements 8.6, 8.9, 16.6**
