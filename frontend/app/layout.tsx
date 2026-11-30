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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to main content</a>
        <AuthProvider initialUser={user} initialToken={user ? token : null}>
          <div className={user ? 'app-layout' : undefined}>
            <Header />
            <div className={user ? 'app-main' : undefined}>
              <ErrorBoundary>{children}</ErrorBoundary>
            </div>
          </div>
          <Toaster position="bottom-center" toastOptions={{ className: 'toast-card' }} />
        </AuthProvider>
      </body>
    </html>
  );
}
