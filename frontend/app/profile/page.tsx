'use client';

import { useState, type FormEvent } from 'react';

import BaseButton from '@/components/shared/BaseButton';
import { useAuth } from '@/context/AuthContext';
import { useErrorHandler } from '@/hooks/useErrorHandler';
import { apiClient } from '@/lib/apiClient';
import { toastSuccess } from '@/lib/toast';
import type { User } from '@/lib/types';

export default function ProfilePage() {
  const { user, token, updateUser } = useAuth();
  const handleError = useErrorHandler();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!name.trim() || !email.trim()) {
      setError('Name and email are required.');
      return;
    }
    setIsSaving(true);
    try {
      const updated = await apiClient<User>('/api/users/me', { method: 'PATCH', token, body: { name: name.trim(), email: email.trim() } });
      updateUser(updated);
      toastSuccess('Profile updated');
    } catch (err) {
      setError(handleError(err));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-md p-4 sm:p-6">
      <h1 className="mb-4 text-2xl font-semibold text-slate-800">Profile</h1>
      <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-xl bg-white p-6 shadow">
        <div>
          <label htmlFor="profile-name" className="block text-sm font-medium">Name</label>
          <input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </div>
        <div>
          <label htmlFor="profile-email" className="block text-sm font-medium">Email</label>
          <input id="profile-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </div>
        {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <BaseButton type="submit" isLoading={isSaving}>Save profile</BaseButton>
      </form>
    </main>
  );
}
