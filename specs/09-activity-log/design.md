# Activity log design

### Activity_Log (R15)

`GET /boards/:id/activity?cursor=`. Entries are append-only and contain pseudonymous actor IDs, action and target IDs, and non-content metadata. Ordering is `created_at DESC, seq DESC`; reads are cursor-paginated. Erasure identity-reference changes follow Requirement 21 and do not alter event time, action type, target semantics, or non-content metadata.


### Property 55: Activity log reads are strictly ordered and scoped to members
For any board's activity log, requesting it returns entries sorted descending by timestamp with ties broken by descending recording sequence, in pages of at most 50; for any user who is not a member of the board, the request is rejected with a not-found error and no entries are returned.
**Validates: Requirements 15.4**
