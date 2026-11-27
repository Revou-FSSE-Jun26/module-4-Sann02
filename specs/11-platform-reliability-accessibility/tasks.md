# Platform reliability and accessibility implementation tasks

  - [ ] 16.4 Implement security audit event writes and erasure handling
    - Write the R18.11 event types to `security_audit_events`; store only keyed `ip_hash`, never the address, secrets, or user-authored content; API role is INSERT-only; D3 rewrite `user_id` on erasure; preserve [OPEN: security event retention].
    - _Requirements: 18.11, 21.4_
