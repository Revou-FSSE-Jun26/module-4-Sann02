# Boards requirements

### Requirement 5: Board Creation and Management

**User Story:** As a User, I want to create and manage boards, so that I can organize work for my team.

#### Acceptance Criteria

1. WHEN a User submits a board name of 1 to 100 NFC-normalized Unicode code points after trimming and optionally supplies a valid IANA Board_Time_Zone, THE Board_Service SHALL create a Board, assign the creator the Board_Administrator role, and return the Board. If omitted, the time zone SHALL default to Asia/Jakarta.
2. IF a User submits an empty or overlong board name or supplies an invalid Board_Time_Zone, THEN THE Board_Service SHALL return HTTP 400 with code VALIDATION_ERROR and field details and create no Board.
3. WHEN a User requests the list of Boards, THE Board_Service SHALL return only active Boards of which that User is a Board_User, and SHALL return an empty list if none exist.
4. WHEN a Board_Administrator submits one or more valid Board fields (name: 1 to 100 NFC-normalized Unicode code points after trimming; description: 0 to 500 NFC-normalized Unicode code points; time zone: valid IANA identifier), THE Board_Service SHALL update only submitted fields and return the Board with an incremented version. Updates SHALL require the current Board version; stale updates return HTTP 409 VERSION_CONFLICT. A Board_Administrator SHALL be able to change the Board_Time_Zone.
5. WHEN a Board_Administrator requests Board deletion with a valid Confirmation_Token, THE Board_Service SHALL capture each Board_User's User ID, role, and join date in the restoration membership snapshot and capture the Board_Administrators as Restore_Authority before revoking memberships. It SHALL then soft-delete the Board and its contents, revoke memberships and invitations, and make it unavailable to all users. Restoration during the 30-day Restore_Window SHALL follow Requirement 20. After 30 days, content SHALL be purged while pseudonymous event metadata remains for the Requirement 18.6 event-retention period.
6. WHEN a Board_User requests a Board, THE Board_Service SHALL return the Board with its Columns and Cards in ascending Rank_Key order and expose zero-based Position values. Cards created by other Board_Users SHALL appear in the shared board. Date_Only_Due_Dates SHALL display their retained submitted local calendar date.
7. IF a Board_Member submits an update or deletion request for a Board, THEN THE Board_Service SHALL return HTTP 403 with code FORBIDDEN and leave the Board unchanged.
8. IF a Board_Administrator submits an update with a board name that is empty or longer than 100 NFC-normalized Unicode code points, or a description longer than 500 NFC-normalized Unicode code points, THEN THE Board_Service SHALL return HTTP 400 with code VALIDATION_ERROR and field details, and leave the Board unchanged.
9. IF a User requests a Board that does not exist or of which that User is not a Board_User, THEN THE Board_Service SHALL return HTTP 404 with code NOT_FOUND and no Board data.
