# Oversight and analytics design

### Analytics_Service (R16, R17)

| Endpoint | Behavior |
|---|---|
| `GET /boards/:id/oversight?assignee=&columnId=&overdue=&unassigned=` | Admin only. All cards with column, assignee or unassigned indicator, due date or empty indicator, last update. Assignee plus unassigned filter is a validation error. |
| `GET /boards/:id/analytics?from=&to=` | Admin only. Active cards per column, unfinished assignments per current user, unassigned unfinished count, overdue count, and (with a range) immutable event counts. Date-only bounds use the board's IANA time zone and inclusive calendar dates mapped to a half-open UTC interval; invalid, missing or reversed ranges give 400. |
| `GET /boards/:id/activity-counts?from=&to=` | Authenticated Board_User; actor is always derived from the session and there is no actor-ID parameter. Read-only; no row lock. Returns only the caller's counts; 401 AUTHENTICATION_REQUIRED, 404 NOT_FOUND for a non-member, 403 FORBIDDEN if a request attempts to select another actor, and 400 VALIDATION_ERROR for missing, invalid, or reversed date bounds. |

Counts are computed with SQL aggregates using `LEFT JOIN` from columns and members so zero counts appear. Historical counts use immutable pseudonymous events, including cards created in Done, transitions into/out of Done, and Done-column migrations; each transition into Done counts once with the Done column ID captured at event time. Soft deletion does not erase historical event counts. Erasure behavior follows Requirement 21. Board_Members may request only their own activity counts under Requirement 17.12; the endpoint has no actor-ID parameter.


### Property 56: Oversight and analytics filtering match the conjunction rule, and conflicting filters are rejected
For any board and any combination of oversight filters (assignee, column, overdue, unassigned), the result contains exactly the cards satisfying every supplied filter; supplying both an assignee filter and the unassigned filter together is always rejected with a validation error regardless of their values.
**Validates: Requirements 16.2, 16.3**


### Property 57: Per-column and per-user analytics counts are exhaustive and cross-check
For any Board state, `computeAnalytics` returns active-Card counts for every Column, including zero, whose sum equals the total active Cards. It also returns unfinished assigned-Card counts for every current Board_User, including zero, and the unfinished unassigned count; the sum of those assigned and unassigned counts equals the total active unfinished Cards.
**Validates: Requirements 17.1, 17.2, 17.6**


### Property 58: Overdue count matches the pure overdue predicate
For any Board state and its current local calendar date, the analytics overdue count equals the number of active Cards for which `overdueCards` returns true: the date-only due date is earlier than that local date (overdue beginning at 00:00 local time the following day) and Completed_At is null. The count is zero when no Cards qualify.
**Validates: Requirements 17.3**


### Property 59: Date-range analytics counts match the half-open interval exactly
For any set of timestamped events (card creations, Done_Column entries, comments, activity-log entries) and any valid `[start, end)` range, the count returned equals exactly the number of events whose timestamp falls in that half-open interval; a card that enters the Done_Column N times within the range contributes N to the moved-into-Done_Column count. Per-user activity counts within the range include 0 for current members with no entries and include departed actors by pseudonymous ID.
**Validates: Requirements 17.4, 17.5**


### Property 60: Invalid or reversed analytics date ranges are rejected
For any requested range whose end date precedes its start date, or where the start or end is missing or not a valid date, the request is rejected with a validation error identifying the invalid field (or the invalid range), and no analytics data is returned.
**Validates: Requirements 17.8, 17.10**
