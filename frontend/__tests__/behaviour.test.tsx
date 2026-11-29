import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/errors';
import type { Card, Column, Comment } from '@/lib/types';

const apiClient = vi.fn();
const apiRequest = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();
const updateUser = vi.fn();

vi.mock('@/lib/apiClient', () => ({
  apiClient: (...args: unknown[]) => apiClient(...args),
  apiRequest: (...args: unknown[]) => apiRequest(...args),
  setUnauthorizedHandler: vi.fn(),
}));
vi.mock('@/lib/toast', () => ({
  toastError: (m: string) => toastError(m),
  toastSuccess: (m: string) => toastSuccess(m),
  toastLoading: vi.fn(),
  toastDismiss: vi.fn(),
}));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ token: 't0k', user: { id: 'u1', name: 'Ana', email: 'ana@example.com' }, updateUser }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { useDragAndDrop } from '@/hooks/useDragAndDrop';
import { POLL_INTERVAL_MS, useNotifications } from '@/hooks/useNotifications';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import CardDetailModal from '@/components/card/CardDetailModal';
import CommentList from '@/components/card/CommentList';
import ProfilePage from '@/app/profile/page';

const card = (id: string, columnId: string, order: number): Card => ({
  id, column_id: columnId, title: `Card ${id}`, description: null, order,
  label: null, due_date: null, assignee_id: 'u1', completed_at: null,
});

function board(): Column[] {
  return [
    { id: 'todo', board_id: 'b', name: 'To Do', order: 1024, cards: [card('c1', 'todo', 1024)] },
    { id: 'done', board_id: 'b', name: 'Done', order: 2048, cards: [] },
  ];
}

beforeEach(() => {
  apiClient.mockReset();
  apiRequest.mockReset();
  toastError.mockReset();
  toastSuccess.mockReset();
  updateUser.mockReset();
});

afterEach(() => vi.useRealTimers());

describe('useDragAndDrop (R5.5, R5.6)', () => {
  it('moves optimistically and keeps the move when the API succeeds', async () => {
    apiClient.mockResolvedValue({});
    const { result } = renderHook(() => useDragAndDrop(board()));
    await act(() => result.current.moveCard('c1', 'done', null));
    expect(apiClient).toHaveBeenCalledWith('/api/cards/c1/position', expect.objectContaining({
      method: 'PATCH', body: { column_id: 'done', order: 1024 },
    }));
    expect(result.current.columns[1].cards.map((c) => c.id)).toEqual(['c1']);
    expect(result.current.columns[0].cards).toHaveLength(0);
  });

  it('reverts to the original column and shows a toast when the API fails', async () => {
    let reject: (error: unknown) => void = () => {};
    apiClient.mockReturnValue(new Promise((_, r) => { reject = r; }));
    const { result } = renderHook(() => useDragAndDrop(board()));

    let pending: Promise<void> = Promise.resolve();
    act(() => { pending = result.current.moveCard('c1', 'done', null); });
    expect(result.current.columns[1].cards.map((c) => c.id)).toEqual(['c1']); // optimistic

    await act(async () => { reject(new ApiError(500, 'boom')); await pending; });
    expect(result.current.columns[0].cards.map((c) => c.id)).toEqual(['c1']); // reverted
    expect(result.current.columns[1].cards).toHaveLength(0);
    expect(toastError).toHaveBeenCalledWith('Something went wrong on our end. Try again.');
  });
});

describe('useNotifications (R7.4)', () => {
  it('polls every 30 seconds and stops after unmount', async () => {
    vi.useFakeTimers();
    apiRequest.mockResolvedValue({ data: [], meta: { unread_count: 3 } });
    const { result, unmount } = renderHook(() => useNotifications());

    await act(async () => { await Promise.resolve(); });
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(result.current.unreadCount).toBe(3);

    await act(async () => { vi.advanceTimersByTime(POLL_INTERVAL_MS - 1); });
    expect(apiRequest).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(apiRequest).toHaveBeenCalledTimes(2);

    unmount();
    await act(async () => { vi.advanceTimersByTime(POLL_INTERVAL_MS * 3); });
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });
});

describe('useDebouncedValue (R8.1)', () => {
  it('only publishes the value 300 ms after the last change', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 300), { initialProps: { value: 'r' } });
    rerender({ value: 're' });
    act(() => { vi.advanceTimersByTime(200); });
    rerender({ value: 'rep' });
    act(() => { vi.advanceTimersByTime(299); });
    expect(result.current).toBe('r');
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe('rep');
  });
});

describe('CardDetailModal column select (R5.9)', () => {
  it('moves the card through the Column select without dragging', async () => {
    apiClient.mockResolvedValue([]);
    const onCardMove = vi.fn();
    render(
      <CardDetailModal
        card={card('c1', 'todo', 1024)}
        columns={[{ id: 'todo', name: 'To Do' }, { id: 'done', name: 'Done' }]}
        onClose={vi.fn()}
        onCardChange={vi.fn()}
        onCardDelete={vi.fn()}
        onCardMove={onCardMove}
      />,
    );
    fireEvent.change(screen.getByLabelText('Column'), { target: { value: 'done' } });
    expect(onCardMove).toHaveBeenCalledWith('c1', 'done');
    await waitFor(() => expect(apiClient).toHaveBeenCalledWith('/api/cards/c1/comments', expect.anything()));
  });
});

describe('CommentList edited label (R6.5)', () => {
  const base: Comment = {
    id: 'm1', card_id: 'c1', author_id: 'u1', author_name: 'Ana', content: 'hello',
    created_at: '2026-11-27T10:00:00', updated_at: '2026-11-27T10:00:00',
  };
  it('shows "(edited)" only when updated_at differs from created_at', () => {
    const { rerender } = render(<CommentList comments={[base]} currentUserId="u1" onCommentEdit={vi.fn()} onCommentDelete={vi.fn()} />);
    expect(screen.queryByText(/\(edited\)/)).toBeNull();
    rerender(<CommentList comments={[{ ...base, updated_at: '2026-11-27T10:05:00' }]} currentUserId="u1" onCommentEdit={vi.fn()} onCommentDelete={vi.fn()} />);
    expect(screen.getByText(/\(edited\)/)).toBeInTheDocument();
  });
});

describe('ProfilePage (R10.4)', () => {
  it('is pre-populated from AuthContext and shows a success toast', async () => {
    apiClient.mockResolvedValue({ id: 'u1', name: 'Ana B', email: 'ana@example.com' });
    render(<ProfilePage />);
    expect(screen.getByLabelText('Name')).toHaveValue('Ana');
    expect(screen.getByLabelText('Email')).toHaveValue('ana@example.com');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ana B' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Profile updated'));
    expect(updateUser).toHaveBeenCalledWith({ id: 'u1', name: 'Ana B', email: 'ana@example.com' });
  });

  it('shows the server error inline and keeps the typed values', async () => {
    apiClient.mockRejectedValue(new ApiError(409, 'Email already in use'));
    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'taken@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email already in use');
    expect(screen.getByLabelText('Email')).toHaveValue('taken@example.com');
  });
});
