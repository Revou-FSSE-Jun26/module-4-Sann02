'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import CommentList from '@/components/card/CommentList';
import BaseButton from '@/components/shared/BaseButton';
import BaseModal from '@/components/shared/BaseModal';
import { useAuth } from '@/context/AuthContext';
import { useErrorHandler } from '@/hooks/useErrorHandler';
import { apiClient } from '@/lib/apiClient';
import { toastSuccess } from '@/lib/toast';
import type { Card, Column, Comment } from '@/lib/types';

interface CardDetailModalProps {
  card: Card;
  columns: Pick<Column, 'id' | 'name'>[];
  onClose: () => void;
  onCardChange: (card: Card) => void;
  onCardDelete: (cardId: string) => void;
  onCardMove: (cardId: string, columnId: string) => void;
}

function CardDetailModal({ card, columns, onClose, onCardChange, onCardDelete, onCardMove }: CardDetailModalProps) {
  const { token, user } = useAuth();
  const handleError = useErrorHandler();
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description ?? '');
  const [label, setLabel] = useState(card.label ?? '');
  const [dueDate, setDueDate] = useState(card.due_date ?? '');
  const [isPosting, setIsPosting] = useState(false);

  const loadComments = useCallback(async () => {
    try {
      setComments(await apiClient<Comment[]>(`/api/cards/${card.id}/comments`, { token }));
    } catch (error) {
      handleError(error);
    }
  }, [card.id, token, handleError]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  async function postComment(event: FormEvent) {
    event.preventDefault();
    if (!newComment.trim()) return;
    setIsPosting(true);
    try {
      const created = await apiClient<Comment>(`/api/cards/${card.id}/comments`, { method: 'POST', token, body: { content: newComment.trim() } });
      setComments((current) => [...current, created]);
      setNewComment('');
    } catch (error) {
      handleError(error);
    } finally {
      setIsPosting(false);
    }
  }

  async function editComment(commentId: string, content: string) {
    try {
      const updated = await apiClient<Comment>(`/api/comments/${commentId}`, { method: 'PATCH', token, body: { content } });
      setComments((current) => current.map((c) => (c.id === commentId ? updated : c)));
    } catch (error) {
      handleError(error);
    }
  }

  async function deleteComment(commentId: string) {
    try {
      await apiClient(`/api/comments/${commentId}`, { method: 'DELETE', token });
      setComments((current) => current.filter((c) => c.id !== commentId));
    } catch (error) {
      handleError(error);
    }
  }

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    try {
      const updated = await apiClient<Card>(`/api/cards/${card.id}`, {
        method: 'PATCH',
        token,
        body: { title: title.trim(), description: description || null, label: label.trim() || null, due_date: dueDate || null },
      });
      onCardChange(updated);
      toastSuccess('Card saved');
    } catch (error) {
      handleError(error);
    }
  }

  async function deleteCard() {
    if (!window.confirm('Delete this card?')) return;
    try {
      await apiClient(`/api/cards/${card.id}`, { method: 'DELETE', token });
      onCardDelete(card.id);
      onClose();
    } catch (error) {
      handleError(error);
    }
  }

  return (
    <BaseModal title={card.title} onClose={onClose} testId="card-detail-modal">
      <form onSubmit={saveDetails} className="space-y-3">
        <div>
          <label htmlFor="card-title" className="block text-sm font-medium">Title</label>
          <input id="card-title" value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </div>
        <div>
          <label htmlFor="card-description" className="block text-sm font-medium">Description</label>
          <textarea id="card-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="card-label" className="block text-sm font-medium">Label</label>
            <input id="card-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={50} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          </div>
          <div>
            <label htmlFor="card-due" className="block text-sm font-medium">Due date</label>
            <input id="card-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          </div>
        </div>
        <div>
          <label htmlFor="card-column" className="block text-sm font-medium">Column</label>
          <select id="card-column" value={card.column_id} onChange={(e) => onCardMove(card.id, e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2">
            {columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <BaseButton type="submit">Save card</BaseButton>
          <BaseButton variant="destructive" onClick={deleteCard} data-testid="delete-card">Delete card</BaseButton>
        </div>
      </form>

      <section aria-labelledby="comments-heading" className="mt-6">
        <h3 id="comments-heading" className="mb-2 text-sm font-semibold text-slate-800">Comments</h3>
        <CommentList comments={comments} currentUserId={user?.id ?? null} onCommentEdit={editComment} onCommentDelete={deleteComment} />
        <form onSubmit={postComment} className="mt-3 space-y-2">
          <label htmlFor="new-comment" className="sr-only">Comment</label>
          <textarea id="new-comment" aria-label="Comment" value={newComment} onChange={(e) => setNewComment(e.target.value)} rows={2} placeholder="Add a comment…" className="w-full rounded-md border border-slate-300 px-3 py-2" />
          <BaseButton type="submit" isLoading={isPosting} disabled={!newComment.trim()}>Post</BaseButton>
        </form>
      </section>
    </BaseModal>
  );
}

export default CardDetailModal;
