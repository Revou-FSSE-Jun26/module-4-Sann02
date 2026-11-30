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
      className="stock index-card"
    >
      <h3 className="text-xl">{board.name}</h3>
      <p className="fig border-t border-rule pt-3 text-xs text-muted">Created {new Date(board.created_at).toLocaleDateString('en-GB')}</p>
    </Link>
  );
}

export default BoardCard;
