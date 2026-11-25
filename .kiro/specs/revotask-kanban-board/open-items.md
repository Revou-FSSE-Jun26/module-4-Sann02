# Requirements Open Items

This list consolidates repeated markers by decision. Before the five values below were resolved, `requirements.md` had 19 `[OPEN: ...]` occurrences. It now has 12 occurrences across 11 unresolved decisions; the duplicate availability markers are one decision.

| Marker text | Requirement number and references | Blocks design or blocks launch | Who must decide |
|---|---|---|---|
| `[OPEN: HTTP status and error code for an invalid, expired, or reused Confirmation_Token]` | Shared rules | blocks design | API and security owners choose the stable status/code contract and add it to the appendix. |
| `[OPEN: availability]`; `[OPEN: availability SLO]` | 18.2; 18.18 | blocks launch | Product and SRE owners set one availability target/SLO and reconcile both requirement locations. |
| `[OPEN: RPO]` | 18.2 | blocks launch | Product and SRE owners set the recovery point objective. |
| `[OPEN: RTO]` | 18.2 | blocks launch | Product and SRE owners set the recovery time objective. |
| `[OPEN: mobile browser versions]` | 18.3 | blocks launch | Product and QA/support owners define supported mobile browser versions. |
| `[OPEN: event retention period]` | 18.6 | blocks launch | Privacy/legal and product owners set pseudonymous event-data retention. |
| `[OPEN: performance targets]` | 18.7 | blocks design | Product and SRE owners set targets for boards above the stated size. |
| `[OPEN: cross-board search latency target]` | 18.7 | blocks design | Product and SRE owners set the first-page latency target. |
| `[OPEN: security event retention]` | 18.11 | blocks launch | Security, privacy/legal, and operations owners set audit-event retention. |
| `[OPEN: error-budget policy]` | 18.18 | blocks launch | SRE and product owners define the incident/error-budget policy. |
| `[OPEN: provisional 30 days; confirm against legal requirements]` | 21.2 (references: Shared rules, 18.10, 18.13) | blocks launch | Legal/privacy counsel and the product owner confirm the erasure completion period. |

## Decisions closed in this pass

| Decision | Requirements updated | Agreed value |
|---|---|---|
| Email-change verification-token lifetime | Shared rules; 4.8 | 24 hours |
| Registration timing tolerance | 1.4 | Median response-time difference under 50 ms over 1,000 requests per case under the same deployment and load conditions |
| SSE heartbeat interval | 9.11 | 25 seconds |
| Event-cursor retention | 9.11 | 24 hours |
| Processed outbox retention | 14.10; 18.6 | 7 days |

## Unmarked TBD or similar wording

No unmarked `TBD`, `TBC`, “to be decided,” “to be determined,” “not yet decided/specified,” or comparable unresolved-value wording was found in `requirements.md`.
