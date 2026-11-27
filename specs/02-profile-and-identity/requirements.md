# Profile and identity requirements

### Requirement 4: User Profile Management

**User Story:** As a User, I want to view and edit my profile, so that other users see accurate information about me.

#### Acceptance Criteria

1. WHEN a User requests the own profile, THE Profile_Service SHALL return the display name, email address, avatar image, and registration date of that User within 2 seconds.
2. WHEN a User submits a new display name of 1 to 50 NFC-normalized Unicode code points containing at least one non-whitespace character, THE Profile_Service SHALL update the display name and return it within 2 seconds.
3. WHEN a User uploads an avatar image in PNG or JPEG format of at most 2 MB (2,097,152 bytes) and dimensions no greater than 1024 by 1024 pixels, THE Profile_Service SHALL decode and re-encode it, store it as that User's avatar, replace any previous avatar, and confirm within 5 seconds.
4. IF a User uploads an avatar image in a format other than PNG or JPEG, larger than 2 MB, or with dimensions greater than 1024 by 1024 pixels, THEN THE Profile_Service SHALL return HTTP 400 INVALID_AVATAR identifying the invalid property and keep the existing avatar unchanged.
5. WHEN a User submits the current password and a new password that satisfies the password rules, THE Profile_Service SHALL replace the stored password hash, invalidate all other Sessions of that User, and keep the Session that submitted the request active.
6. IF a User submits an incorrect current password in a password change request, THEN THE Profile_Service SHALL return HTTP 403 INVALID_CURRENT_PASSWORD, and keep the existing password and all Sessions unchanged.
7. IF a User submits a new password that does not satisfy the password rules, THEN THE Profile_Service SHALL return HTTP 400 VALIDATION_ERROR identifying which password rule was violated, and keep the existing password and all Sessions unchanged.
8. WHEN a User requests an email change to a valid, unused address of at most 254 characters and re-authenticates with the current password, THE Profile_Service SHALL durably enqueue a verification link that expires after 24 hours; it SHALL change the email only after verification succeeds. The token SHALL follow the Single_Use_Token rules in Shared data and security rules. Requests SHALL follow the limits in Shared data and security rules. IF token and message enqueue cannot be committed, THE Profile_Service SHALL change no state and return HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE.
9. IF an email-change address is invalid or already in use, THE Profile_Service SHALL return HTTP 400 VALIDATION_ERROR or HTTP 409 EMAIL_IN_USE and preserve the current address. Invalid, expired, or reused verification tokens SHALL return HTTP 401 INVALID_VERIFICATION_TOKEN and preserve the current address.
10. WHEN a User views another User's profile, THE Profile_Service SHALL return display name and avatar only if both are current members of a shared active Board; otherwise it SHALL return HTTP 404 with code PROFILE_NOT_AVAILABLE. Board logs SHALL use pseudonymous actor IDs and retain no display-name snapshots.
11. WHEN a User requests an avatar URL, THE Profile_Service SHALL require a valid authenticated session. It SHALL return the requesting User's own avatar if present; for another User's avatar it SHALL return the image only if both Users are current members of a shared active Board. Otherwise it SHALL return HTTP 404 PROFILE_NOT_AVAILABLE.
