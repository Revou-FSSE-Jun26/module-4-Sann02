'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import BaseButton from '@/components/shared/BaseButton';
import { useAuth } from '@/context/AuthContext';
import { useErrorHandler } from '@/hooks/useErrorHandler';
import { apiClient } from '@/lib/apiClient';
import { toastSuccess } from '@/lib/toast';
import type { Board } from '@/lib/types';

function CreateBoardForm() {
  const router = useRouter();
  const { token } = useAuth();
  const handleError = useErrorHandler();
  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    try {
      const board = await apiClient<Board>('/api/boards', { method: 'POST', token, body: { name: name.trim() } });
      toastSuccess('Board created');
      setName('');
      router.push(`/boards/${board.id}`);
    } catch (error) {
      handleError(error);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      <label htmlFor="new-board-name" className="sr-only">New board name</label>
      <input
        id="new-board-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="New board name"
        maxLength={255}
        className="field sm:w-72"
      />
      <BaseButton type="submit" isLoading={isSaving} disabled={!name.trim()}>Create board</BaseButton>
    </form>
  );
}

export default CreateBoardForm;
