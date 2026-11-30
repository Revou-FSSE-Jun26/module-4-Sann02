import Link from 'next/link';

import BoardCard from '@/components/board/BoardCard';
import CreateBoardForm from '@/components/board/CreateBoardForm';
import BaseBadge from '@/components/shared/BaseBadge';
import { serverApi } from '@/lib/serverApi';
import type { Board, CardSearchResult } from '@/lib/types';

export default async function DashboardPage() {
  const [boards, tasks] = await Promise.all([
    serverApi<Board[]>('/api/boards'),
    serverApi<CardSearchResult[]>('/api/cards', { params: { assignee: 'me' } }),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const completed = tasks.filter((task) => task.completed_at || /complete|done/i.test(task.column_name));
  const overdue = tasks.filter((task) => !task.completed_at && task.due_date && task.due_date < today);
  const active = tasks.filter((task) => !task.completed_at && !/complete|done/i.test(task.column_name));
  const stats = [
    { label: 'My tasks', value: tasks.length, note: 'Assigned to you' },
    { label: 'In progress', value: active.length, note: 'Open tasks' },
    { label: 'Completed', value: completed.length, note: 'Marked complete' },
    { label: 'Overdue', value: overdue.length, note: 'Past due date', danger: overdue.length > 0 },
  ];

  return (
    <main id="main" className="page dashboard-page py-10">
      <section className="dashboard-welcome">
        <div><h1>My workspace</h1><p className="text-ink-2">Here’s a clear view of what’s on your plate.</p></div>
        <CreateBoardForm />
      </section>
      <section aria-label="Task summary" className="dashboard-stats">
        {stats.map((stat) => <article className={`summary-card${stat.danger ? ' summary-card-danger' : ''}`} key={stat.label}><span>{stat.label}</span><strong>{stat.value}</strong><small>{stat.note}</small></article>)}
      </section>
      <section className="dashboard-section">
        <div className="dashboard-section-head"><div><h2>My tasks</h2><p>Tasks assigned to you across your boards.</p></div><Link className="text-link" href="/my-tasks">View all tasks <span aria-hidden="true">↗</span></Link></div>
        {tasks.length ? <div className="task-overview">{tasks.slice(0, 5).map((task) => <Link className="task-overview-row" href={`/boards/${task.board_id}`} key={task.id}><span className="task-check" aria-hidden="true">{task.completed_at ? '✓' : ''}</span><span className="task-overview-title"><b>{task.title}</b><small>{task.board_name}</small></span><BaseBadge color="blue">{task.column_name}</BaseBadge>{task.due_date && <span className="task-due">Due {task.due_date}</span>}</Link>)}</div> : <div className="dashboard-empty"><b>No tasks assigned yet</b><span>Tasks assigned to you will appear here.</span></div>}
      </section>
      <section className="dashboard-section boards-section">
        <div className="dashboard-section-head"><div><h2>Your boards</h2><p>Projects and shared workspaces.</p></div><span className="text-sm text-ink-2">{boards.length} boards</span></div>
        {boards.length === 0 ? <div className="tray dashboard-empty"><b>Your workspace starts here</b><span>Create a board to bring tasks and projects together.</span></div> : <div className="dashboard-boards">{boards.map((board) => <BoardCard key={board.id} board={board} />)}</div>}
      </section>
    </main>
  );
}
