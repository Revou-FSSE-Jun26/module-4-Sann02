import BoardView from '@/components/board/BoardView';
import { serverApi } from '@/lib/serverApi';
import type { BoardDetail } from '@/lib/types';

interface BoardDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function BoardDetailPage({ params }: BoardDetailPageProps) {
  const { id } = await params;
  const board = await serverApi<BoardDetail>(`/api/boards/${id}`);
  return <BoardView key={board.id} board={board} />;
}
