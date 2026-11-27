import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import BoardCard from '@/components/board/BoardCard';
import CommentList from '@/components/card/CommentList';
import BaseButton from '@/components/shared/BaseButton';
import { validateAuthFields } from '@/components/auth/AuthForm';
import { computeOrder } from '@/hooks/useDragAndDrop';
import { messageForError } from '@/hooks/useErrorHandler';
import { ApiError } from '@/lib/errors';
import type { Card, Comment } from '@/lib/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const comment = (id: string, content: string, authorId = 'u1'): Comment => ({
  id, card_id: 'c1', author_id: authorId, author_name: 'Ana', content,
  created_at: '2026-11-27T10:00:00', updated_at: '2026-11-27T10:00:00',
});

describe('BoardCard', () => {
  it('renders the board name and links to the board', () => {
    render(<BoardCard board={{ id: 'b1', name: 'Product Launch', created_at: '2026-11-27T10:00:00' }} />);
    expect(screen.getByText('Product Launch')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/boards/b1');
  });
});

describe('CommentList', () => {
  it('renders one item per comment', () => {
    render(<CommentList comments={[comment('1', 'a'), comment('2', 'b'), comment('3', 'c')]} currentUserId="u1" onCommentEdit={vi.fn()} onCommentDelete={vi.fn()} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the empty state', () => {
    render(<CommentList comments={[]} currentUserId="u1" onCommentEdit={vi.fn()} onCommentDelete={vi.fn()} />);
    expect(screen.getByText('No comments yet')).toBeInTheDocument();
  });

  it('only shows edit controls on the current user comments', () => {
    render(<CommentList comments={[comment('1', 'mine'), comment('2', 'theirs', 'u2')]} currentUserId="u1" onCommentEdit={vi.fn()} onCommentDelete={vi.fn()} />);
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
  });
});

describe('BaseButton', () => {
  it('applies the destructive variant and fires onClick', () => {
    const onClick = vi.fn();
    render(<BaseButton variant="destructive" onClick={onClick}>Delete</BaseButton>);
    const button = screen.getByRole('button', { name: 'Delete' });
    expect(button.className).toContain('bg-red-600');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('computeOrder (FLOAT strategy)', () => {
  const card = (id: string, order: number) => ({ id, order } as Card);
  it('appends after the last card', () => expect(computeOrder([card('a', 1024), card('b', 2048)], null)).toBe(3072));
  it('uses the midpoint before a card', () => expect(computeOrder([card('a', 1024), card('b', 2048)], 'b')).toBe(1536));
  it('stays positive at the top', () => expect(computeOrder([card('a', 1024)], 'a')).toBe(512));
  it('starts an empty column at the step', () => expect(computeOrder([], null)).toBe(1024));
});

describe('client validation and error messages', () => {
  it('flags every invalid register field', () => {
    expect(Object.keys(validateAuthFields('register', '', 'bad', 'short'))).toEqual(['name', 'email', 'password']);
  });
  it('maps status codes to messages', () => {
    expect(messageForError(new ApiError(404, 'Board not found'))).toBe('This item no longer exists.');
    expect(messageForError(new ApiError(401, 'Invalid email or password'))).toBe('Invalid email or password');
    expect(messageForError(new ApiError(409, 'Email already registered'))).toBe('Email already registered');
  });
});
