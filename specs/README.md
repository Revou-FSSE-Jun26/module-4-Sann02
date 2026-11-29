# RevoTask specifications

## Assignment delivery scope (start here)

| File | Contents |
|---|---|
| [requirements.md](requirements.md) | Project brief, roles, R1–R11 with EARS acceptance criteria, NFR1–NFR5 |
| [design.md](design.md) | Architecture, data model (Card `order` is `db.Float`), criterion → Flask route and criterion → Next.js page tables, deployment |
| [tasks.md](tasks.md) | Ordered build plan; every route and page has a task with a requirement reference |
| [CHANGELOG.md](CHANGELOG.md) | Every refinement round, newest first, with before/after entries |

## Long-term product specification

Domain-organized specification set. Section wording and original requirement, property, and task numbers are preserved. Shared material lives in [00-overview](00-overview/README.md). Exact source snapshots are in [_source](_source/).

| Folder | Scope |
| --- | --- |
| [00-overview](00-overview/README.md) | Project context, glossary, shared rules, data models, cross-domain tasks and checkpoints. |
| [01-authentication](01-authentication/README.md) | **Authentication.** Registration, verification, login, sessions and password reset. |
| [02-profile-and-identity](02-profile-and-identity/README.md) | **Profile and identity.** Profile visibility, identity and account-facing user data. |
| [03-authorization-and-membership](03-authorization-and-membership/README.md) | **Authorization and membership.** Board roles, invitations, membership and access masking. |
| [04-boards](04-boards/README.md) | **Boards.** Board lifecycle, board reads and board-scoped management. |
| [05-columns-cards-and-movement](05-columns-cards-and-movement/README.md) | **Columns, cards and movement.** Columns, cards, Done columns, ordering and move behavior. |
| [06-comments-and-assignment](06-comments-and-assignment/README.md) | **Comments and assignment.** Card comments, mentions, assignment and their notifications. |
| [07-search-and-my-tasks](07-search-and-my-tasks/README.md) | **Search and My Tasks.** Search, filters, cursors, and assigned-task views. |
| [08-notifications](08-notifications/README.md) | **Notifications.** Notification delivery, listing, read state and retention. |
| [09-activity-log](09-activity-log/README.md) | **Activity log.** Activity event persistence, privacy and reads. |
| [10-oversight-and-analytics](10-oversight-and-analytics/README.md) | **Oversight and analytics.** Administrator oversight and board analytics. |
| [11-platform-reliability-accessibility](11-platform-reliability-accessibility/README.md) | **Platform reliability and accessibility.** Cross-cutting reliability, security operations, accessibility and delivery checkpoints. |
| [12-board-restoration](12-board-restoration/README.md) | **Board restoration.** Board and child restoration rules. |
| [13-account-erasure](13-account-erasure/README.md) | **Account erasure.** Account erasure, anonymization and retained records. |
