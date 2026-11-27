# Platform reliability and accessibility design

### Security controls (R18.1)

State-changing cookie-authenticated requests require a synchronizer CSRF token bound to the session and sent in a request header. The session cookie is named with the `__Host-` prefix, has `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and no `Domain` attribute. Responses use a nonce-based restrictive Content-Security-Policy, HSTS, and CORS restricted to configured origins. Token-link GET requests only render a confirmation page; a user action POSTs the token to consume it, so mail scanners cannot use a link by fetching it.

Unknown-email login executes a dummy Argon2id verification against a fixed dummy hash to match the password-verification path; unknown-email and wrong-password median response times must differ by less than 50 ms over 1,000 requests per case under the same deployment and load, as required by Requirement 2.3. Registration checks queue health before lookup; the duplicate-address path performs the equivalent account/outbox write and a decoy enqueue in a transaction that is rolled back, never delivering a message, to meet Requirement 1.4's 50 ms timing tolerance. At most 4 Argon2id hashes run concurrently; additional work is queued, and queue time counts toward the 2-second login target. The 50 ms registration timing check runs as a benchmark job with 1,000 requests per case under controlled, matched deployment and load, not as a unit test. The four-hash concurrency cap serves the login response-time requirements in Requirements 2.1 and 2.3; the `__Host-` cookie and HSTS serve Requirement 18.1; the 3-second polling fallback serves Requirement 14.7.

Avatar bytes are read only through authenticated `GET /me/avatar` or `GET /users/:id/avatar` routes. Another user's avatar route applies the shared-active-board check. Responses use `X-Content-Type-Options: nosniff` and a fixed `image/png` or `image/jpeg` content type based on the re-encoded bytes. Upload dimensions are checked from image headers before full decoding.

Invitation throttling also enforces Requirement 6.15's global cap of 5 invitations to the same normalized recipient address across all Boards per rolling 24 hours, in addition to the per-administrator and per-board/address limits. Exceeding any limit returns HTTP 429 RATE_LIMITED and creates no Invitation.


### Frontend components

`AuthPages`, `BoardListPage`, `BoardPage` (with `ColumnView`, `CardView`, `DragLayer`), `CardDetailDrawer` (description, due date, assignee, comments), `MemberManagementPanel`, `SearchBar`, `MyTasksPage`, `NotificationBell` (SSE subscription, unread badge), `ProfilePage`, `ActivityLogPanel`, `AdminOversightPage`, `AnalyticsDashboard`. Admin-only UI is hidden for members, but the server enforces every permission.


### Accessibility (R18.3, R18.4)

The browser support matrix is the latest two stable versions of Chrome, Edge, Firefox, and Safari at release time; supported mobile browser versions remain [OPEN: mobile browser versions]. Card and column movement is available through the dnd-kit `KeyboardSensor` and through an explicit “Move to...” menu that works without dragging (WCAG 2.5.7). Touch dragging uses dnd-kit `TouchSensor` with a press delay. A shared `aria-live` region announces each result: success names the item and destination column and states “position N of M”; rejection names the returned error; after a 10-second timeout it announces “Outcome unknown; syncing” and reconciles with authoritative state, as required by Requirement 9.8.


### Operations (R18.2, R18.18)

Traffic and backups are encrypted. Backups run daily and are retained for 30 days; operators perform and record a restore drill quarterly. Operators receive an SLO report monthly. Availability, RPO, RTO, and error-budget policy remain [OPEN] as specified in Requirements 18.2 and 18.18.
