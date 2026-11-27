# Authentication design

### Auth_Service (R1, R2)

| Endpoint | Behavior |
|---|---|
| `POST /auth/register` `{displayName, email, password}` | Check queue health before lookup; validate and hash with argon2id. New addresses create an unverified account and enqueue verification atomically. Duplicate addresses perform equivalent work, create no account, send no email, and return the same 202; queue failure gives the same 503 for known and unknown addresses. |
| `POST /auth/verify`, `POST /auth/verification-resend` | Verification uses a single-use token expiring 24 hours after creation; resend throttling and generic 202/429 behavior follow Requirements 1.11 and Shared rules. |
| `POST /auth/password-reset` and completion | Requests use generic 202/429 behavior and enqueue only for eligible verified accounts. Reset tokens expire after 30 minutes; completion enforces Requirement 1.2 and invalidates all active sessions. |
| `POST /auth/login` `{email, password}` | Apply per-(normalized email, source IP) and per-IP throttles; unknown addresses and wrong passwords return INVALID_CREDENTIALS, while a correct password for an unverified account returns EMAIL_NOT_VERIFIED. Create a session only for a verified account and set a Secure, HttpOnly, SameSite cookie. |
| `POST /auth/logout` | Revoke only the presented session and clear its cookie. |
| `GET /me/sessions` | Authenticated User; read only, no row lock; return only their active sessions and activity timestamps; 401 AUTHENTICATION_REQUIRED. |
| `DELETE /me/sessions` | Authenticated User; lock the User row, then that User's Session rows ordered by ID; revoke all sessions atomically and require fresh login; 401 AUTHENTICATION_REQUIRED. |

Both session endpoints return HTTP 401 AUTHENTICATION_REQUIRED without a valid session.

The auth middleware hashes the presented cookie token, loads the session, rejects if missing, idle for 30 minutes, or older than the absolute 30-day lifetime, then updates `last_seen_at` for authenticated user actions and attaches `userId`. User actions are foreground user-initiated requests, including navigation reads and mutations; background refetches, SSE heartbeats, and unread-count polling do not extend idle expiry. `last_seen_at` is persisted at most once per minute per session. Login failures use the per-(normalized email, source IP) threshold of 5 per 15 minutes and per-IP threshold of 30 per 15 minutes; registration is limited to 10 per source IP per hour. Verification resend, reset, email-change, and other throttles follow the exact limits and generic-response rules in Requirements 1.11, 2.3, 2.9, 4.8, 6.15, 10.12, and 12.10.


### Property 1: Password validation matches the defined rule
For any string, `validatePassword` accepts it if and only if its length is between 8 and 128 Unicode code points and it does not appear in the breached-password blocklist.
**Validates: Requirements 1.2**


### Property 2: Email validation and normalization are deterministic
For any string, `validateEmail` accepts it if and only if it is 3 to 254 characters long and matches the one-"@"/non-empty-local-part/domain-with-a-dot shape; for any accepted email, `normalizeEmail` is idempotent (`normalizeEmail(normalizeEmail(e)) === normalizeEmail(e)`) and always lowercase and trimmed.
**Validates: Requirements 1.3**


### Property 3: Display name and bounded-text validation match the defined rule
For any string and any (min, max, rejectBlank) configuration, `validateBoundedText`/`validateDisplayName` accepts the trimmed string if and only if its code-point length after trimming is within [min, max] and, when `rejectBlank` is set, it contains at least one non-whitespace character.
**Validates: Requirements 1.7, 4.2, 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4, 10.1, 10.2, 10.4, 10.5**


### Property 4: Registration reports exactly the invalid fields and never echoes the password
For any registration payload with any subset of {displayName, email, password} invalid, the returned error identifies exactly that subset of fields and never contains the submitted password value.
**Validates: Requirements 1.5, 1.8**


### Property 5: Duplicate email registration leaves state unchanged
For any existing account and duplicate registration attempt with its normalized email, the response is the same HTTP 202 as for a new address when the queue is healthy, no additional account or email is created, the existing account is unchanged, and the median response-time difference is under 50 ms over 1,000 requests per case under the same deployment/load conditions; if the queue is unavailable, both paths return the same HTTP 503.
**Validates: Requirements 1.4**


### Property 6: Login failure is indistinguishable and leaves no session
For any unregistered email, or any registered email paired with a non-matching password, login is rejected with the same error object (deep-equal) and no session is created.
**Validates: Requirements 2.2**


### Property 7: Login rate limiting always recovers and resets on success
For any sequence of failed login attempts against one account/IP bucket, the bucket never remains blocked indefinitely (a block always has an expiry in the future bounded by the configured window); for any sequence ending in a successful login, the account and IP failure counters are 0 immediately after.
**Validates: Requirements 2.3, 2.4**


### Property 8: Logout invalidates exactly one session
For any user with N active sessions, invalidating one session leaves exactly N-1 active sessions, all of which are the sessions other than the one logged out.
**Validates: Requirements 2.5**


### Property 9: Session validity is a pure function of time
For any session with a given `createdAt` and `lastSeenAt`, and any `now`, the session is valid if and only if `now - lastSeenAt < 30 minutes` and `now - createdAt < 30 days`. SSE heartbeats do not update `lastSeenAt`, so heartbeats alone never extend validity.
**Validates: Requirements 2.6**


### Property 10: Password-reset tokens are single-use and time-boxed
For any reset token, it authorizes a password change if and only if it has not already been consumed and it is being used within 30 minutes of issuance; using it once invalidates it for all subsequent attempts.
**Validates: Requirements 2.9**


### Property 11: Invalid session tokens never mutate state
For any request to a non-exempt route carrying a missing, malformed, invalid, expired, or logged-out token, the request is rejected with an authentication error and the modeled data store is byte-for-byte unchanged before and after the attempt.
**Validates: Requirements 2.7**


### Property 12: Valid tokens resolve to their owning user
For any created session, resolving the session's token immediately returns the user id that created it.
**Validates: Requirements 2.8**
