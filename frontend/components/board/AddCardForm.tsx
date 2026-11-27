'use client';

import { useState, type FormEvent } from 'react';

import BaseButton from '@/components/shared/BaseButton';

interface AddCardFormProps {
  columnId: string;
  columnName: string;
  onCardAdd: (columnId: string, title: string) => Promise<void>;
}

function AddCardForm({ columnId, columnName, onCardAdd }: AddCardFormProps) {
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setIsSaving(true);
    try {
      await onCardAdd(columnId, title.trim());
      setTitle('');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-2 flex gap-2">
      <label htmlFor={`new-card-${columnId}`} className="sr-only">New card title in {columnName}</label>
      <input
        id={`new-card-${columnId}`}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Add a card"
        maxLength={255}
        className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
      />
      <BaseButton type="submit" isLoading={isSaving} disabled={!title.trim()} aria-label={`Add card to ${columnName}`}>Add</BaseButton>
    </form>
  );
}

export default AddCardForm;
