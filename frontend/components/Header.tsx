'use client';

import Link from 'next/link';

import BaseButton from '@/components/shared/BaseButton';
import NotificationBell from '@/components/NotificationBell';
import SearchBar from '@/components/SearchBar';
import { useAuth } from '@/context/AuthContext';

function Header() {
  const { user, logout } = useAuth();
  if (!user) return null;

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
        <Link href="/" className="text-lg font-bold text-blue-700">RevoTask</Link>
        <nav aria-label="Main" className="flex gap-3 text-sm text-slate-700">
          <Link href="/" className="hover:underline">Boards</Link>
          <Link href="/my-tasks" className="hover:underline">My Tasks</Link>
          <Link href="/profile" className="hover:underline">Profile</Link>
        </nav>
        <div className="order-last w-full sm:order-none sm:ml-auto sm:w-auto sm:flex-1 sm:max-w-sm">
          <SearchBar />
        </div>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <NotificationBell />
          <BaseButton variant="secondary" onClick={logout}>Log out</BaseButton>
        </div>
      </div>
    </header>
  );
}

export default Header;
