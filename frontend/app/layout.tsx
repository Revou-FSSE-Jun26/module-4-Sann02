import type { Metadata, Viewport } from 'next';
import { Toaster } from 'react-hot-toast';
import type { ReactNode } from 'react';

import ErrorBoundary from '@/components/ErrorBoundary';
import Header from '@/components/Header';
import { AuthProvider } from '@/context/AuthContext';
import { apiClient } from '@/lib/apiClient';
import { getServerToken } from '@/lib/serverApi';
import type { User } from '@/lib/types';

import './globals.css';

export const metadata: Metadata = {
  title: 'RevoTask',
  description: 'Trello-like task management',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

async function loadUser(token: string | null): Promise<User | null> {
  if (!token) return null;
  try {
    return await apiClient<User>('/api/users/me', { token });
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const token = await getServerToken();
  const user = await loadUser(token);

  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-700">
        <AuthProvider initialUser={user} initialToken={user ? token : null}>
          <Header />
          <ErrorBoundary>{children}</ErrorBoundary>
          <Toaster position="bottom-center" />
        </AuthProvider>
      </body>
    </html>
  );
}
