# Search and My Tasks design

### Search_Service (R12, R13)

| Endpoint | Behavior |
|---|---|
| `GET /search?q=&boardId=&assignee=&columnId=&dueFrom=&dueTo=&overdue=&unassigned=&cursor=` | Authenticated User; no row locks. A board filter is authorized by current Board_User membership. Term 1-100 NFC-normalized Unicode code points, or empty with at least one filter; due-date bounds are inclusive Board-local dates, and overdue/unassigned use Requirement 12.3. Stable keyset cursor pages of at most 50. Errors: 401 AUTHENTICATION_REQUIRED, 400 VALIDATION_ERROR (including assignee plus unassigned), 404 NOT_FOUND for an inaccessible Board, 409 SEARCH_CURSOR_STALE, and 429 RATE_LIMITED. |
| `GET /me/tasks?status=&sort=dueDate&cursor=` | Cards assigned to the caller on boards they still belong to. Stable cursor pages of 50; status `overdue` or `due7`; other values give 400. |

An empty term is accepted only when at least one filter is supplied (R12.5).

Search normalizes text to NFC, applies Unicode default full case folding (not `lower()`), and escapes `!` as `!!`, `%` as `!%`, and `_` as `!_` before constructing a parameterized `LIKE ... ESCAPE '!'` predicate. Trigram indexes help terms of at least three characters; they do not accelerate shorter terms. Board-name ordering uses PostgreSQL `COLLATE "C"` for a deterministic bytewise order.


### Property 44: Search results are exactly the matching, authorized cards in the defined order
For any set of cards across boards and any query (term and/or filters), `searchCards` returns exactly the cards that belong to a board the caller is a member of, contain the normalized case-folded term as a substring in title or description when supplied, and satisfy every supplied filter. Results order by board name, board ID, column rank, card rank, then card ID. The cursor is bound to the filter and sort tuple; concatenating pages over a stable data set yields the ordered set with no duplicates or gaps.
**Validates: Requirements 12.1, 12.2, 12.3, 12.4**


### Property 45: Search input validation matches the term-length and filter-presence rule
For any search request, it is accepted if and only if the term is empty with at least one filter supplied, or the term is 1-100 characters; a term longer than 100 characters is always rejected regardless of filters.
**Validates: Requirements 12.5, 12.6**


### Property 46: All result pages across search, My Tasks, oversight, notifications, and activity log are bounded and self-identifying
For any result set paginated by `paginate`, every returned page has length ≤ 50, and every item in a search, oversight, or My Tasks page carries its identifying board/column/card references.
**Validates: Requirements 12.8, 13.2, 16.1**


### Property 47: My Tasks returns exactly the caller's current assignments, correctly sorted and filtered
For any set of Boards, memberships, and active Cards, My Tasks for a User returns exactly the Cards assigned to that User on Boards where the User is currently a member, excluding a Board's Cards as soon as the User is removed. Sorting by due date places Cards without a due date last, orders due dates ascending, and breaks ties (including the no-due-date group) by ascending title then ID. For each Board, `overdue` returns unfinished Cards whose date-only due date is earlier than the current local calendar date in that Board_Time_Zone, becoming overdue at local midnight at the start of the following calendar day. `due7` returns unfinished Cards whose due date is from the current local calendar date through the local date seven calendar days later, inclusive.
**Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6**


### Property 48: Invalid My Tasks status filters are rejected
For any status filter value other than `overdue` or `due7`, the request is rejected with a validation error and returns no cards.
**Validates: Requirements 13.8**
