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

  async function deleteCard(cardId: string) {
    if (!window.confirm('Delete this task?')) return;
    try {
      await apiClient(`/api/cards/${cardId}`, { method: 'DELETE', token });
      removeCard(cardId);
      toastSuccess('Task deleted');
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
    <main id="main" className="page py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h1 className="max-w-none">{board.name}</h1>
        <BaseButton variant="destructive" size="sm" onClick={deleteBoard}>Delete board</BaseButton>
      </div>

      <div className="mx-[calc(var(--gutter)*-1)] flex snap-x items-start gap-4 overflow-x-auto px-(--gutter) pb-6">
        {columns.map((column) => (
          <section
            key={column.id}
            data-testid={`column-${column.id}`}
            aria-label={column.name}
            onDragOver={onDragOver}
            onDrop={(event) => onDrop(event, column.id, null)}
            className="kanban-column w-[85vw] max-w-xs shrink-0 snap-start p-3 sm:w-72"
          >
            <ColumnHeader
              name={column.name}
              cardCount={column.cards.length}
              onAddCard={() => document.getElementById(`new-card-${column.id}`)?.focus()}
              onDeleteColumn={() => void deleteColumn(column)}
            />
            <div className="kanban-card-list min-h-12">
              {column.cards.map((card) => (
                <CardItem
                  key={card.id}
                  card={card}
                  isDragging={draggingCardId === card.id}
                  onCardOpen={(c) => setOpenCardId(c.id)}
                  onCardDelete={(id) => void deleteCard(id)}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  onDrop={onDrop}
                />
              ))}
            </div>
            <AddCardForm columnId={column.id} columnName={column.name} onCardAdd={addCard} />
          </section>
        ))}

        <form onSubmit={addColumn} className="kanban-add-column w-[85vw] max-w-xs shrink-0 snap-start sm:w-72">
          <label htmlFor="new-column-name" className="field-label">Add column</label>
          <input id="new-column-name" value={columnName} onChange={(e) => setColumnName(e.target.value)} placeholder="Column name" maxLength={255} className="field" />
          <BaseButton type="submit" variant="secondary" disabled={!columnName.trim()}>Add column</BaseButton>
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
