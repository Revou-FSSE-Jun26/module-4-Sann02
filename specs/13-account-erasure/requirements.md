# Account erasure requirements

### Requirement 21: Account Erasure

**User Story:** As an account owner, I want my account erased, so that my identifying account data is removed while board content is retained without identifying authorship.

#### Acceptance Criteria

1. WHEN a User requests erasure of their own account after re-entering their password, THE RevoTask SHALL accept the request unless that User is the sole Board_Administrator of any Board; in that case it SHALL return HTTP 409 LAST_ADMINISTRATOR and make no changes. The sole-administrator check and accepted erasure SHALL be atomic across affected Boards. No Board_Administrator may request erasure of another User. Legal erasure SHALL use a separate audited operator procedure under Requirement 18.11.
2. WHEN erasure is accepted, THE RevoTask SHALL revoke all Sessions, remove the User's memberships and assignments, disable login, remove the User's profile, avatar, normalized email, and display name, and complete these changes within [OPEN: provisional 30 days; confirm against legal requirements]. The normalized email SHALL NOT be released for re-registration until erasure completion.
3. WHEN erasure is accepted, THE RevoTask SHALL revoke all pending Invitations addressed to the User's normalized email and all pending Invitations created by that User before releasing the email for re-registration. This revocation SHALL complete atomically with the erasure request.
4. WHEN erasure is accepted, THE RevoTask SHALL retain the User's Cards and Comments and their content and remove identifying profile, avatar, email, and display-name fields. Erasure MAY replace the Card creator, Comment author, and Activity_Log actor/target identity references with non-reversible Per_Board_Pseudonym IDs, consistently within a Board and differently across Boards; this replacement SHALL NOT alter event time, action type, target semantics, or non-content metadata.
5. WHEN erasure is accepted for a User included in a Board restoration membership snapshot, THE Board_Service SHALL remove that User's User ID, role, and join date from that snapshot. Requirement 20 SHALL reinstate only users remaining in the snapshot, so an erased User SHALL be excluded by absence.
