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
    <main id="main" className="page max-w-xl py-10">
      <h1 className="mb-8">Profile</h1>
      <form onSubmit={onSubmit} noValidate className="stock space-y-4 p-6">
        <div>
          <label htmlFor="profile-name" className="field-label">Name</label>
          <input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} className="field mt-1" />
        </div>
        <div>
          <label htmlFor="profile-email" className="field-label">Email</label>
          <input id="profile-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field mt-1" />
        </div>
        {error && <p role="alert" className="rounded-input bg-paper-2 p-3 text-sm text-error ring-1 ring-inset ring-error">{error}</p>}
        <BaseButton type="submit" isLoading={isSaving}>Save profile</BaseButton>
      </form>
    </main>
  );
}
