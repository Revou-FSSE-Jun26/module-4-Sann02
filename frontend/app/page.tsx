import BoardCard from '@/components/board/BoardCard';
import CreateBoardForm from '@/components/board/CreateBoardForm';
import { serverApi } from '@/lib/serverApi';
import type { Board } from '@/lib/types';

export default async function DashboardPage() {
  const boards = await serverApi<Board[]>('/api/boards');

  return (
    <main className="mx-auto max-w-7xl p-4 sm:p-6">
      <h1 className="mb-4 text-2xl font-semibold text-slate-800">My Boards</h1>
      <CreateBoardForm />
      {boards.length === 0 && <p className="mt-6 text-slate-500">No boards yet. Create your first board above.</p>}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {boards.map((board) => (
          <BoardCard key={board.id} board={board} />
        ))}
      </div>
    </main>
  );
}
