import Link from 'next/link';

import BaseBadge from '@/components/shared/BaseBadge';
import { buttonClasses } from '@/components/shared/BaseButton';
import { serverApi } from '@/lib/serverApi';
import type { CardSearchResult } from '@/lib/types';

function groupByBoard(cards: CardSearchResult[]): { boardId: string; boardName: string; cards: CardSearchResult[] }[] {
  const groups = new Map<string, { boardId: string; boardName: string; cards: CardSearchResult[] }>();
  cards.forEach((card) => {
    const group = groups.get(card.board_id) ?? { boardId: card.board_id, boardName: card.board_name, cards: [] };
    group.cards.push(card);
    groups.set(card.board_id, group);
  });
  return [...groups.values()];
}

export default async function MyTasksPage() {
  const cards = await serverApi<CardSearchResult[]>('/api/cards', { params: { assignee: 'me' } });
  const groups = groupByBoard(cards);

  return (
    <main id="main" className="page tasks-page py-10">
      <header className="tasks-page-heading">
        <div><h1>My Tasks</h1><p>Tasks assigned to you across your boards.</p></div>
        <span className="task-total">{cards.length} {cards.length === 1 ? 'task' : 'tasks'}</span>
      </header>
      {groups.length === 0 && (
        <div className="tray p-8">
          <p className="text-ink-2">Nothing is assigned to you yet.</p>
        </div>
      )}
      <div className="space-y-10">
        {groups.map((group) => (
          <section key={group.boardId} aria-label={group.boardName} className="stock task-board-group p-4 sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="min-w-0 truncate text-xl">{group.boardName}</h2>
              <Link href={`/boards/${group.boardId}`} className={buttonClasses('secondary', 'sm', 'shrink-0')}>Open board</Link>
            </div>
            <ul className="divide-y divide-rule border-t border-rule">
              {group.cards.map((card) => (
                <li key={card.id} data-testid={`task-${card.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="font-medium text-print">{card.title}</span>
                  <span className="flex flex-wrap gap-1">
                    <BaseBadge color="blue">{card.column_name}</BaseBadge>
                    {card.due_date && <BaseBadge color="gray" className="fig">Due {card.due_date}</BaseBadge>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
