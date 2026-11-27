import Link from 'next/link';

import type { Board } from '@/lib/types';

interface BoardCardProps {
  board: Board;
}

function BoardCard({ board }: BoardCardProps) {
  return (
    <Link
      href={`/boards/${board.id}`}
      data-testid={`board-${board.id}`}
      className="block rounded-lg bg-white p-4 shadow ring-1 ring-slate-200 hover:ring-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      <h3 className="text-lg font-semibold text-slate-800">{board.name}</h3>
      <p className="mt-1 text-xs text-slate-500">Created {new Date(board.created_at).toLocaleDateString('en-GB')}</p>
    </Link>
  );
}

export default BoardCard;
