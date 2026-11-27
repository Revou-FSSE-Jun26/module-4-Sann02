# Search and My Tasks requirements

### Requirement 12: Card Search

**User Story:** As a Board_User, I want to search cards, so that I can find tasks quickly.

#### Acceptance Criteria

1. WHEN a Board_User submits a search term of 1 to 100 Unicode code points, or an empty term with at least one filter, THE Search_Service SHALL return active Cards whose title or description contains the NFC-normalized term as a Unicode case-folded substring, restricted to Boards of which the User is a Board_User.
2. THE Search_Service SHALL use keyset pagination ordered by Board name, Board ID, Column rank, Card rank, then Card ID, with the cursor carrying the last returned sort tuple and a fingerprint of the query and filters. IF the cursor is malformed or its query or filters differ from the request, THE Search_Service SHALL return HTTP 409 SEARCH_CURSOR_STALE with no results and the client SHALL restart pagination. Concurrent Card moves or other data changes SHALL NOT make the cursor stale; skipped or repeated rows across pages are acceptable.
3. WHERE filters for assignee, Column, due date range, overdue state, or unassigned state are supplied, THE Search_Service SHALL return only Cards that match every supplied filter; date-only due-date range bounds SHALL compare the stored local calendar dates inclusively. Overdue and unassigned follow the Search_Filter definitions in the Glossary and Shared rules. Combining an assignee filter with unassigned state SHALL return HTTP 400 VALIDATION_ERROR; this is the normative rule for that combination.
4. WHEN no Card matches, THE Search_Service SHALL return an empty result and no error.
5. IF a Board_User submits an empty search term without filters, THEN THE Search_Service SHALL return HTTP 400 VALIDATION_ERROR indicating that a search term or filter is required, and return no Cards.
6. IF a Board_User submits a search term longer than 100 NFC-normalized Unicode code points, THEN THE Search_Service SHALL return HTTP 400 VALIDATION_ERROR indicating the maximum term length of 100 code points, and return no Cards.
7. IF a Board_User submits a search constrained to a Board the User cannot access, THEN THE Search_Service SHALL return HTTP 404 with code NOT_FOUND and no Cards.
8. THE Search_Service SHALL return results in pages of at most 50 Cards, each result identifying the Board, Column, and Card. Filter-only requests are valid when at least one filter is supplied; an empty term without filters is invalid.
9. WHEN a search is executed on a Board with up to 10,000 Cards, THE Search_Service SHALL return the first page within 1 second at the server-side 95th percentile under the load defined in Requirement 18.7.
10. THE Search_Service SHALL limit each User to 60 search requests per rolling minute; exceeding the limit SHALL return HTTP 429 RATE_LIMITED and no results.


### Requirement 13: My Tasks

**User Story:** As a Board_User, I want a list of cards assigned to me, so that I can track my work.

#### Acceptance Criteria

1. WHEN a User requests My Tasks, THE Search_Service SHALL return active assigned Cards across Boards of which the User is a Board_User, ordered by ascending Board name, Board ID, Column rank, Card rank, then Card ID, in stable cursor pages of at most 50 Cards, within 2 seconds at the server-side 95th percentile under Requirement 18.7's load for up to 1,000 assigned Cards. The cursor SHALL bind to this sort tuple and all filters unless the due-date sort in criterion 13.3 is selected.
2. WHEN a User requests My Tasks, THE Search_Service SHALL include for each returned Card the Board name, Column name, Card title, and due date, and SHALL indicate an empty due date for Cards without one.
3. WHEN a User requests My Tasks sorted by due date, THE Search_Service SHALL order Cards by ascending due date, list Cards without a due date after all Cards with a due date, and order Cards with equal due dates (or no due date) by ascending Card title then Card identifier; the cursor SHALL bind to that tuple and all filters.
4. WHERE an overdue status filter is supplied, THE Search_Service SHALL apply the overdue rule in Search_Filter.
5. WHERE a due-within-7-days status filter is supplied, THE Search_Service SHALL apply the due-within-7-days rule in Search_Filter.
6. WHEN a User is removed from a Board, THE Search_Service SHALL exclude Cards of that Board from My Tasks of that User on the User's next My Tasks request.
7. IF a User requests My Tasks and has no assigned Cards, or the supplied filter matches no Cards, THEN THE Search_Service SHALL return an empty list and an indication that no tasks were found.
8. IF a status filter value other than overdue or due within 7 days is supplied, THEN THE Search_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the invalid filter and SHALL return no Cards.
