'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import BaseButton from '@/components/shared/BaseButton';
import { BoardMarkIcon } from '@/components/shared/Icons';
import NotificationBell from '@/components/NotificationBell';
import SearchBar from '@/components/SearchBar';
import { useAuth } from '@/context/AuthContext';

interface NavItem { href: string; label: string; }

function NavIcon({ label }: { label: string }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const };
  if (label === 'Boards') return <svg {...common} aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>;
  if (label === 'My Tasks') return <svg {...common} aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12" /><path d="m3.5 6 .8.8 1.5-1.6M3.5 12l.8.8 1.5-1.6M3.5 18l.8.8 1.5-1.6" /></svg>;
  return <svg {...common} aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20v-1.2a7 7 0 0 1 14 0V20Z" /></svg>;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Boards' },
  { href: '/my-tasks', label: 'My Tasks' },
  { href: '/profile', label: 'Profile' },
];

function isCurrent(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/' || pathname.startsWith('/boards');
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Header() {
  const { user, logout } = useAuth();
  const pathname = usePathname() ?? '/';
  if (!user) return null;

  return (
    <>
      <aside className="sidebar" aria-label="Workspace navigation">
        <Link href="/" className="sidebar-brand">
          <BoardMarkIcon />
          <span>RevoTask</span>
        </Link>
        <p className="workspace-label">Workspace</p>
        <nav aria-label="Main" className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const current = isCurrent(pathname, item.href);
            return (
              <Link key={item.href} href={item.href} aria-current={current ? 'page' : undefined}
                className={`sidebar-link${current ? ' sidebar-link-current' : ''}`}>
                <span className="nav-glyph"><NavIcon label={item.label} /></span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-account">
          <details className="account-menu">
            <summary className="account-summary" aria-label="Open profile menu">
              <span className="account-avatar" aria-hidden="true">{user.name?.slice(0, 1).toUpperCase() ?? 'R'}</span>
              <span className="account-copy"><span>{user.name ?? 'My account'}</span><small>Personal workspace</small></span>
            </summary>
            <div className="account-menu-panel">
              <span className="account-menu-email">{user.email}</span>
              <Link href="/profile">Profile settings</Link>
            </div>
          </details>
          <BaseButton variant="secondary" size="sm" onClick={logout}>Log out</BaseButton>
        </div>
      </aside>
      <header className="workspace-bar">
        <div className="workspace-crumb">Workspace <span aria-hidden="true">/</span> {NAV_ITEMS.find((item) => isCurrent(pathname, item.href))?.label ?? 'Board'}</div>
        <div className="workspace-tools"><SearchBar /><NotificationBell /></div>
      </header>
    </>
  );
}

export default Header;
