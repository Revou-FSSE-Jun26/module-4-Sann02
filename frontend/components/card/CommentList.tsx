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

  if (comments.length === 0) return <p className="text-sm text-slate-500">No comments yet</p>;

  async function save(commentId: string) {
    if (!draft.trim()) return;
    await onCommentEdit(commentId, draft.trim());
    setEditingId(null);
  }

  return (
    <ul className="space-y-3">
      {comments.map((comment) => {
        const isOwn = comment.author_id === currentUserId;
        const isEdited = comment.updated_at !== comment.created_at;
        return (
          <li key={comment.id} data-testid={`comment-${comment.id}`} data-updated-at={comment.updated_at} className="rounded-md bg-slate-50 p-3 text-sm">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">{comment.author_name ?? 'Unknown'}</span>
              <span>{new Date(comment.created_at + 'Z').toLocaleString('en-GB')}{isEdited && ' (edited)'}</span>
            </div>
            {editingId === comment.id ? (
              <div className="mt-2 space-y-2">
                <label htmlFor={`edit-${comment.id}`} className="sr-only">Edit comment</label>
                <textarea id={`edit-${comment.id}`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} className="w-full rounded-md border border-slate-300 p-2" />
                <div className="flex gap-2">
                  <BaseButton onClick={() => save(comment.id)}>Save</BaseButton>
                  <BaseButton variant="secondary" onClick={() => setEditingId(null)}>Cancel</BaseButton>
                </div>
              </div>
            ) : (
              <p className="mt-1 whitespace-pre-wrap text-slate-800">{comment.content}</p>
            )}
            {isOwn && editingId !== comment.id && (
              <div className="mt-2 flex gap-2">
                <BaseButton variant="secondary" onClick={() => { setEditingId(comment.id); setDraft(comment.content); }}>Edit</BaseButton>
                <BaseButton variant="destructive" onClick={() => onCommentDelete(comment.id)}>Delete</BaseButton>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default CommentList;
