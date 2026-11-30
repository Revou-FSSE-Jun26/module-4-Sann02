'use client';

import { useState } from 'react';

import BaseButton from '@/components/shared/BaseButton';
import type { Comment } from '@/lib/types';

interface CommentListProps {
  comments: Comment[];
  currentUserId: string | null;
  onCommentEdit: (commentId: string, content: string) => Promise<void>;
  onCommentDelete: (commentId: string) => Promise<void>;
}

function CommentList({ comments, currentUserId, onCommentEdit, onCommentDelete }: CommentListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  if (comments.length === 0) return <p className="text-sm text-muted">No comments yet</p>;

  async function save(commentId: string) {
    if (!draft.trim()) return;
    await onCommentEdit(commentId, draft.trim());
    setEditingId(null);
  }

  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {comments.map((comment) => {
        const isOwn = comment.author_id === currentUserId;
        const isEdited = comment.updated_at !== comment.created_at;
        return (
          <li key={comment.id} data-testid={`comment-${comment.id}`} data-updated-at={comment.updated_at} className="py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-muted">
              <span className="text-sm font-semibold text-print">{comment.author_name ?? 'Unknown'}</span>
              <span className="fig">{new Date(comment.created_at + 'Z').toLocaleString('en-GB')}{isEdited && ' (edited)'}</span>
            </div>
            {editingId === comment.id ? (
              <div className="mt-2 space-y-2">
                <label htmlFor={`edit-${comment.id}`} className="sr-only">Edit comment</label>
                <textarea id={`edit-${comment.id}`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} className="field" />
                <div className="flex gap-2">
                  <BaseButton size="sm" onClick={() => save(comment.id)}>Save</BaseButton>
                  <BaseButton size="sm" variant="secondary" onClick={() => setEditingId(null)}>Cancel</BaseButton>
                </div>
              </div>
            ) : (
              <p className="mt-1 whitespace-pre-wrap text-print">{comment.content}</p>
            )}
            {isOwn && editingId !== comment.id && (
              <div className="mt-2 flex gap-2">
                <BaseButton size="sm" variant="secondary" onClick={() => { setEditingId(comment.id); setDraft(comment.content); }}>Edit</BaseButton>
                <BaseButton size="sm" variant="secondary" className="text-error" onClick={() => onCommentDelete(comment.id)}>Delete</BaseButton>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default CommentList;
