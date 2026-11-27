# Boards implementation tasks

- [ ] 10. Implement Board_Service
  - [ ] 10.1 Implement board endpoints
    - Create (creator becomes administrator), list, get (columns and cards ordered), update, delete with confirmation and cascade; activity-log tombstones with snapshots only
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9_

  - [ ]* 10.3 Write property test for board creation
    - **Property 23: Board creation and validation match the name-length rule**
    - **Validates: Requirements 5.1, 5.2**

  - [ ]* 10.4 Write property test for board listing
    - **Property 24: Board listing returns exactly the caller's boards**
    - **Validates: Requirements 5.3**

  - [ ]* 10.5 Write property test for board update
    - **Property 25: Board update applies submitted fields and validates bounds**
    - **Validates: Requirements 5.4, 5.8**

  - [ ]* 10.6 Write property test for board deletion cascade
    - **Property 26: Board deletion cascades fully and tombstones never leak content**
    - **Validates: Requirements 5.5**

  - [ ]* 10.7 Write property test for board read ordering
    - **Property 27: Board reads return columns and cards in ascending position order**
    - **Validates: Requirements 5.6**
