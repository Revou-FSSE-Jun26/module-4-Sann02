# Notifications requirements

### Requirement 14: Notifications

**User Story:** As a User, I want to receive notifications about relevant activity, so that I stay informed.

#### Acceptance Criteria

1. WHEN a Card is assigned, a User is mentioned by ID, a Comment is added to an assigned Card, an Invitation is created/accepted/declined/revoked, a User is removed, a role changes, or a Board is deleted, THE Notification_Service SHALL enqueue one event per affected recipient and event in the Transactional_Outbox. The recipient set SHALL be captured at the source mutation's commit: invitee for invitation creation/revocation when a verified matching account exists; current inviter if still an administrator, otherwise current administrators for invitation response; removed user for removal; all Board_Users immediately before board deletion for board deletion; remaining administrators for member departure; changed User for a role change; new assignee for assignment; mentioned users and assignee for comment events. For an address without a verified account, transactional email SHALL be the invitation notification; a RevoTask Notification SHALL be created when a verified account matching the Invitation first exists. The outbox SHALL contain no board names, card titles, comment text, email addresses, or display-name snapshots.
2. THE Notification_Service SHALL omit the acting User and deduplicate recipients by User ID for each triggering event.
3. WHEN a User requests Notifications, THE Notification_Service SHALL return only that User's Notifications in descending order of creation time, then descending Notification ID, using a stable cursor and pages of at most 50 Notifications; an exhausted cursor SHALL return an empty page.
4. WHEN a User requests the unread count, THE Notification_Service SHALL return an integer equal to the number of persisted unread Notifications. Notification muting is a non-goal for this release.
5. WHEN a User marks one of their own Notifications as read, THE Notification_Service SHALL set its state to read, and marking an already read Notification SHALL leave it read and complete without error.
6. WHEN a User marks all Notifications as read, THE Notification_Service SHALL set every Notification of that User to read, and the unread count of that User SHALL then be 0.
7. WHILE a User has the application open, THE Notification_Service SHALL deliver each new Notification for that User to the user interface within 5 seconds of notification creation. Board access SHALL be rechecked for live delivery and reads; removal SHALL hide board-scoped payload content and close affected live subscriptions.
8. IF a User requests, reads, or marks as read a Notification addressed to another User, THEN THE Notification_Service SHALL return HTTP 404 with code NOT_FOUND and SHALL leave the Notification unchanged.
9. IF a User requests a Notification that does not exist, THEN THE Notification_Service SHALL return the same HTTP 404 with code NOT_FOUND and SHALL leave all Notifications unchanged.
10. WHEN a Notification is older than 90 days, THE Notification_Service SHALL delete it within 24 hours of reaching that age. Successfully processed outbox records SHALL be retained for 7 days.
11. IF delivery of a new Notification to the user interface fails or the User does not have the application open, THEN THE Notification_Service SHALL retain the Notification as unread so that it is returned the next time the User requests Notifications.
12. IF notification persistence or delivery fails, THEN the originating domain mutation SHALL remain committed; THE Transactional_Outbox SHALL retry with backoff under Requirement 18.21. Notification creation and delivery failures SHALL NOT roll back the source domain mutation.
