export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Card {
  id: string;
  column_id: string;
  title: string;
  description: string | null;
  order: number;
  label: string | null;
  due_date: string | null;
  assignee_id: string | null;
  completed_at: string | null;
}

export interface Column {
  id: string;
  board_id: string;
  name: string;
  order: number;
  cards: Card[];
}

export interface Board {
  id: string;
  name: string;
  created_at: string;
}

export interface BoardDetail extends Board {
  columns: Column[];
}

export interface Comment {
  id: string;
  card_id: string;
  author_id: string;
  author_name: string | null;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  message: string;
  is_read: boolean;
  card_id: string | null;
  created_at: string;
}

export interface CardSearchResult extends Card {
  board_id: string;
  board_name: string;
  column_name: string;
}

export interface LoginResponse {
  token: string;
  expires_in: number;
  user: User;
}
