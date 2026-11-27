# Activity log requirements

### Requirement 15: Board Activity Log

**User Story:** As a Board_User, I want to see a history of board activity, so that I understand what changed and who changed it.

#### Acceptance Criteria

1. WHEN a Board_User creates, updates, moves, assigns, or deletes a Card, THE Activity_Log SHALL record one entry containing pseudonymous actor ID, action type, target ID, and timestamp atomically with the successful operation; it SHALL NOT store names, titles, descriptions, or other user content.
2. WHEN a Board_User creates, renames, reorders, or deletes a Column, THE Activity_Log SHALL record one entry containing pseudonymous actor ID, action type, target ID, and timestamp atomically with the successful operation; it SHALL NOT store names or content.
3. WHEN a Comment is added, edited, or deleted, or a membership change or role change occurs, THE Activity_Log SHALL record pseudonymous actor and target IDs, action type, and timestamp atomically with the successful operation. Erasure handling SHALL follow Requirement 21.
4. WHEN a Board_User requests the Activity_Log, THE Activity_Log SHALL return entries in descending order of timestamp using stable cursor pages of at most 50 entries, with identical timestamps ordered by descending recording sequence; an exhausted cursor SHALL return an empty page.
5. THE Activity_Log SHALL store entries append-only, so that no User can edit or delete an entry. Identity-reference changes during erasure SHALL follow Requirement 21.
6. IF an operation fails, THEN THE Activity_Log SHALL NOT record an entry for that operation.
7. IF a User who is not a member of the Board requests the Activity_Log, THEN THE Activity_Log SHALL return HTTP 404 with code NOT_FOUND and no entries.
8. WHEN a Board_User requests the Activity_Log for a Board that has no recorded entries, THE Activity_Log SHALL return an empty list and no error.
