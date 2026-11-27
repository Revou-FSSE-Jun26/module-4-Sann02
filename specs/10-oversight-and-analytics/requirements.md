# Oversight and analytics requirements

### Requirement 16: Administrator Oversight of All Cards

**User Story:** As a Board_Administrator, I want to see and manage all cards on my board, so that I can oversee work across the team.

#### Acceptance Criteria

1. WHEN a Board_Administrator requests the oversight view of a Board the administrator administers, THE Analytics_Service SHALL return each active Card's Column, assignee or unassigned indicator, due date or empty indicator, and last update time in stable cursor pages of at most 50 Cards. The 2-second server-side 95th-percentile target applies to Boards of up to 1,000 Cards under Requirement 18.7's load.
2. WHERE filters for assignee, Column, overdue state, or unassigned state are supplied, THE Analytics_Service SHALL return only Cards that match all supplied filters; no matches SHALL return an empty page. Oversight filters SHALL use the Search_Filter definitions in the Glossary and Shared rules.
3. Assignee plus unassigned-state filter validation SHALL follow Requirement 12.3.
4. Assignment and reassignment SHALL use Requirement 11; this requirement adds no separate assignment permission or mutation path.
5. IF a Board_Administrator reassigns a Card to a User who is not a member of the Board, or reassigns a Card that does not exist, THEN THE Assignment_Service SHALL return HTTP 400 VALIDATION_ERROR for a non-member target or HTTP 404 NOT_FOUND for a missing Card, and SHALL leave the Card's assignee unchanged. A non-member assignee SHALL use the same status and code as Requirement 11.2.
6. Card deletion SHALL use Requirement 8; soft-deleted Cards SHALL disappear from oversight immediately and SHALL be excluded from active-card counts.
7. IF a Board_Member requests the oversight view, THE Analytics_Service SHALL return HTTP 403 with code FORBIDDEN and no Cards.


### Requirement 17: Board Analytics and Team Activity Monitoring

**User Story:** As a Board_Administrator, I want analytics about my board, so that I can monitor team progress and workload.

#### Acceptance Criteria

1. WHEN a Board_Administrator requests analytics for a Board, THE Analytics_Service SHALL return active Card counts for every Column, including 0 for empty Columns.
2. WHEN a Board_Administrator requests analytics for a Board, THE Analytics_Service SHALL return active unfinished assigned-card counts per current Board_User, including 0, and the number of active unfinished unassigned Cards.
3. WHEN a Board_Administrator requests analytics for a Board, THE Analytics_Service SHALL return active Overdue_Card count using Completed_At and the Board_Time_Zone, or 0 if none qualify.
4. WHEN a Board_Administrator requests analytics for date-only start and end values, THE Analytics_Service SHALL interpret the inclusive calendar days in the Board_Time_Zone and query the equivalent half-open UTC interval. It SHALL return separate Analytics_Event_Counts for Card creation, Comment creation, and entry into Done. Cards created directly in Done count as both a Card creation and a Done entry; each transition into Done counts once, including transitions caused by column migration, using the Done_Column ID captured at event time. Deletion SHALL NOT remove event counts; Card and Comment creation counts remain after soft deletion.
5. WHEN a Board_Administrator requests analytics for a date range, THE Analytics_Service SHALL return each Analytics_Event_Count per current Board_User ID and pseudonymous departed actor ID, including zero for current members without events. Events SHALL be attributed to the User who caused them; automated events without a human actor SHALL be reported in a separate system-actor bucket. Erasure handling SHALL follow Requirement 21.
6. THE Analytics_Service SHALL return counts such that active Cards per Column sum to total active Cards, and unfinished assigned-card counts plus unfinished unassigned-card count equal total active unfinished Cards.
7. IF a Board_Member requests board-wide or another User's analytics, THEN THE Analytics_Service SHALL return HTTP 403 with code FORBIDDEN and no analytics data. A Board_Member's request for only their own activity count SHALL follow criterion 17.12.
8. IF the requested date range has an end date earlier than its start date, THEN THE Analytics_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the invalid range and return no analytics data.
9. WHEN a Board_Administrator requests analytics for a Board with up to 10,000 Cards, THE Analytics_Service SHALL return results within 3 seconds at the server-side 95th percentile under Requirement 18.7's load.
10. IF the requested date range is missing a start date or an end date, or contains a value that is not a valid date, THEN THE Analytics_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the invalid field and return no analytics data.
11. WHEN a Board_Administrator changes the Board_Time_Zone to a valid IANA identifier, THE Board_Service SHALL apply it to due-date status and date-range comparisons and analytics calendar boundaries; existing submitted local due dates and historical Completion_Events SHALL NOT change.
12. WHEN a Board_Member requests their own activity count for a Board and date range, THE Analytics_Service SHALL return only that member's counts for Card creation, Comment creation, and Done_Column entry using the date semantics in criterion 17.4. It SHALL return zero for any event type with no matching events and no counts or identifiers for other actors. A request for another actor's counts SHALL return HTTP 403 FORBIDDEN.
