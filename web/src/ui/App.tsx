import { FormEvent, useState } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const API = import.meta.env.VITE_API_ORIGIN ?? 'http://localhost:3001';
type ApiError = { code?: string; message?: string; fields?: Record<string, string> };
export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly fields?: Record<string, string>) { super(message); }
}
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const csrf = document.cookie.split('; ').find(part => part.startsWith('csrf='))?.slice(5);
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (csrf) headers.set('X-CSRF-Token', decodeURIComponent(csrf));
  const response = await fetch(`${API}${path}`, { ...init, credentials: 'include', headers });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({})) as { error?: ApiError };
  if (!response.ok) throw new ApiRequestError(data.error?.message ?? data.error?.code ?? `Request failed (${response.status})`, response.status, data.error?.code, data.error?.fields);
  return data as T;
}

function SessionGate() {
  const session = useQuery({ queryKey: ['session'], queryFn: () => apiRequest<{ csrfToken: string }>('/auth/csrf'), retry: false });
  if (session.isPending) return <main className="shell"><p role="status">Checking your session…</p></main>;
  if (session.isError) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [message, setMessage] = useState('');
  const mutation = useMutation({ mutationFn: (data: Record<string, string>) => apiRequest<{ authenticated?: boolean; message?: string }>(`/auth/${mode === 'login' ? 'login' : 'register'}`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: async result => {
    if (mode === 'register') { setMessage(result.message ?? 'If the address can be registered, a verification message will be sent.'); return; }
    await client.invalidateQueries({ queryKey: ['session'] });
    navigate('/boards', { replace: true });
  } });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    setMessage(''); mutation.mutate(Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value)])));
  }
  return <main className="shell"><h1>{mode === 'login' ? 'Log in' : 'Create your account'}</h1>
    <form className="auth" onSubmit={submit}>
      {mode === 'register' && <label>Display name<input name="displayName" required maxLength={50} autoComplete="name" /></label>}
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={8} maxLength={128} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
      <button disabled={mutation.isPending}>{mutation.isPending ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</button>
    </form>
    {mutation.isError && <p role="alert">{mutation.error.message}</p>}{message && <p role="status">{message}</p>}
    <p>{mode === 'login' ? <>New here? <Link to="/register">Create account</Link></> : <>Already registered? <Link to="/login">Log in</Link></>}</p>
  </main>;
}

function VerifyPage() {
  const token = new URLSearchParams(useLocation().search).get('token');
  const navigate = useNavigate();
  const mutation = useMutation({ mutationFn: () => apiRequest('/auth/verify', { method: 'POST', body: JSON.stringify({ token }) }), onSuccess: () => navigate('/login', { replace: true }) });
  return <main className="shell"><h1>Verify your email</h1>{token ? <><p>Confirm your email address to finish registration.</p><button disabled={mutation.isPending} onClick={() => mutation.mutate()}>Confirm email</button></> : <p role="alert">Verification link is missing its token.</p>}{mutation.isError && <p role="alert">{mutation.error.message}</p>}</main>;
}

function BoardsPage() {
  const client = useQueryClient();
  const boards = useQuery({ queryKey: ['boards'], queryFn: () => apiRequest<Array<{ id: string; name: string }>>('/boards') });
  const create = useMutation({ mutationFn: (name: string) => apiRequest('/boards', { method: 'POST', body: JSON.stringify({ name }) }), onSuccess: () => client.invalidateQueries({ queryKey: ['boards'] }) });
  const logout = useMutation({ mutationFn: () => apiRequest('/auth/logout', { method: 'POST' }), onSuccess: () => { client.clear(); location.assign('/login'); } });
  return <div className="app-layout">
    <aside className="sidebar"><Link className="brand" to="/boards" aria-label="RevoTask home"><span className="brand-mark"><i/><i/><i/></span><span>RevoTask</span></Link>
      <p className="side-label">Workspace</p><nav className="side-nav"><a className="nav-item active" href="#boards"><span>▦</span> Boards</a><a className="nav-item" href="#tasks"><span>☷</span> My tasks</a><a className="nav-item" href="#calendar"><span>▣</span> Calendar</a></nav>
      <div className="side-bottom"><div className="workspace-card"><span className="workspace-avatar">R</span><span><b>My workspace</b><small>Personal plan</small></span><span className="chevron">⌄</span></div><button className="nav-item logout" disabled={logout.isPending} onClick={() => logout.mutate()}><span>↪</span>{logout.isPending ? 'Logging out…' : 'Log out'}</button></div>
    </aside>
    <main className="main-panel"><header className="topbar"><div className="crumb">Workspace <span>/</span> <b>Boards</b></div><div className="top-actions"><span className="online-mark"/>All changes saved <span className="avatar">U</span></div></header>
      <section className="page-content"><div className="page-heading"><div><p className="context-line">Your workspace</p><h1>Boards</h1><p className="subheading">Keep your projects moving, one task at a time.</p></div>
      <form className="create-board" onSubmit={event => { event.preventDefault(); const form = event.currentTarget; const name = String(new FormData(form).get('name') ?? '').trim(); if (name) create.mutate(name, { onSuccess: () => form.reset() }); }}><label className="sr-only" htmlFor="board-name">Board name</label><input id="board-name" name="name" placeholder="Name a new board…" required maxLength={100} /><button className="primary-button" disabled={create.isPending}>{create.isPending ? 'Creating…' : <><span aria-hidden="true">＋</span> Create board</>}</button></form></div>
      {create.isError && <p className="notice error" role="alert">{create.error.message}</p>}
      <div className="section-heading"><div><h2>All boards</h2><p>Projects in your workspace</p></div><span className="board-count">{boards.data?.length ?? 0} boards</span></div>
      {boards.isPending && <div className="state-panel" role="status"><span className="loader"/>Loading your boards…</div>}
      {boards.isError && <div className="state-panel error-state" role="alert"><b>Boards could not load</b><span>{boards.error.message}</span><button onClick={() => boards.refetch()}>Try again</button></div>}
      {boards.data && (boards.data.length ? <div className="board-grid">{boards.data.map((board, index) => <Link className="board-card" to={`/boards/${board.id}`} key={board.id}><span className={`board-symbol symbol-${index % 4}`}>▦</span><span className="board-card-copy"><b>{board.name}</b><small>Open project board</small></span><span className="board-arrow" aria-hidden="true">↗</span></Link>)}</div> : <div className="empty-state"><span className="empty-symbol">▦</span><h3>Your workspace starts here</h3><p>Create a board to bring tasks and projects together.</p><button className="primary-button" onClick={() => document.getElementById('board-name')?.focus()}>＋ Create your first board</button></div>)}
      </section>
    </main>
  </div>;
}

export function App() {
  return <Routes><Route path="/login" element={<AuthPage mode="login" />} /><Route path="/register" element={<AuthPage mode="register" />} /><Route path="/verify" element={<VerifyPage />} /><Route element={<SessionGate />}><Route path="/" element={<Navigate to="/boards" replace />} /><Route path="/boards" element={<BoardsPage />} /></Route><Route path="*" element={<Navigate to="/" replace />} /></Routes>;
}
