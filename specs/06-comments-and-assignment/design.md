# Comments and assignment design

### Comment_Service (R10)

`POST /cards/:id/comments`, `GET /cards/:id/comments`, `PATCH /comments/:id`, `DELETE /comments/:id`, and `POST /comments/:id/restore`. Text is validated as 1-2000 NFC-normalized Unicode code points and not whitespace-only. Edit is author-only; delete is author or board administrator. After store/edit, `extractMentionedUsers` produces only newly added, unambiguous mention recipients. Comment creation is limited to 30 per User per rolling minute. Restore requires an active parent Card and locks its Board row before membership and role checks.


### Assignment_Service (R11, R16.4, R16.5)

`PUT /cards/:id/assignee` `{userId | null}`. Any current board member may assign any current board member; null clears assignment. Membership and assignment are checked under the board lock. The card holds at most one assignee. Oversight refers to this same mutation path and adds no separate permissions.


### Property 39: Comment storage, listing, editing, and deletion follow authorship rules
For any board member with access and any comment text, storage succeeds if and only if the NFC-normalized text is 1-2000 Unicode code points and not whitespace-only; listing a card's comments always returns them sorted ascending by creation time (empty when none exist). For any comment, editing with valid text succeeds only for its author, marks it edited, records the edit time, and preserves the original author and creation time; editing with invalid text is rejected and the comment text is unchanged. Deletion succeeds for the author or for a board administrator and makes the comment absent from subsequent listings; any other member's edit or delete attempt is rejected with an authorization error and the comment is unchanged.
**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8**


### Property 40: Mentions resolve only selected current board user IDs
For any comment submission containing mention-picker User IDs, only unique IDs for current members of the board are resolved; stale or non-member IDs return INVALID_MENTION and create no notification for that ID. The actor is excluded and duplicate IDs produce one recipient.
**Validates: Requirements 10.9, 10.10**


### Property 41: Successful mutations log exactly one entry; failed ones log none
For any modeled operation on a card, column, comment, or membership that succeeds, exactly one activity-log entry is created with the pseudonymous actor ID, action type, target ID, and timestamp, committed atomically with the operation; for any such operation that fails validation or authorization, zero activity-log entries are created.
**Validates: Requirements 10.11, 15.1, 15.2, 15.3, 15.6**


### Property 42: Assignment targets must be current board members and replacement is total
For any card and any user who is a current member of the card's board, assigning the card to that user succeeds and the card ends up with exactly that one assignee, replacing any previous assignee. For any user who is not a current member of the card's board, assignment is rejected, the card's assignee is unchanged, and no notification is created. Clearing an assignee always results in `assigneeId === null`. For any member removal, every card previously assigned to that member has its assignee set to null in the same transaction as the removal.
**Validates: Requirements 11.1, 11.2, 11.3, 11.4, 6.7, 6.10, 11.7, 16.4, 16.5**


### Property 43: Assignment notifies the new assignee exactly once, never the actor
For any assignment where the resulting assignee differs from the acting user, exactly one notification is created identifying the card and the acting user; for any assignment where the assignee equals the acting user, zero notifications are created.
**Validates: Requirements 11.5**
