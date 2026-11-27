# Profile and identity implementation tasks

- [ ] 9. Implement Profile_Service
  - [ ] 9.1 Implement profile endpoints
    - `GET /me`, `PATCH /me`, `PUT /me/avatar` (decode and re-encode to PNG/JPEG via `BlobStore`, replace old avatar only after success), `PUT /me/password` (invalidate other sessions in one transaction), email change with verification link, `GET /users/:id` with shared-board visibility and indistinguishable denial
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11_

  - [ ]* 9.2 Write property test for avatar validation
    - **Property 19: Avatar acceptance matches the format/size/dimension rule**
    - **Validates: Requirements 4.3, 4.4**

  - [ ]* 9.3 Write property test for password change
    - **Property 20: Password change requires the correct current password and a valid new password**
    - **Validates: Requirements 4.5, 4.6, 4.7**

  - [ ]* 9.4 Write property test for email change
    - **Property 21: Email change only takes effect after verification**
    - **Validates: Requirements 4.8, 4.9**

  - [ ]* 9.5 Write property test for profile visibility
    - **Property 22: Cross-board profile visibility is exactly share-based**
    - **Validates: Requirements 4.10, 4.11**
