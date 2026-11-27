'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import BaseButton from '@/components/shared/BaseButton';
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
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-8">
      <h1 className="mb-6 text-center text-2xl font-bold text-slate-800">{isRegister ? 'Create your account' : 'Log in to RevoTask'}</h1>
      <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-xl bg-white p-6 shadow">
        {isRegister && (
          <div>
            <label htmlFor="name" className="block text-sm font-medium">Name</label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
            {errors.name && <p role="alert" className="mt-1 text-sm text-red-600">{errors.name}</p>}
          </div>
        )}
        <div>
          <label htmlFor="email" className="block text-sm font-medium">Email</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          {errors.email && <p role="alert" className="mt-1 text-sm text-red-600">{errors.email}</p>}
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium">Password</label>
          <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? 'new-password' : 'current-password'} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          {errors.password && <p role="alert" className="mt-1 text-sm text-red-600">{errors.password}</p>}
        </div>
        {formError && <p role="alert" data-testid="login-error" className="rounded bg-red-50 p-2 text-sm text-red-700">{formError}</p>}
        <BaseButton type="submit" isLoading={isSubmitting} className="w-full">{isRegister ? 'Register' : 'Log in'}</BaseButton>
      </form>
      <p className="mt-4 text-center text-sm">
        {isRegister ? 'Already have an account? ' : 'New to RevoTask? '}
        <Link href={isRegister ? '/login' : '/register'} className="text-blue-600 underline">
          {isRegister ? 'Log in' : 'Register'}
        </Link>
      </p>
    </main>
  );
}

export default AuthForm;
