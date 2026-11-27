'use client';

import { useCallback } from 'react';

import { isApiError } from '@/lib/errors';
import { toastError } from '@/lib/toast';

const MESSAGES: Record<number, string> = {
  401: 'Your session expired. Please log in again.',
  403: 'You do not have access to that.',
  404: 'This item no longer exists.',
  500: 'Something went wrong on our end. Try again.',
};

/** Maps a caught ApiError to a user-facing toast. Returns the message shown. */
export function messageForError(error: unknown): string {
  if (!isApiError(error)) return 'Unexpected error. Please try again.';
  if (error.statusCode === 0) return 'Cannot reach the server. Check your connection.';
  if ((error.statusCode === 400 || error.statusCode === 409) && error.message) return error.message;
  // A 401 from login is a credential error, not an expired session.
  if (error.statusCode === 401 && error.message === 'Invalid email or password') return error.message;
  return MESSAGES[error.statusCode] ?? 'Unexpected error. Please try again.';
}

export function useErrorHandler(): (error: unknown) => string {
  return useCallback((error: unknown) => {
    const message = messageForError(error);
    toastError(message);
    return message;
  }, []);
}
