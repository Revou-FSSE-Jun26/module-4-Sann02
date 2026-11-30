export type Id = string;
export type Role = 'member' | 'administrator';
/** YYYY-MM-DD calendar date; no time-zone offset is stored. */
export type LocalDate = string;

export type MoveAnchor =
  | { kind: 'start' | 'end' }
  | { kind: 'before' | 'after'; cardId: Id };

export interface CompletionEvent {
  boardId: Id;
  cardId: Id;
  columnId: Id;
  actorId: Id | null;
  occurredAt: Date;
}

export interface Member {
  userId: Id;
  role: Role;
  joinedAt: Date;
}

export interface Card {
  id: Id;
  columnId: Id;
  rankKey: string;
  title: string;
  description: string;
  dueDate: LocalDate | null;
  assigneeId: Id | null;
  creatorId: Id | null;
  creatorPseudonym: string | null;
  contentVersion: number;
  placementVersion: number;
  completedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Column {
  id: Id;
  name: string;
  rankKey: string;
  isDone: boolean;
  deletedAt: Date | null;
  cards: Card[];
}

export interface Comment {
  id: Id;
  cardId: Id;
  authorId: Id | null;
  authorPseudonym: string | null;
  text: string;
  version: number;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BoardState {
  id: Id;
  timeZone: string;
  deletedAt: Date | null;
  columns: Column[];
  members: Member[];
}

export interface MoveResult {
  board: BoardState;
  completionEvents: CompletionEvent[];
}

export type CardView = Card & { position: number };
export type ColumnView = Column & { position: number };

/** Avatar upload descriptor (R4.4): PNG/JPEG, <= 2,097,152 bytes, <= 1024x1024. */
export interface ImageDescriptor {
  mimeType: 'image/png' | 'image/jpeg';
  byteLength: number;
  width: number;
  height: number;
}
