# Oversight and analytics implementation tasks

- [ ] 16. Implement Analytics_Service and wire the backend
  - [ ] 16.1 Implement oversight and analytics endpoints
    - `GET /boards/:id/oversight` and `GET /boards/:id/analytics` (admin only, `LEFT JOIN` zero counts, Done_Column moves from activity log, UTC half-open ranges)
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 17.9, 17.10, 18.9_

  - [ ] 16.2 Wire all routers, middleware, and jobs into the app
    - Mount every service router behind auth middleware, apply rate limits to auth, invitations, search, comments, start scheduled jobs and SSE
    - _Requirements: 2.7, 18.1_

  - [ ]* 16.3 Write integration tests for the API
    - Supertest against a test PostgreSQL: end-to-end flows, append-only `activity_log` enforcement, cascade deletion, lockout under concurrency, error-status mapping
    - Use parallel HTTP requests against real PostgreSQL to check last-administrator protection, Board_Cap, rank uniqueness, idempotency, restore-versus-cap, and erasure-versus-restore invariants.
    - Attempt `UPDATE` and `DELETE` on `activity_log` using the API database role; verify PostgreSQL denies both through privileges.
    - Add a benchmark job for Requirement 1.4's 50 ms median timing tolerance (1,000 requests per case under matched conditions).
    - Include the acceptance-criterion test matrix in the Design Document: one assertion each for 1.9, 1.10, 1.11, 2.10, 6.2, 6.3, 6.9, 6.11, 6.13, 15.8, 17.11, 17.12, 18.9, and 18.20; rolling-window limits use fake clocks.
    - Add fault-injection cases for 11.6, 14.12, and 18.21; use parallel requests against real PostgreSQL for the 18.12 removal-versus-mutation race.
    - _Requirements: 2.3, 5.5, 15.5, 18.1, 11.6, 14.12, 18.12, 18.20, 18.21_

  - [ ]* 16.5 Implement the acceptance-criterion test matrix
    - Add the exact assertions and test types from the Design Document's matrix, including fake-clock coverage for all rolling-window limits and the required PostgreSQL concurrency and fault-injection cases.
    - _Requirements: 1.9, 1.10, 1.11, 2.3, 2.9, 2.10, 4.8, 6.2, 6.3, 6.9, 6.11, 6.13, 6.15, 7.11, 10.12, 12.10, 13.7, 14.12, 15.8, 17.11, 17.12, 18.9, 18.12, 18.20, 18.21, 11.6_
