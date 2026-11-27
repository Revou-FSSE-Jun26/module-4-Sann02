# Profile and identity design

### Profile_Service (R4)

| Endpoint | Behavior |
|---|---|
| `GET /me` | Own profile: display name, email, avatar URL, registration date. |
| `PATCH /me` `{displayName?, email?, currentPassword?}` | Validate; email changes require current-password re-authentication and verification at the new address, with a 24-hour single-use token and the shared rate limits. |
| `PUT /me/avatar` (multipart) | Accept PNG/JPEG up to 2,097,152 bytes, decode and re-encode, and limit dimensions to 1024 by 1024 pixels. The previous avatar is replaced only after the new one is stored. |
| `PUT /me/password` `{current, new}` | Verify current, validate new, replace hash, delete all other sessions of the user in one transaction. |
| `GET /users/:id` | Return display name and avatar only if the viewer shares a board with the target; otherwise a "profile not available" error (same error when the user does not exist). |
| `DELETE /me` `{currentPassword}` | Authenticated account owner with password re-entry; lock the User row, then all affected Board rows in ascending Board ID order; recheck sole-administrator status after locking. Atomically apply Requirement 21; 401 AUTHENTICATION_REQUIRED, 403 INVALID_CURRENT_PASSWORD, or 409 LAST_ADMINISTRATOR. |

`DELETE /me` returns HTTP 401 AUTHENTICATION_REQUIRED without a session, HTTP 403 INVALID_CURRENT_PASSWORD for a wrong password, and HTTP 409 LAST_ADMINISTRATOR if the locked state leaves any Board without an administrator.

Email-change confirmation and destructive Confirmation_Token failures use the status/code contract in the Error Contract Appendix. The exact Confirmation_Token invalid/expired/reused status and code remain open.


### Property 19: Avatar acceptance matches the format/size/dimension rule
For any generated image descriptor (format, byte size, width, height), the avatar validator accepts it if and only if format is PNG or JPEG, byte size ≤ 2,097,152, width ≤ 1024, and height ≤ 1024; for any rejected descriptor, the returned error identifies at least one violated property and the previously stored avatar is unchanged.
**Validates: Requirements 4.3, 4.4**


### Property 20: Password change requires the correct current password and a valid new password
For any user, current password, and new password: the change succeeds if and only if the supplied current password matches the stored hash and the new password satisfies Property 1; on success all other sessions of that user are invalidated and the requesting session remains active; on failure the stored hash and all sessions are unchanged.
**Validates: Requirements 4.5, 4.6, 4.7**


### Property 21: Email change only takes effect after verification
For any pending email-change request, the user's stored email equals the pre-change value at every point before the verification event is applied, and equals the new value immediately after verification; the change is accepted only for a syntactically valid, ≤254-character, unused address.
**Validates: Requirements 4.8, 4.9**


### Property 22: Cross-board profile visibility is exactly share-based
For any two users, requesting one profile from the other returns exactly `{displayName, avatar}` (never `email` or `registrationDate`) if and only if they share at least one board; otherwise the request is denied with an error indistinguishable between "no shared board" and "profile does not exist."
**Validates: Requirements 4.10, 4.11**
