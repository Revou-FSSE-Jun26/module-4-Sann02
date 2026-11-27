# Authentication implementation tasks

- [ ] 8. Implement Auth_Service
  - [ ] 8.1 Implement registration, login, logout, sessions, and auth middleware
    - argon2id hashing, breached-password check that fails closed, uniqueness on normalized email, generic login error with dummy-hash timing equalization, account/IP rate limiting with expiring blocks, opaque tokens stored as SHA-256 hashes, 30-minute idle and 30-day absolute expiry, per-session logout
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_

  - [ ] 8.2 Implement password reset tokens
    - Single-use tokens expiring within 30 minutes; password change via current password or valid token
    - _Requirements: 2.9_

  - [ ]* 8.3 Write property test for registration errors
    - **Property 4: Registration reports exactly the invalid fields and never echoes the password**
    - **Validates: Requirements 1.5, 1.8**

  - [ ]* 8.4 Write property test for duplicate email registration
    - **Property 5: Duplicate email registration leaves state unchanged**
    - **Validates: Requirements 1.4**

  - [ ]* 8.5 Write property test for login failure indistinguishability
    - **Property 6: Login failure is indistinguishable and leaves no session**
    - **Validates: Requirements 2.2**

  - [ ]* 8.6 Write property test for login rate limiting
    - **Property 7: Login rate limiting always recovers and resets on success**
    - **Validates: Requirements 2.3, 2.4**

  - [ ]* 8.7 Write property test for logout
    - **Property 8: Logout invalidates exactly one session**
    - **Validates: Requirements 2.5**

  - [ ]* 8.8 Write property test for session validity
    - **Property 9: Session validity is a pure function of time**
    - **Validates: Requirements 2.6**

  - [ ]* 8.9 Write property test for reset tokens
    - **Property 10: Password-reset tokens are single-use and time-boxed**
    - **Validates: Requirements 2.9**

  - [ ]* 8.10 Write property test for invalid tokens
    - **Property 11: Invalid session tokens never mutate state**
    - **Validates: Requirements 2.7**

  - [ ]* 8.11 Write property test for token resolution
    - **Property 12: Valid tokens resolve to their owning user**
    - **Validates: Requirements 2.8**

  - [ ] 8.12 Implement Phase 1 verification and password-reset email queue sender
    - Send verification and password-reset messages from `email_queue`; provide a development mailer that prints the generated link to local developer output only, never production/application logs. Retry delivery only until the token expires.
    - _Requirements: 1.1, 1.9, 2.9, 18.1_
