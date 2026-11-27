# Comments and assignment requirements

### Requirement 10: Card Comments

**User Story:** As a Board_User, I want to comment on cards, so that I can collaborate with teammates.

#### Acceptance Criteria

1. WHEN a Board_User who has access to the Board containing a Card submits a comment of 1 to 2000 NFC-normalized Unicode code points on that Card, THE Comment_Service SHALL store the Comment with its author and creation time, and return the stored Comment to the submitter within 2 seconds.
2. IF a Board_User submits an empty comment, a comment consisting only of whitespace characters, or a comment longer than 2000 NFC-normalized Unicode code points, THEN THE Comment_Service SHALL reject the request with HTTP 400 VALIDATION_ERROR identifying the length or empty-content violation, and store no Comment.
3. WHEN a Board_User requests the Comments of a Card, THE Comment_Service SHALL return all active Comments in ascending order of creation time and stable cursor pages of at most 50; an exhausted cursor SHALL return an empty page.
4. WHEN the author of a Comment edits text of 1 to 2000 NFC-normalized Unicode code points with the current comment version, THE Comment_Service SHALL update text, mark it edited, record edit time, and preserve author and creation time. A stale version SHALL return HTTP 409 VERSION_CONFLICT and leave the Comment unchanged.
5. IF the author of a Comment submits an edit that is empty, whitespace-only, or longer than 2000 NFC-normalized Unicode code points, THEN THE Comment_Service SHALL return HTTP 400 VALIDATION_ERROR and leave the existing Comment text unchanged.
6. WHEN the author of a Comment deletes it, THE Comment_Service SHALL soft-delete it so that it is no longer returned in active comment reads and can be restored within 30 days.
7. WHEN a Board_Administrator deletes a Comment authored by another User, THE Comment_Service SHALL soft-delete it under the same retention and restore rules as criterion 6.
8. IF a Board_Member attempts to edit or delete a Comment authored by another User, THEN THE Comment_Service SHALL return HTTP 403 FORBIDDEN and leave the Comment unchanged.
9. WHEN a Board_User inserts a Mention using the mention picker, THE Comment_Service SHALL store the referenced User ID in structured comment metadata and render the current display name. Duplicate IDs in one comment SHALL produce one mention event per submission. On comment edits, only newly added Mention IDs SHALL trigger mention notifications; retaining an existing Mention SHALL NOT notify again.
10. IF a comment request includes a Mention for a User who is not a current Board_User, THEN THE Comment_Service SHALL return HTTP 400 with code INVALID_MENTION and store no comment.
11. WHEN the author edits or deletes a Comment, or a Board_Administrator deletes another User's Comment, THE Activity_Log SHALL record the action atomically with the comment change.
12. THE Comment_Service SHALL limit comment creation to 30 per User per rolling minute; exceeding the limit SHALL return HTTP 429 RATE_LIMITED and store no Comment.


### Requirement 11: Card Assignment

**User Story:** As a Board_User, I want to assign cards to teammates, so that responsibility is clear.

#### Acceptance Criteria

1. WHEN a Board_User assigns a Card to a Board_User of the same Board, THE Assignment_Service SHALL set that User as the assignee of the Card and return a confirmation to the requester within 2 seconds; concurrency behavior SHALL follow criterion 11.4.
2. IF a Board_User assigns a Card to a User who is not a Board_User of the Card's Board, THEN THE Assignment_Service SHALL return HTTP 400 VALIDATION_ERROR, leave the assignee unchanged, and create no Notification.
3. WHEN a Board_User clears the assignee of a Card, THE Assignment_Service SHALL store the Card with no assignee and return a confirmation to the requester within 2 seconds; concurrency behavior SHALL follow criterion 11.4.
4. WHEN a Board_User assigns, replaces, or clears a Card's assignee, THE Assignment_Service SHALL apply successful requests in transaction commit order (last-write-wins). Assignment and membership validation SHALL be atomic; removing a member SHALL clear their assignments in the same transaction. Concurrently committed assignment operations SHALL leave exactly one valid assignee or no assignee.
5. WHEN a Card is assigned to a User other than the acting User, THE Assignment_Service SHALL enqueue one event for the assignee in the same transaction; notification creation and delivery SHALL follow Requirement 14 and SHALL NOT fail the assignment.
6. IF the Assignment_Service fails to persist an assignment or assignee clearing, THEN THE Assignment_Service SHALL return HTTP 500 with code PERSISTENCE_ERROR, leave the Card's assignee unchanged, and enqueue no event.
7. WHEN a Board_Member assigns or reassigns a Card, THE Assignment_Service SHALL permit any current Board_User as the target, consistent with criterion 11.1. A target who is not a current Board_User SHALL be rejected under criterion 11.2.
