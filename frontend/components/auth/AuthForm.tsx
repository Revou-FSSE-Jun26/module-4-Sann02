'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import BaseButton from '@/components/shared/BaseButton';
import { BoardMarkIcon } from '@/components/shared/Icons';
import { useAuth } from '@/context/AuthContext';
import { messageForError } from '@/hooks/useErrorHandler';
import { toastSuccess } from '@/lib/toast';

type AuthMode = 'login' | 'register';

interface AuthFormProps {
  mode: AuthMode;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

export function validateAuthFields(mode: AuthMode, name: string, email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (mode === 'register' && !name.trim()) errors.name = 'Name is required.';
  if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address.';
  if (mode === 'register' ? password.length < 8 : password.length === 0) {
    errors.password = mode === 'register' ? 'Password must be at least 8 characters.' : 'Password is required.';
  }
  return errors;
}

function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const { login, register, clearSession } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isRegister = mode === 'register';

  useEffect(() => {
    clearSession(); // visiting /login or /register always starts a clean session
  }, [clearSession]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateAuthFields(mode, name, email, password);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;
    setIsSubmitting(true);
    try {
      if (isRegister) {
        await register(name.trim(), email.trim(), password);
        toastSuccess('Account created. Please log in.');
        router.push('/login');
      } else {
        await login(email.trim(), password);
        router.push('/');
        router.refresh();
      }
    } catch (error) {
      setFormError(messageForError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-8">
      <p className="mb-6 flex items-center justify-center gap-2 text-lg font-semibold tracking-display text-ink">
        <BoardMarkIcon />
        RevoTask
      </p>
      <h1 className="mb-6 max-w-none text-center text-2xl">{isRegister ? 'Create your account' : 'Log in to RevoTask'}</h1>
      <form onSubmit={onSubmit} noValidate className="stock space-y-4 p-6">
        {isRegister && (
          <div>
            <label htmlFor="name" className="field-label">Name</label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={errors.name ? true : undefined} className="field mt-1" />
            {errors.name && <p role="alert" className="mt-1 text-sm text-error">{errors.name}</p>}
          </div>
        )}
        <div>
          <label htmlFor="email" className="field-label">Email</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-invalid={errors.email ? true : undefined} className="field mt-1" />
          {errors.email && <p role="alert" className="mt-1 text-sm text-error">{errors.email}</p>}
        </div>
        <div>
          <label htmlFor="password" className="field-label">Password</label>
          <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? 'new-password' : 'current-password'} aria-invalid={errors.password ? true : undefined} className="field mt-1" />
          {errors.password && <p role="alert" className="mt-1 text-sm text-error">{errors.password}</p>}
        </div>
        {formError && <p role="alert" data-testid="login-error" className="rounded-input bg-paper-2 p-3 text-sm text-error ring-1 ring-inset ring-error">{formError}</p>}
        <BaseButton type="submit" isLoading={isSubmitting} className="w-full">{isRegister ? 'Register' : 'Log in'}</BaseButton>
      </form>
      <p className="mt-4 text-center text-sm text-ink-2">
        {isRegister ? 'Already have an account? ' : 'New to RevoTask? '}
        <Link href={isRegister ? '/login' : '/register'} className="link font-medium text-ink">
          {isRegister ? 'Log in' : 'Register'}
        </Link>
      </p>
    </main>
  );
}

export default AuthForm;