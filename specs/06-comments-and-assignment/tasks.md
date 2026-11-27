# Comments and assignment implementation tasks

- [ ] 13. Implement Comment_Service, Assignment_Service, and Activity_Log endpoint
  - [ ] 13.1 Implement comment endpoints
    - Create, list, edit (author only), delete (author or admin), mention notifications for newly added unambiguous mentions, assignee notification, activity entries
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 14.1_

  - [ ] 13.2 Implement assignment endpoint
    - `PUT /cards/:id/assignee` with locked membership check, replacement, clearing, administrator reassignment, notification to assignee other than actor
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 16.4, 16.5_

  - [ ]* 13.3 Write property test for comments
    - **Property 39: Comment storage, listing, editing, and deletion follow authorship rules**
    - **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8**

  - [ ]* 13.4 Write property test for assignment
    - **Property 42: Assignment targets must be current board members and replacement is total**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 6.7, 6.10, 11.7, 16.4, 16.5**

  - [ ]* 13.5 Write property test for assignment notifications
    - **Property 43: Assignment notifies the new assignee exactly once, never the actor**
    - **Validates: Requirements 11.5**

  - [ ]* 13.7 Write property test for activity log reads
    - **Property 55: Activity log reads are strictly ordered and scoped to members**
    - **Validates: Requirements 15.4**
