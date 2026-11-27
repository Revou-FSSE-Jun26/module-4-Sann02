import Link from 'next/link';

import BaseBadge from '@/components/shared/BaseBadge';
import BaseButton from '@/components/shared/BaseButton';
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
    <main className="mx-auto max-w-3xl p-4 sm:p-6">
      <h1 className="mb-4 text-2xl font-semibold text-slate-800">My Tasks</h1>
      {groups.length === 0 && <p className="text-slate-500">Nothing is assigned to you yet.</p>}
      {groups.map((group) => (
        <section key={group.boardId} aria-label={group.boardName} className="mb-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-800">{group.boardName}</h2>
            <Link href={`/boards/${group.boardId}`}><BaseButton variant="secondary" tabIndex={-1}>Open board</BaseButton></Link>
          </div>
          <ul className="space-y-2">
            {group.cards.map((card) => (
              <li key={card.id} data-testid={`task-${card.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-3 shadow-sm ring-1 ring-slate-200">
                <span className="font-medium text-slate-800">{card.title}</span>
                <span className="flex flex-wrap gap-1">
                  <BaseBadge color="blue">{card.column_name}</BaseBadge>
                  {card.due_date && <BaseBadge color="gray">Due {card.due_date}</BaseBadge>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
