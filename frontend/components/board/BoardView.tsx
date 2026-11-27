'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import AddCardForm from '@/components/board/AddCardForm';
import CardItem from '@/components/board/CardItem';
import ColumnHeader from '@/components/board/ColumnHeader';
import CardDetailModal from '@/components/card/CardDetailModal';
import BaseButton from '@/components/shared/BaseButton';
import { useAuth } from '@/context/AuthContext';
import { useDragAndDrop } from '@/hooks/useDragAndDrop';
import { useErrorHandler } from '@/hooks/useErrorHandler';
import { apiClient } from '@/lib/apiClient';
import { toastSuccess } from '@/lib/toast';
import type { BoardDetail, Card, Column } from '@/lib/types';

interface BoardViewProps {
  board: BoardDetail;
}

function BoardView({ board }: BoardViewProps) {
  const router = useRouter();
  const { token } = useAuth();
  const handleError = useErrorHandler();
  const { columns, setColumns, draggingCardId, moveCard, onDragStart, onDragEnd, onDragOver, onDrop } = useDragAndDrop(board.columns);
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [columnName, setColumnName] = useState('');

  const openCard = columns.flatMap((column) => column.cards).find((card) => card.id === openCardId) ?? null;

  async function addColumn(event: FormEvent) {
    event.preventDefault();
    if (!columnName.trim()) return;
    try {
      const created = await apiClient<Omit<Column, 'cards'>>(`/api/boards/${board.id}/columns`, { method: 'POST', token, body: { name: columnName.trim() } });
      setColumns((current) => [...current, { ...created, cards: [] }]);
      setColumnName('');
    } catch (error) {
      handleError(error);
    }
  }

  async function deleteColumn(column: Column) {
    if (!window.confirm(`Delete column "${column.name}" and its cards?`)) return;
    try {
      await apiClient(`/api/columns/${column.id}`, { method: 'DELETE', token });
      setColumns((current) => current.filter((c) => c.id !== column.id));
    } catch (error) {
      handleError(error);
    }
  }

  async function addCard(columnId: string, title: string) {
    try {
      const created = await apiClient<Card>(`/api/columns/${columnId}/cards`, { method: 'POST', token, body: { title } });
      setColumns((current) => current.map((c) => (c.id === columnId ? { ...c, cards: [...c.cards, created] } : c)));
    } catch (error) {
      handleError(error);
    }
  }

  async function deleteBoard() {
    if (!window.confirm(`Delete board "${board.name}"?`)) return;
    try {
      await apiClient(`/api/boards/${board.id}`, { method: 'DELETE', token });
      toastSuccess('Board deleted');
      router.push('/');
      router.refresh();
    } catch (error) {
      handleError(error);
    }
  }

  function replaceCard(updated: Card) {
    setColumns((current) => current.map((c) => ({ ...c, cards: c.cards.map((card) => (card.id === updated.id ? { ...card, ...updated } : card)) })));
  }

  function removeCard(cardId: string) {
    setColumns((current) => current.map((c) => ({ ...c, cards: c.cards.filter((card) => card.id !== cardId) })));
  }

  return (
    <main className="mx-auto max-w-7xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-800">{board.name}</h1>
        <BaseButton variant="destructive" onClick={deleteBoard}>Delete board</BaseButton>
      </div>

      <div className="flex snap-x gap-4 overflow-x-auto pb-4">
        {columns.map((column) => (
          <section
            key={column.id}
            data-testid={`column-${column.id}`}
            aria-label={column.name}
            onDragOver={onDragOver}
            onDrop={(event) => onDrop(event, column.id, null)}
            className="w-[85vw] max-w-xs shrink-0 snap-start rounded-lg bg-slate-100 p-3 sm:w-72"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1"><ColumnHeader name={column.name} cardCount={column.cards.length} /></div>
              <button type="button" aria-label={`Delete column ${column.name}`} onClick={() => deleteColumn(column)} className="rounded p-1 text-slate-400 hover:text-red-600">✕</button>
            </div>
            <div className="min-h-12 space-y-2">
              {column.cards.map((card) => (
                <CardItem
                  key={card.id}
                  card={card}
                  isDragging={draggingCardId === card.id}
                  onCardOpen={(c) => setOpenCardId(c.id)}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  onDrop={onDrop}
                />
              ))}
            </div>
            <AddCardForm columnId={column.id} columnName={column.name} onCardAdd={addCard} />
          </section>
        ))}

        <form onSubmit={addColumn} className="w-[85vw] max-w-xs shrink-0 space-y-2 rounded-lg border-2 border-dashed border-slate-300 p-3 sm:w-72">
          <label htmlFor="new-column-name" className="block text-sm font-medium">Add column</label>
          <input id="new-column-name" value={columnName} onChange={(e) => setColumnName(e.target.value)} placeholder="Column name" maxLength={255} className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm" />
          <BaseButton type="submit" disabled={!columnName.trim()}>Add column</BaseButton>
        </form>
      </div>

      {openCard && (
        <CardDetailModal
          key={openCard.id}
          card={openCard}
          columns={columns.map(({ id, name }) => ({ id, name }))}
          onClose={() => setOpenCardId(null)}
          onCardChange={replaceCard}
          onCardDelete={removeCard}
          onCardMove={(cardId, columnId) => void moveCard(cardId, columnId, null)}
        />
      )}
    </main>
  );
}

export default BoardView;
