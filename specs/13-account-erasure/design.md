# Account erasure design

### Account Erasure (R21)

Only the account owner may request erasure after password re-entry; self-service erasure is rejected with 409 LAST_ADMINISTRATOR while the owner is the sole administrator of any Board. The operation removes memberships and assignments, disables login, removes profile/avatar/email/display name, revokes pending Invitations addressed to the normalized email or created by the user before email release, and removes the user from restoration snapshots. Cards and Comments/content remain under per-board pseudonyms. The 30-day completion period remains provisional pending legal confirmation. Legal/operator erasure is a separate audited procedure.

Erasure first locks the target User row, then locks every affected Board row in ascending Board ID order. After acquiring all locks, it rechecks that the User is not the sole administrator of any affected Board; if any Board would have no administrator, it returns HTTP 409 LAST_ADMINISTRATOR with no changes. It then performs the erasure rewrite and membership, assignment, invitation, session, and profile changes atomically.


### Property 70: Erasure preserves board-scoped pseudonymization and administrator invariants
For any User erasure request, a sole-Board_Administrator request returns HTTP 409 LAST_ADMINISTRATOR and leaves all state unchanged. An accepted erasure atomically revokes sessions, memberships, assignments, and invitations; removes identifying profile/avatar data; and rewrites retained identity references to fresh per-Board pseudonyms without a retained mapping or changes to event semantics. The normalized email is not reusable until erasure completes.
**Validates: Requirements 21.1–21.5**
